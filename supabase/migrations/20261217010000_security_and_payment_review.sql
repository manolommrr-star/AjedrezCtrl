-- ============================================================================
-- Accesos verificados, apartados que se liberan solos y revisión de pagos
-- ============================================================================
-- 1. Comprador: sus boletos solo se ven y compran con una sesión que demostró
--    tener el correo (código o enlace). Crear la cuenta con contraseña no basta.
-- 2. Organizador nuevo: su cuenta nace sin acceso y se activa a mano, para que
--    nadie se quede con una invitación registrando el correo antes.
-- 3. Organizador desactivado: deja de ver y cambiar boletos y categorías.
-- 4. Boletos: el correo es siempre el de la cuenta y los textos tienen límite.
-- 5. Pago en la entrada: los boletos sin apartado siguen entrando aunque después
--    se active el cobro en línea.
-- 6. Pagos: el apartado ya no se renueva sin fin, los cobros sin aviso se
--    vuelven a consultar y el organizador puede ver su estado.
-- ============================================================================

-- ---------------------------------------------------------------------------
-- 1. Sesión que demostró tener el correo
-- ---------------------------------------------------------------------------
create or replace function public.has_verified_email_session()
returns boolean language sql stable set search_path = public as $$
  select exists (
    select 1 from jsonb_array_elements(coalesce(auth.jwt() -> 'amr', '[]'::jsonb)) a
    where a ->> 'method' in ('otp', 'magiclink', 'recovery', 'invite', 'email/signup')
  );
$$;
revoke execute on function public.has_verified_email_session() from public, anon;
grant execute on function public.has_verified_email_session() to authenticated;

alter policy "Users can view own registrations" on public.registrations
  to authenticated
  using ((select auth.uid()) = user_id and (select public.has_verified_email_session()));

alter policy "Users can buy tickets of published tournaments" on public.registrations
  to authenticated
  with check (
    (select auth.uid()) = user_id
    and (select public.has_verified_email_session())
    and curp is not null
    and phone ~ '^[0-9]{10}$'
    and exists (
      select 1
      from public.tournament_categories c
      join public.tournaments t on t.id = c.tournament_id
      where c.id = registrations.category_id
        and c.tournament_id = registrations.tournament_id
        and c.is_active and t.status = 'Publicado'
    )
  );

-- Sin confirmación de correo, cambiarlo permitiría tomar el de otra persona.
create or replace function public.block_email_change()
returns trigger language plpgsql set search_path = public as $$
begin
  if current_user = 'supabase_auth_admin' then
    raise exception 'El correo de la cuenta no se puede cambiar.' using errcode = '42501';
  end if;
  return new;
end $$;
revoke execute on function public.block_email_change() from public, anon, authenticated;
grant execute on function public.block_email_change() to supabase_auth_admin;

create trigger block_email_change
  before update of email on auth.users
  for each row when (old.email is distinct from new.email)
  execute function public.block_email_change();

-- ---------------------------------------------------------------------------
-- 2. Alta de organizadores en tres pasos:
--      1) select public.invite_organizer('correo@ejemplo.com', 'Nombre');
--      2) Supabase → Authentication → Add user, con ese correo
--      3) select public.invite_organizer('correo@ejemplo.com');  -- activa
--    Si el paso 2 dice que el correo ya existe y no lo creaste tú, no actives.
-- ---------------------------------------------------------------------------
create or replace function public.handle_new_user()
returns trigger language plpgsql security definer set search_path = public as $$
declare
  v_invited boolean;
begin
  update public.organizers
    set user_id = new.id, is_active = false
    where email = lower(btrim(new.email)) and user_id is null;
  v_invited := found;

  if coalesce(new.raw_user_meta_data->>'account_type', '') = 'buyer' then
    insert into public.buyers (id, email) values (new.id, lower(btrim(new.email)))
    on conflict (id) do nothing;
  elsif not v_invited then
    raise exception 'El registro de organizadores está cerrado.'
      using errcode = '42501';
  end if;

  return new;
end $$;

-- ---------------------------------------------------------------------------
-- 3. Solo organizadores activos
-- ---------------------------------------------------------------------------
alter policy "Organizers can view registrations of own tournaments" on public.registrations
  to authenticated
  using ((select public.is_organizer()) and exists (
    select 1 from public.tournaments t where t.id = registrations.tournament_id and t.owner_id = (select auth.uid())));
