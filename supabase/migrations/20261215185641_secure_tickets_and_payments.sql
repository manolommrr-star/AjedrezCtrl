-- ============================================================================
-- Boletos seguros antes de cobrar en línea
-- ============================================================================
-- 1. Datos de pago: un comprador ya no puede crear su boleto "Pagado", con
--    otro monto ni con la llegada marcada. La base pone esos campos.
-- 2. Código secreto: cada boleto tiene un código aleatorio (ticket_code) que
--    va en el QR. Los escáneres solo aceptan ese código; los números de
--    boleto consecutivos (AJZ-1-3) ya no sirven para entrar.
-- 3. Borrado: no se puede borrar un boleto pagado (ni el torneo o la
--    categoría que lo contiene). Primero hay que marcarlo como reembolsado.
-- 4. Apartados: en torneos con pago en línea (online_payment) el boleto sin
--    pagar aparta el lugar 30 minutos; vencido, se libera solo y no entra.
--    Torneos con pago en la entrada (lo actual) no cambian.
-- Cambios de servidor (service_role) y SQL directo no tienen estas
-- restricciones: así el procesador de pagos podrá confirmar boletos.
-- ============================================================================

-- ---------------------------------------------------------------------------
-- Código secreto del boleto: 10 caracteres sin letras confusas (0/O, 1/I)
-- ---------------------------------------------------------------------------
create or replace function public.generate_ticket_code()
returns text language plpgsql volatile set search_path = public, extensions as $$
declare
  v_alphabet constant text := 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  v_bytes bytea := extensions.gen_random_bytes(10);
  v_code text := '';
  i integer;
begin
  for i in 0..9 loop
    v_code := v_code || substr(v_alphabet, (get_byte(v_bytes, i) % 32) + 1, 1);
  end loop;
  return v_code;
end $$;

alter table public.registrations
  add column ticket_code text,
  add column hold_expires_at timestamptz;

update public.registrations set ticket_code = public.generate_ticket_code() where ticket_code is null;

alter table public.registrations
  alter column ticket_code set not null,
  alter column ticket_code set default public.generate_ticket_code(),
  add constraint registrations_ticket_code_key unique (ticket_code);

alter table public.tournaments
  add column online_payment boolean not null default false;

-- Quién hace el cambio: la app (anon/authenticated) o el servidor/SQL.
create or replace function public.is_app_request()
returns boolean language sql stable as $$
  select coalesce(auth.role(), '') in ('anon', 'authenticated');
$$;

-- ---------------------------------------------------------------------------
-- 1 y 4. Alta de boletos: la base pone pago, llegada, código y apartado
-- ---------------------------------------------------------------------------
create or replace function public.registrations_before_insert()
returns trigger language plpgsql security definer set search_path = public as $$
declare
  v_price numeric(10,2);
  v_owner uuid;
  v_online boolean;
begin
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

    -- El organizador puede dar de alta jugadores con su estado de pago;
    -- un comprador no.
    if auth.uid() is distinct from v_owner then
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

create trigger registrations_before_insert
  before insert on public.registrations
  for each row execute function public.registrations_before_insert();

-- Cambios: el código no se puede cambiar desde la app; al pagarse se quita
-- el apartado y se registra la hora de pago.
create or replace function public.registrations_before_update()
returns trigger language plpgsql set search_path = public as $$
begin
  if public.is_app_request() then
    new.ticket_code := old.ticket_code;
  end if;

  if new.payment_status in ('Pagado', 'Exento') then
    new.hold_expires_at := null;
  end if;
  if new.payment_status = 'Pagado' and old.payment_status is distinct from 'Pagado' then
    new.paid_at := coalesce(new.paid_at, now());
  end if;

  return new;
end $$;

create trigger registrations_before_update
  before update on public.registrations
  for each row execute function public.registrations_before_update();

