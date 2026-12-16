-- ============================================================================
-- Reembolsos, edad, edición de jugadores y panel en vivo
-- ============================================================================
-- 1. Un boleto reembolsado ya no entra y, como el de un jugador retirado,
--    libera su lugar. Si vuelve a estar activo, necesita que haya cupo.
-- 2. La edad de la categoría se valida al comprar, con la fecha de nacimiento
--    de la CURP. El organizador sí puede hacer excepciones al editar.
-- 3. Al cambiar de categoría desde el panel, lo que falta por cobrar pasa al
--    precio nuevo. Lo ya pagado no se toca.
-- 4. El panel recibe los cambios de boletos en vivo (respeta las políticas
--    de acceso: cada organizador solo ve los de su torneo).
-- ============================================================================

-- ---------------------------------------------------------------------------
-- 1. Lugares: solo los ocupan los boletos activos
-- ---------------------------------------------------------------------------
create or replace function public.registrations_manage_spots()
returns trigger language plpgsql security definer set search_path = public as $$
declare
  v_total integer;
  v_taken integer;
  v_was boolean := false; -- ocupaba lugar antes
  v_is boolean := false;  -- ocupa lugar ahora
begin
  if tg_op in ('UPDATE', 'DELETE') then
    v_was := old.attendance_status <> 'Retirado' and old.payment_status <> 'Reembolsado';
  end if;
  if tg_op in ('INSERT', 'UPDATE') then
    v_is := new.attendance_status <> 'Retirado' and new.payment_status <> 'Reembolsado';
  end if;

  -- Sigue igual en la misma categoría: nada que mover.
  if tg_op = 'UPDATE' and v_was = v_is and new.category_id = old.category_id then
    return new;
  end if;

  if v_is then
    select spots_total, spots_taken into v_total, v_taken
    from public.tournament_categories
    where id = new.category_id
    for update;

    if v_taken >= v_total then
      raise exception 'No hay cupos disponibles en esta categoría' using errcode = 'P0001';
    end if;

    update public.tournament_categories
      set spots_taken = spots_taken + 1
      where id = new.category_id;
  end if;

  if v_was then
    update public.tournament_categories
      set spots_taken = greatest(spots_taken - 1, 0)
      where id = old.category_id;
  end if;

  if tg_op = 'DELETE' then
    return old;
  end if;
  return new;
end $$;

drop trigger registrations_manage_spots on public.registrations;
create trigger registrations_manage_spots
  after insert or delete or update of category_id, attendance_status, payment_status
  on public.registrations
  for each row execute function public.registrations_manage_spots();

-- Deja los contadores actuales de acuerdo con la regla nueva.
update public.tournament_categories c
  set spots_taken = s.n
  from (
    select c2.id, count(r.id) as n
    from public.tournament_categories c2
    left join public.registrations r
      on r.category_id = c2.id
     and r.attendance_status <> 'Retirado'
     and r.payment_status <> 'Reembolsado'
    group by c2.id
  ) s
  where s.id = c.id and c.spots_taken <> s.n;

create or replace function public.scanner_counts(p_tournament_id bigint)
returns json language sql stable security definer set search_path = public as $$
  select json_build_object(
    'total', count(*),
    'arrived', count(*) filter (where attendance_status = 'Presente')
  )
  from public.registrations
  where tournament_id = p_tournament_id
    and attendance_status <> 'Retirado'
    and payment_status <> 'Reembolsado';
$$;

-- Mismo check-in de antes, más el caso 'refunded'.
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

-- ---------------------------------------------------------------------------
-- 2 y 3. Datos del jugador: categoría, fecha de nacimiento, edad y monto
-- ---------------------------------------------------------------------------
create or replace function public.registrations_check_player()
returns trigger language plpgsql security definer set search_path = public as $$
declare
  v_cat record;
  v_year integer;
  v_age integer;
begin
  if not public.is_app_request() then
    return new;
  end if;

  select c.name, c.tournament_id, c.min_age, c.max_age, coalesce(c.price_mxn, 0) as price,
         t.owner_id, (t.date at time zone 'America/Mexico_City')::date as event_day
    into v_cat
  from public.tournament_categories c
  join public.tournaments t on t.id = c.tournament_id
  where c.id = new.category_id;

  if not found or v_cat.tournament_id <> new.tournament_id then
    raise exception 'La categoría no es de este torneo.' using errcode = 'P0001';
  end if;

  -- La fecha de nacimiento sale de la CURP (posición 17: dígito = 1900s, letra = 2000s).
  if new.curp is not null and (
    tg_op = 'INSERT'
    or new.curp is distinct from old.curp
    or new.date_of_birth is distinct from old.date_of_birth
  ) then
    v_year := substr(new.curp, 5, 2)::integer
      + case when substr(new.curp, 17, 1) ~ '[0-9]' then 1900 else 2000 end;
    begin
      new.date_of_birth := make_date(v_year, substr(new.curp, 7, 2)::integer, substr(new.curp, 9, 2)::integer);
    exception when others then
      raise exception 'La CURP no es válida.' using errcode = 'P0001';
    end;
  end if;

  -- Edad cumplida el día del torneo. El organizador puede hacer excepciones.
  if tg_op = 'INSERT' and auth.uid() is distinct from v_cat.owner_id
     and (v_cat.min_age is not null or v_cat.max_age is not null) then
    v_age := extract(year from age(v_cat.event_day, new.date_of_birth));
    if v_age is null
       or (v_cat.max_age is not null and v_age > v_cat.max_age)
       or (v_cat.min_age is not null and v_age < v_cat.min_age) then
      raise exception 'La edad del jugador no corresponde a la categoría %.', v_cat.name
        using errcode = 'P0001';
    end if;
  end if;

  -- Cambio de categoría sin pagar: se cobra el precio de la nueva.
  if tg_op = 'UPDATE' and new.category_id <> old.category_id
     and new.payment_status = old.payment_status then
    if old.payment_status = 'Pendiente'
       or (old.payment_status = 'Exento' and coalesce(old.payment_amount, 0) = 0) then
      new.payment_amount := v_cat.price;
      new.payment_status := case when v_cat.price > 0 then 'Pendiente' else 'Exento' end;
      if v_cat.price = 0 then
        new.hold_expires_at := null;
      end if;
    end if;
  end if;

  return new;
end $$;

revoke execute on function public.registrations_check_player() from public, anon, authenticated;

create trigger registrations_check_player
  before insert or update of category_id, curp, date_of_birth on public.registrations
  for each row execute function public.registrations_check_player();

-- ---------------------------------------------------------------------------
-- 4. Panel en vivo
-- ---------------------------------------------------------------------------
do $$
begin
  if not exists (
    select 1 from pg_publication_tables
    where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'registrations'
  ) then
    alter publication supabase_realtime add table public.registrations;
  end if;
end $$;