alter policy "Organizers can update registrations of own tournaments" on public.registrations
  to authenticated
  using ((select public.is_organizer()) and exists (
    select 1 from public.tournaments t where t.id = registrations.tournament_id and t.owner_id = (select auth.uid())))
  with check ((select public.is_organizer()) and exists (
    select 1 from public.tournaments t where t.id = registrations.tournament_id and t.owner_id = (select auth.uid())));
alter policy "Organizers can delete registrations of own tournaments" on public.registrations
  to authenticated
  using ((select public.is_organizer()) and exists (
    select 1 from public.tournaments t where t.id = registrations.tournament_id and t.owner_id = (select auth.uid())));
alter policy "Organizers can manage categories of own tournaments" on public.tournament_categories
  to authenticated
  using ((select public.is_organizer()) and exists (
    select 1 from public.tournaments t where t.id = tournament_categories.tournament_id and t.owner_id = (select auth.uid())))
  with check ((select public.is_organizer()) and exists (
    select 1 from public.tournaments t where t.id = tournament_categories.tournament_id and t.owner_id = (select auth.uid())));

create or replace function public.get_checkin_link(p_tournament_id bigint)
returns uuid language sql stable security definer set search_path = public as $$
  select checkin_token from public.tournaments
  where id = p_tournament_id and owner_id = auth.uid() and public.is_organizer();
$$;

create or replace function public.reset_checkin_link(p_tournament_id bigint)
returns uuid language plpgsql security definer set search_path = public as $$
declare
  v_token uuid;
begin
  update public.tournaments set checkin_token = gen_random_uuid()
    where id = p_tournament_id and owner_id = auth.uid() and public.is_organizer()
    returning checkin_token into v_token;
  if v_token is null then
    raise exception 'No autorizado' using errcode = '42501';
  end if;
  return v_token;
end $$;

create or replace function public.organizer_check_in(p_tournament_id bigint, p_code text)
returns json language plpgsql security definer set search_path = public as $$
begin
  if not public.is_organizer() or not exists (
    select 1 from public.tournaments where id = p_tournament_id and owner_id = auth.uid()
  ) then
    raise exception 'No autorizado' using errcode = '42501';
  end if;
  return public.checkin_by_code(p_tournament_id, p_code);
end $$;

-- La app nunca usa estos permisos.
revoke truncate, references, trigger on public.tournaments, public.tournament_categories, public.registrations
  from anon, authenticated;

alter function public.is_app_request() set search_path = public;
alter function public.update_updated_at_column() set search_path = public;

-- ---------------------------------------------------------------------------
-- 4. Correo de la cuenta y textos con límite
-- ---------------------------------------------------------------------------
alter table public.registrations
  add constraint registrations_text_limits check (
    char_length(full_name) between 1 and 120
    and char_length(email) <= 254
    and char_length(coalesce(city, '')) <= 80
    and char_length(coalesce(club, '')) <= 80
  );

create or replace function public.registrations_before_insert()
returns trigger language plpgsql security definer set search_path = public as $$
declare
  v_price numeric(10,2);
  v_owner uuid;
  v_online boolean;
begin
  insert into public.buyers (id, email)
  select u.id, lower(btrim(u.email)) from auth.users u where u.id = new.user_id
  on conflict (id) do nothing;

  select c.price_mxn, t.owner_id, t.online_payment
    into v_price, v_owner, v_online
  from public.tournament_categories c
  join public.tournaments t on t.id = c.tournament_id
  where c.id = new.category_id;

  -- Libera apartados vencidos de esta categoría y de este comprador.
  delete from public.registrations r
  where r.payment_status = 'Pendiente'
    and r.hold_expires_at < now()
    and (r.category_id = new.category_id
         or (r.tournament_id = new.tournament_id and r.user_id = new.user_id));

  if public.is_app_request() then
    new.ticket_code := public.generate_ticket_code();

    if auth.uid() is distinct from v_owner then
      new.email := coalesce((select lower(btrim(u.email)) from auth.users u where u.id = new.user_id), new.email);
      new.payment_status := case when coalesce(v_price, 0) > 0 then 'Pendiente' else 'Exento' end;
      new.payment_amount := coalesce(v_price, 0);
      new.payment_reference := null;
      new.paid_at := null;
      new.attendance_status := 'Pendiente';
      new.checked_in_at := null;
      new.registered_at := now();
      new.hold_expires_at := case
        when v_online and coalesce(v_price, 0) > 0 then now() + interval '30 minutes'
        else null
      end;
    end if;
  end if;

  return new;