-- ---------------------------------------------------------------------------
-- 3. Un boleto pagado no se borra (tampoco por cascada de torneo/categoría)
-- ---------------------------------------------------------------------------
create or replace function public.registrations_protect_paid()
returns trigger language plpgsql set search_path = public as $$
begin
  if old.payment_status = 'Pagado' and public.is_app_request() then
    raise exception 'Hay boletos pagados: no se pueden borrar. Márcalos como reembolsados primero.'
      using errcode = 'P0001';
  end if;
  return old;
end $$;

create trigger registrations_protect_paid
  before delete on public.registrations
  for each row execute function public.registrations_protect_paid();

-- Limpieza de apartados vencidos (para programarla después si se quiere).
create or replace function public.release_expired_holds()
returns integer language plpgsql security definer set search_path = public as $$
declare
  v_count integer;
begin
  delete from public.registrations
  where payment_status = 'Pendiente' and hold_expires_at < now();
  get diagnostics v_count = row_count;
  return v_count;
end $$;

-- ---------------------------------------------------------------------------
-- 2. Check-in solo con el código secreto (escáner del staff y del organizador)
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
         r.payment_amount, r.checked_in_at, r.hold_expires_at, c.name as category,
         t.online_payment
  into v_row
  from public.registrations r
  join public.tournaments t on t.id = r.tournament_id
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

  if v_row.attendance_status = 'Presente' then
    return json_build_object('status', 'already_used', 'registration', v_reg,
                             'counts', public.scanner_counts(p_tournament_id));
  end if;
  if v_row.attendance_status = 'Retirado' then
    return json_build_object('status', 'withdrawn', 'registration', v_reg);
  end if;
  if v_row.payment_status = 'Pendiente' and v_row.hold_expires_at is not null then
    -- Apartado de pago en línea: si venció no vale; si sigue vigente, aún no paga.
    return json_build_object(
      'status', case when v_row.hold_expires_at < v_now then 'expired' else 'unpaid' end,
      'registration', v_reg);
  end if;
  if v_row.payment_status = 'Pendiente' and v_row.online_payment then
    return json_build_object('status', 'unpaid', 'registration', v_reg);
  end if;

  update public.registrations
    set attendance_status = 'Presente', checked_in_at = v_now
    where id = v_row.id;

  return json_build_object('status', 'valid', 'registration', v_reg,
                           'counts', public.scanner_counts(p_tournament_id));
end $$;

-- Escáner del staff (enlace): mismo check-in, validado con el token.
create or replace function public.scanner_check_in(p_token uuid, p_code text)
returns json language plpgsql security definer set search_path = public as $$
declare
  v_tid bigint := public.scanner_tournament_id(p_token);
begin
  if v_tid is null then
    return json_build_object('status', 'link_invalid');
  end if;
  return public.checkin_by_code(v_tid, p_code);
end $$;

-- Escáner del organizador (panel).
create or replace function public.organizer_check_in(p_tournament_id bigint, p_code text)
returns json language plpgsql security definer set search_path = public as $$
begin
  if not exists (
    select 1 from public.tournaments where id = p_tournament_id and owner_id = auth.uid()
  ) then
    raise exception 'No autorizado' using errcode = '42501';
  end if;
  return public.checkin_by_code(p_tournament_id, p_code);
end $$;

-- ---------------------------------------------------------------------------
-- Permisos
-- ---------------------------------------------------------------------------
revoke execute on function public.registrations_before_insert() from public, anon, authenticated;
revoke execute on function public.registrations_before_update() from public, anon, authenticated;
revoke execute on function public.registrations_protect_paid() from public, anon, authenticated;
revoke execute on function public.release_expired_holds() from public, anon, authenticated;
revoke execute on function public.checkin_by_code(bigint, text) from public, anon, authenticated;
revoke execute on function public.organizer_check_in(bigint, text) from public, anon, authenticated;
revoke execute on function public.scanner_check_in(uuid, text) from public, anon, authenticated;

grant execute on function public.organizer_check_in(bigint, text) to authenticated;
grant execute on function public.scanner_check_in(uuid, text) to anon, authenticated;
