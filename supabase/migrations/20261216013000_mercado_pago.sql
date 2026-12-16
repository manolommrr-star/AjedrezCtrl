-- ============================================================================
-- Mercado Pago: cada organizador cobra los boletos en su propia cuenta
-- ============================================================================
-- 1. payment_accounts: la cuenta conectada de cada organizador. Los tokens se
--    guardan cifrados y solo los lee el servidor (Edge Functions); ni el
--    propio organizador puede leerlos desde la app.
-- 2. payments: un renglón por intento de pago. Su id viaja a Mercado Pago
--    como external_reference.
-- 3. payment_prepare / payment_apply: abren un cobro y aplican su resultado.
--    Solo las llama el servidor.
-- 4. Solo se puede activar "cobrar en línea" con una cuenta conectada.
-- ============================================================================

create table public.payment_accounts (
  owner_id uuid primary key references auth.users(id) on delete cascade,
  mp_user_id bigint not null,
  label text,                          -- alias o correo que ve el organizador
  access_token text not null,          -- cifrado (AES-GCM)
  refresh_token text,                  -- cifrado (AES-GCM)
  expires_at timestamptz not null,
  status text not null default 'active' check (status in ('active', 'reconnect')),
  connected_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- Intentos de conexión: de un solo uso y con 10 minutos de vida.
create table public.payment_oauth_states (
  state text primary key,
  owner_id uuid not null references auth.users(id) on delete cascade,
  code_verifier text not null,
  expires_at timestamptz not null default now() + interval '10 minutes'
);

create table public.payments (
  id uuid primary key default gen_random_uuid(),
  registration_id bigint references public.registrations(id) on delete set null,
  tournament_id bigint references public.tournaments(id) on delete set null,
  owner_id uuid references auth.users(id) on delete set null,
  mp_user_id bigint not null,          -- cuenta que cobra
  amount numeric(10,2) not null check (amount > 0),
  -- open: esperando pago · approved: cobrado · refund_due: se cobró pero ya no
  -- hay boleto que pagar (se devuelve) · refunded: devuelto
  status text not null default 'open' check (status in ('open', 'approved', 'refund_due', 'refunded')),
  preference_id text,
  init_point text,
  mp_payment_id bigint unique,
  expires_at timestamptz not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index payments_registration_idx on public.payments (registration_id);
create index payments_owner_idx on public.payments (owner_id);
create index payments_tournament_idx on public.payments (tournament_id);

-- Sin políticas ni permisos para la app: solo el servidor.
alter table public.payment_accounts enable row level security;
alter table public.payment_oauth_states enable row level security;
alter table public.payments enable row level security;
revoke all on public.payment_accounts, public.payment_oauth_states, public.payments from public, anon, authenticated;
grant select, insert, update, delete on public.payment_accounts, public.payment_oauth_states, public.payments to service_role;
grant select on public.organizers, public.registrations to service_role;

-- ---------------------------------------------------------------------------
-- Lo único que ve el organizador de su cuenta conectada
-- ---------------------------------------------------------------------------
create or replace function public.my_payment_account()
returns json language sql stable security definer set search_path = public as $$
  select json_build_object('status', status, 'label', label, 'connected_at', connected_at)
  from public.payment_accounts
  where owner_id = auth.uid();
$$;
revoke execute on function public.my_payment_account() from public, anon;
grant execute on function public.my_payment_account() to authenticated;

-- ---------------------------------------------------------------------------
-- Cobrar en línea requiere cuenta conectada
-- ---------------------------------------------------------------------------
create or replace function public.tournaments_check_online_payment()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if new.online_payment and not exists (
    select 1 from public.payment_accounts where owner_id = new.owner_id and status = 'active'
  ) then
    raise exception 'Conecta tu cuenta de Mercado Pago antes de cobrar en línea.' using errcode = 'P0001';
  end if;
  return new;
end $$;
revoke execute on function public.tournaments_check_online_payment() from public, anon, authenticated;

create trigger tournaments_check_online_payment
  before insert or update of online_payment on public.tournaments
  for each row execute function public.tournaments_check_online_payment();

-- ---------------------------------------------------------------------------
-- Abre (o reutiliza) el cobro de un boleto
-- ---------------------------------------------------------------------------
create or replace function public.payment_prepare(p_registration_id bigint, p_user_id uuid)
returns json language plpgsql security definer set search_path = public as $$
declare
  v_reg record;
  v_pay public.payments;
  v_account bigint;
begin
  select r.id, r.tournament_id, r.payment_status, r.attendance_status, r.payment_amount,
         r.hold_expires_at, r.full_name, r.email, c.name as category,
         t.name as tournament, t.slug, t.owner_id, t.online_payment
    into v_reg
  from public.registrations r
  join public.tournaments t on t.id = r.tournament_id
  join public.tournament_categories c on c.id = r.category_id
  where r.id = p_registration_id and r.user_id = p_user_id
  for update of r;

  if not found then
    raise exception 'Este apartado venció. Elige tu categoría otra vez.' using errcode = 'P0001';
  end if;
  if v_reg.payment_status <> 'Pendiente' or v_reg.attendance_status = 'Retirado'
     or coalesce(v_reg.payment_amount, 0) <= 0 then
    raise exception 'Este boleto no tiene un pago pendiente.' using errcode = 'P0001';
  end if;

  select mp_user_id into v_account
  from public.payment_accounts
  where owner_id = v_reg.owner_id and status = 'active';
  if not v_reg.online_payment or v_account is null then
    raise exception 'El pago en línea no está disponible. Habla con el organizador.' using errcode = 'P0001';
  end if;

  -- Un cobro abierto, por el mismo monto y con tiempo de sobra, se reutiliza.
  select * into v_pay
  from public.payments
  where registration_id = v_reg.id and status = 'open' and preference_id is not null
    and amount = v_reg.payment_amount and mp_user_id = v_account
    and expires_at > now() + interval '5 minutes'
  order by created_at desc
  limit 1;

  if not found then
    insert into public.payments (registration_id, tournament_id, owner_id, mp_user_id, amount, expires_at)
    values (v_reg.id, v_reg.tournament_id, v_reg.owner_id, v_account, v_reg.payment_amount, now() + interval '30 minutes')
    returning * into v_pay;

    -- El lugar dura un poco más que el cobro, para que alcance a llegar el aviso.
    if v_reg.hold_expires_at is not null then
      update public.registrations
        set hold_expires_at = v_pay.expires_at + interval '10 minutes'
        where id = v_reg.id;
    end if;
  end if;

  return json_build_object(
    'id', v_pay.id, 'owner_id', v_reg.owner_id, 'amount', v_pay.amount,
    'expires_at', v_pay.expires_at, 'init_point', v_pay.init_point,
    'tournament', v_reg.tournament, 'slug', v_reg.slug, 'category', v_reg.category,
    'player', v_reg.full_name, 'email', v_reg.email
  );
end $$;

-- ---------------------------------------------------------------------------
-- Aplica lo que Mercado Pago dice de un pago. Se puede repetir sin efecto.
-- Devuelve: paid · refund (hay que devolverlo) · refunded · mismatch · none
-- ---------------------------------------------------------------------------
create or replace function public.payment_apply(
  p_id uuid, p_mp_payment_id bigint, p_status text,
  p_amount numeric, p_currency text, p_collector bigint
)
returns text language plpgsql security definer set search_path = public as $$
declare
  v_pay public.payments;
  v_reg public.registrations;
begin
  -- Mismo orden de bloqueo que payment_prepare: primero el boleto.
  select r.* into v_reg
  from public.registrations r
  join public.payments p on p.registration_id = r.id
  where p.id = p_id
  for update of r;

  select * into v_pay from public.payments where id = p_id for update;
  if not found then
    return 'none';
  end if;
  if p_collector is distinct from v_pay.mp_user_id then
    return 'mismatch';
  end if;

  if p_status = 'approved' then
    if p_amount is distinct from v_pay.amount or p_currency is distinct from 'MXN' then
      return 'mismatch';
    end if;
    if v_pay.mp_payment_id = p_mp_payment_id then
      return case when v_pay.status = 'refund_due' then 'refund' else 'none' end;
    end if;
    if v_pay.mp_payment_id is not null then
      return 'refund'; -- pagó dos veces el mismo cobro
    end if;

    if v_reg.id is null or v_reg.payment_status <> 'Pendiente' or v_reg.attendance_status = 'Retirado' then
      -- El lugar ya se liberó o el boleto ya estaba pagado.
      update public.payments
        set status = 'refund_due', mp_payment_id = p_mp_payment_id, updated_at = now()
        where id = p_id;
      return 'refund';
    end if;

    update public.payments
      set status = 'approved', mp_payment_id = p_mp_payment_id, updated_at = now()
      where id = p_id;
    update public.registrations
      set payment_status = 'Pagado', payment_amount = v_pay.amount,
          payment_reference = 'MP-' || p_mp_payment_id
      where id = v_reg.id;
    return 'paid';
  end if;

  if p_status in ('refunded', 'charged_back') and v_pay.mp_payment_id = p_mp_payment_id
     and v_pay.status <> 'refunded' then
    update public.payments set status = 'refunded', updated_at = now() where id = p_id;
    if v_reg.payment_reference = 'MP-' || p_mp_payment_id and v_reg.payment_status = 'Pagado' then
      update public.registrations set payment_status = 'Reembolsado' where id = v_reg.id;
    end if;
    return 'refunded';
  end if;

  return 'none';
end $$;

-- ---------------------------------------------------------------------------
-- Desconecta la cuenta: apaga el cobro en línea y borra los tokens
-- ---------------------------------------------------------------------------
create or replace function public.disconnect_payment_account()
returns void language plpgsql security definer set search_path = public as $$
begin
  -- Sin los tokens no se podría confirmar un pago que está en curso.
  if exists (
    select 1 from public.payments p
    join public.registrations r on r.id = p.registration_id
    where p.owner_id = auth.uid() and p.status = 'open' and r.payment_status = 'Pendiente'
      and p.expires_at + interval '10 minutes' > now()
  ) and exists (
    select 1 from public.payment_accounts where owner_id = auth.uid() and status = 'active'
  ) then
    raise exception 'Hay jugadores pagando en este momento. Desactiva el cobro en línea e inténtalo en 40 minutos.'
      using errcode = 'P0001';
  end if;
  update public.tournaments set online_payment = false where owner_id = auth.uid() and online_payment;
  delete from public.payment_accounts where owner_id = auth.uid();
end $$;

revoke execute on function public.payment_prepare(bigint, uuid) from public, anon, authenticated;
revoke execute on function public.payment_apply(uuid, bigint, text, numeric, text, bigint) from public, anon, authenticated;
revoke execute on function public.disconnect_payment_account() from public, anon;
grant execute on function public.payment_prepare(bigint, uuid) to service_role;
grant execute on function public.payment_apply(uuid, bigint, text, numeric, text, bigint) to service_role;
grant execute on function public.disconnect_payment_account() to authenticated;