end $$;

-- ---------------------------------------------------------------------------
-- 5. Check-in: solo el apartado de pago en línea exige estar pagado
-- ---------------------------------------------------------------------------
create or replace function public.checkin_by_code(p_tournament_id bigint, p_code text)
returns json language plpgsql security definer set search_path = public as $$
declare
  v_code text := upper(regexp_replace(coalesce(p_code, ''), '[^A-Za-z0-9]', '', 'g'));
  v_row record;
  v_reg json;
  v_now timestamptz := now();
begin
  if length(v_code) <> 10 then
    return json_build_object('status', 'invalid_format');
  end if;

  select r.id, r.tournament_id, r.full_name, r.attendance_status, r.payment_status,
         r.payment_amount, r.checked_in_at, r.hold_expires_at, c.name as category
  into v_row
  from public.registrations r
  left join public.tournament_categories c on c.id = r.category_id
  where r.ticket_code = v_code
  for update of r;

  if not found then
    return json_build_object('status', 'not_found');
  end if;
  if v_row.tournament_id <> p_tournament_id then
    return json_build_object('status', 'other_tournament');
  end if;

  v_reg := json_build_object(
    'id', v_row.id, 'full_name', v_row.full_name, 'category', v_row.category,
    'payment_status', v_row.payment_status, 'payment_amount', v_row.payment_amount,
    'checked_in_at', case when v_row.attendance_status = 'Presente' then v_row.checked_in_at else v_now end
  );

  if v_row.payment_status = 'Reembolsado' then
    return json_build_object('status', 'refunded', 'registration', v_reg);
  end if;
  if v_row.attendance_status = 'Presente' then
    return json_build_object('status', 'already_used', 'registration', v_reg,
                             'counts', public.scanner_counts(p_tournament_id));
  end if;
  if v_row.attendance_status = 'Retirado' then
    return json_build_object('status', 'withdrawn', 'registration', v_reg);
  end if;
  if v_row.payment_status = 'Pendiente' and v_row.hold_expires_at is not null then
    return json_build_object(
      'status', case when v_row.hold_expires_at < v_now then 'expired' else 'unpaid' end,
      'registration', v_reg);
  end if;

  update public.registrations
    set attendance_status = 'Presente', checked_in_at = v_now
    where id = v_row.id;

  return json_build_object('status', 'valid', 'registration', v_reg,
                           'counts', public.scanner_counts(p_tournament_id));
end $$;

-- ---------------------------------------------------------------------------
-- 6. Pagos
-- ---------------------------------------------------------------------------
alter table public.payments
  add column player_name text,        -- queda aunque el apartado se libere
  add column checked_at timestamptz;  -- última vez que se preguntó a Mercado Pago

update public.payments p set player_name = r.full_name
from public.registrations r where r.id = p.registration_id;

create index payments_to_check_idx on public.payments (created_at)
  where status in ('open', 'approved', 'refund_due');

create or replace function public.payment_prepare(p_registration_id bigint, p_user_id uuid)
returns json language plpgsql security definer set search_path = public as $$
declare
  v_reg record;
  v_pay public.payments;
  v_account bigint;
begin
  select r.id, r.tournament_id, r.payment_status, r.attendance_status, r.payment_amount,
         r.hold_expires_at, r.registered_at, r.full_name, r.email, c.name as category,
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
  if not v_reg.online_payment or v_account is null or not public.is_organizer(v_reg.owner_id) then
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
    -- Un lugar no se puede apartar sin fin: los cobros nuevos se abren solo en la primera hora.
    if v_reg.hold_expires_at is not null and v_reg.registered_at < now() - interval '1 hour' then
      raise exception 'Se acabó el tiempo para pagar este lugar. Se liberará en unos minutos y podrás comprarlo otra vez.'
        using errcode = 'P0001';
    end if;

    insert into public.payments (registration_id, tournament_id, owner_id, mp_user_id, amount, player_name, expires_at)
    values (v_reg.id, v_reg.tournament_id, v_reg.owner_id, v_account, v_reg.payment_amount, v_reg.full_name,
            now() + interval '30 minutes')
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

-- Toma los cobros que toca volver a consultar, por si se perdió el aviso:
-- cada 4 minutos las primeras dos horas y cada 6 horas hasta los 3 días.
-- Marcarlos al tomarlos evita consultas repetidas aunque se llame muchas veces.
create or replace function public.payments_to_review(p_limit integer default 20)
returns table (id uuid, owner_id uuid)
language sql volatile security definer set search_path = public as $$
  update public.payments p set checked_at = now()
  where p.id in (
    select x.id from public.payments x
    where x.status in ('open', 'approved', 'refund_due')
      and x.preference_id is not null and x.owner_id is not null
      and x.created_at > now() - interval '3 days'
      and x.created_at < now() - interval '2 minutes'
      and (x.checked_at is null or x.checked_at < now() - case
        when x.status <> 'approved' and x.created_at > now() - interval '2 hours' then interval '4 minutes'
        else interval '6 hours' end)
    order by x.checked_at nulls first, x.created_at
    limit least(greatest(p_limit, 1), 50)
    for update skip locked
  )
  returning p.id, p.owner_id;
$$;
revoke execute on function public.payments_to_review(integer) from public, anon, authenticated;
grant execute on function public.payments_to_review(integer) to service_role;

-- Lo que ve el organizador de los cobros en línea de su torneo.
create or replace function public.my_tournament_payments(p_tournament_id bigint)
returns json language sql stable security definer set search_path = public as $$
  select coalesce(json_agg(json_build_object(
    'id', p.id, 'registration_id', p.registration_id,
    'player_name', coalesce(r.full_name, p.player_name),
    'amount', p.amount, 'operation', p.mp_payment_id::text,
    'state', case
      when p.status = 'open' and p.expires_at + interval '10 minutes' > now() then 'waiting'
      when p.status = 'open' then 'abandoned'
      else p.status end,
    'created_at', p.created_at, 'updated_at', p.updated_at, 'checked_at', p.checked_at
  ) order by p.created_at desc), '[]'::json)
  from public.payments p
  join public.tournaments t on t.id = p.tournament_id
  left join public.registrations r on r.id = p.registration_id
  where p.tournament_id = p_tournament_id
    and t.owner_id = auth.uid() and public.is_organizer()
    -- Un intento reemplazado por otro más nuevo del mismo boleto no aporta nada.
    and not (p.status = 'open' and exists (
      select 1 from public.payments n
      where n.registration_id = p.registration_id and n.created_at > p.created_at));
$$;
revoke execute on function public.my_tournament_payments(bigint) from public, anon;
grant execute on function public.my_tournament_payments(bigint) to authenticated;

-- ---------------------------------------------------------------------------
-- 7. Tareas automáticas cada 5 minutos (solo donde existen las extensiones)
-- ---------------------------------------------------------------------------
do $do$
begin
  if (select count(*) from pg_available_extensions where name in ('pg_cron', 'pg_net')) < 2 then
    raise notice 'Sin pg_cron y pg_net: no se programan las tareas automáticas.';
    return;
  end if;
  create extension if not exists pg_cron;
  create extension if not exists pg_net;

  -- La función no recibe ni devuelve datos: solo revisa lo que payments_to_review le entrega.
  perform cron.schedule('revisar-cobros', '*/5 * * * *', $job$
    select net.http_post(
      url := 'https://heevarjoijuvmwxxcrgf.supabase.co/functions/v1/mercado-pago',
      headers := '{"content-type":"application/json"}'::jsonb,
      body := '{"action":"sweep"}'::jsonb,
      timeout_milliseconds := 60000)
    where exists (
      select 1 from public.payments
      where status in ('open', 'approved', 'refund_due') and created_at > now() - interval '3 days')
  $job$);
  perform cron.schedule('liberar-apartados', '*/5 * * * *', 'select public.release_expired_holds()');
  perform cron.schedule('limpieza-diaria', '20 9 * * *', $job$
    delete from public.payment_oauth_states where expires_at < now();
    delete from cron.job_run_details where end_time < now() - interval '7 days'
  $job$);
end $do$;
