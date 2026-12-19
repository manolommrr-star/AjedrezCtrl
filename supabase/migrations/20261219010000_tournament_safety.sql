-- ============================================================================
-- Torneos que no se pierden, venta con pausa propia y devoluciones
-- ============================================================================
-- 1. Un solo torneo activo por organizador: crear otro ya no toca el anterior.
-- 2. Los torneos no se borran: se archivan y se pueden recuperar.
-- 3. Pausar la venta (sale_paused) ya no convierte el torneo en borrador: los
--    boletos y el escáner siguen funcionando.
-- 4. Fecha de cierre de venta obligatoria, a más tardar al empezar el torneo.
-- 5. save_tournament guarda torneo y categorías juntos, o no guarda nada.
-- 6. Enlaces cortos, sin acentos y únicos: el mismo que enseña el formulario.
-- 7. Un boleto devuelto deja comprar otra vez. Lo pagado con Mercado Pago solo
--    cambia con la devolución real, y las pendientes se reintentan sin el
--    límite de 3 días.
-- 8. Fuera columnas sin uso, permisos de más e índices que no ayudan.
-- ============================================================================

-- ---------------------------------------------------------------------------
-- Columnas y reglas
-- ---------------------------------------------------------------------------
alter table public.tournaments
  add column sale_paused boolean not null default false,
  add column published_at timestamptz; -- desde aquí el enlace ya no cambia

alter table public.tournaments drop constraint tournaments_status_check;
update public.tournaments set
  status = case status when 'Cancelado' then 'Archivado' when 'En curso' then 'Publicado' else status end,
  published_at = case when status <> 'Borrador' then created_at end,
  prize_mxn = coalesce(prize_mxn, prize_money, 0),
  rules = coalesce(rules, description),
  registration_close_at = least(registration_close_at, date); -- sin fecha: al empezar

alter table public.tournaments
  drop column description,          -- era copia de rules
  drop column start_date,           -- era copia de date
  drop column prize_money,          -- era copia de prize_mxn
  drop column fide_event_id,
  drop column registration_open_at,
  drop column max_participants,
  drop column require_approval;

alter table public.tournaments
  alter column registration_close_at set not null,
  alter column prize_mxn set not null,
  add constraint tournaments_status_check check (status in ('Borrador', 'Publicado', 'Finalizado', 'Archivado')),
  add constraint tournaments_close_before_start check (registration_close_at <= date),
  -- Holgura de un día por la zona horaria; el formulario compara la fecha exacta.
  add constraint tournaments_end_after_start
    check (end_date is null or end_date >= (date at time zone 'UTC')::date - 1),
  add constraint tournaments_numbers check (rounds between 1 and 30 and prize_mxn >= 0),
  add constraint tournaments_text_limits check (
    char_length(btrim(name)) between 1 and 120
    and char_length(coalesce(venue, '')) <= 200
    and char_length(coalesce(organizer, '')) <= 120
    and char_length(time_control) between 1 and 60
    and char_length(coalesce(rules, '')) <= 5000
  );

-- 'Publicado' incluye la venta en pausa: los dos cuentan como activos.
create unique index tournaments_one_active_per_owner
  on public.tournaments (owner_id) where status in ('Borrador', 'Publicado');

alter table public.tournament_categories
  add constraint tournament_categories_spots_fit check (spots_taken <= spots_total),
  add constraint tournament_categories_price check (price_mxn between 0 and 100000),
  add constraint tournament_categories_ages check (min_age is null or max_age is null or min_age <= max_age),
  add constraint tournament_categories_name check (char_length(btrim(name)) between 1 and 80);

drop index public.idx_tournaments_status;
drop index public.idx_tournaments_date;
drop index public.idx_registrations_payment;

-- Un boleto por correo y por CURP, sin contar los devueltos.
alter table public.registrations drop constraint registrations_tournament_user_key;
create unique index registrations_tournament_user_key
  on public.registrations (tournament_id, user_id) where payment_status <> 'Reembolsado';
drop index public.registrations_category_curp_key;
create unique index registrations_category_curp_key
  on public.registrations (category_id, curp) where curp is not null and payment_status <> 'Reembolsado';

-- ---------------------------------------------------------------------------
-- Cambios de estado permitidos
-- ---------------------------------------------------------------------------
create or replace function public.tournaments_guard_status()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if public.is_app_request() and new.status is distinct from old.status then
    if (old.status, new.status) not in (
      ('Borrador', 'Publicado'), ('Borrador', 'Archivado'),
      ('Publicado', 'Finalizado'), ('Publicado', 'Archivado'),
      ('Archivado', 'Borrador')
    ) then
      raise exception 'Este torneo no puede pasar de % a %.', old.status, new.status using errcode = 'P0001';
    end if;

    if new.status = 'Publicado' then
      if new.registration_close_at <= now() then
        raise exception 'La fecha de cierre de venta ya pasó. Cámbiala en Editar torneo.' using errcode = 'P0001';
      end if;
      if not exists (select 1 from public.tournament_categories where tournament_id = new.id and is_active) then
        raise exception 'Falta al menos una categoría.' using errcode = 'P0001';
      end if;
    end if;

    if new.status = 'Archivado' then
      if exists (select 1 from public.registrations where tournament_id = new.id and payment_status = 'Pagado') then
        raise exception 'Hay boletos pagados. Devuelve el dinero en Administración antes de archivar el torneo.'
          using errcode = 'P0001';
      end if;
      if exists (
        select 1 from public.payments p join public.registrations r on r.id = p.registration_id
        where p.tournament_id = new.id and p.status = 'open' and r.payment_status = 'Pendiente'
          and p.expires_at + interval '10 minutes' > now()
      ) then
        raise exception 'Hay jugadores pagando en este momento. Pausa la venta e inténtalo en 40 minutos.'
          using errcode = 'P0001';
      end if;
    end if;

    if old.status = 'Archivado' and exists (
      select 1 from public.tournaments
      where owner_id = new.owner_id and id <> new.id and status in ('Borrador', 'Publicado')
    ) then
      raise exception 'Ya tienes un torneo activo. Finalízalo o archívalo antes de recuperar este.' using errcode = 'P0001';
    end if;
  end if;

  if new.status = 'Publicado' then
    new.published_at := coalesce(new.published_at, now());
  else
    new.sale_paused := false;
  end if;
  return new;
end $$;
revoke execute on function public.tournaments_guard_status() from public, anon, authenticated;

create trigger tournaments_guard_status
  before update on public.tournaments
  for each row execute function public.tournaments_guard_status();

create or replace function public.scanner_tournament_id(p_token uuid)
returns bigint language sql stable security definer set search_path = public as $$
  select id from public.tournaments where checkin_token = p_token and status = 'Publicado';
$$;

create or replace function public.registrations_check_sale_window()
returns trigger language plpgsql security definer set search_path = public as $$
declare
  v_paused boolean;
  v_close timestamptz;
begin
  if not public.is_app_request() then
    return new;
  end if;
  select sale_paused, registration_close_at into v_paused, v_close
  from public.tournaments where id = new.tournament_id;
  if now() > v_close then
    raise exception 'La venta de boletos para este torneo ya cerró.' using errcode = 'P0001';
  end if;
  if v_paused then
    raise exception 'La venta está en pausa. Inténtalo más tarde.' using errcode = 'P0001';
  end if;
  return new;
end $$;

-- ---------------------------------------------------------------------------
-- Enlace del torneo
-- ---------------------------------------------------------------------------
-- Sin acentos ni símbolos; si ya existe, agrega -2, -3… El formulario pregunta
-- aquí mismo para enseñar el enlace definitivo.
create or replace function public.tournament_slug(p_name text, p_id bigint default null)
returns text language plpgsql stable security definer set search_path = public as $$
declare
  v_base text := lower(regexp_replace(normalize(coalesce(p_name, ''), NFD), '[\u0300-\u036f]', '', 'g'));
  v_slug text;
  n integer := 1;
begin
  v_base := btrim(left(btrim(regexp_replace(v_base, '[^a-z0-9]+', '-', 'g'), '-'), 60), '-');
  if v_base = '' then
    v_base := 'torneo';
  end if;
  v_slug := v_base;
  while exists (select 1 from public.tournaments where slug = v_slug and id is distinct from p_id) loop
    n := n + 1;
    v_slug := v_base || '-' || n;
  end loop;
  return v_slug;
end $$;

-- ---------------------------------------------------------------------------
-- Guardar torneo y categorías en una sola operación
-- ---------------------------------------------------------------------------
-- p_id null: crea un borrador. p_updated_at: versión que se estaba editando;
-- si alguien guardó otra mientras tanto, no la pisa.
create or replace function public.save_tournament(
  p_data jsonb, p_categories jsonb, p_id bigint default null, p_updated_at timestamptz default null
)
returns jsonb language plpgsql security definer set search_path = public as $$
declare
  v_owner uuid := auth.uid();
  v_old public.tournaments;
  v_id bigint := p_id;
  v_date timestamptz := (p_data->>'date')::timestamptz;
  v_close timestamptz := (p_data->>'registration_close_at')::timestamptz;
  v_name text := btrim(coalesce(p_data->>'name', ''));
  v_cat record;
begin
  if v_owner is null or not public.is_organizer(v_owner) then
    raise exception 'Solo los organizadores pueden guardar torneos.' using errcode = '42501';
  end if;
  if v_name = '' then
    raise exception 'El torneo necesita un nombre.' using errcode = 'P0001';
  end if;
  if v_date is null or v_close is null then
    raise exception 'Faltan la fecha del torneo o la de cierre de venta.' using errcode = 'P0001';
  end if;
  if v_close > v_date then
    raise exception 'La venta debe cerrar a más tardar cuando empieza el torneo.' using errcode = 'P0001';
  end if;
  if coalesce(jsonb_array_length(p_categories), 0) = 0 then
    raise exception 'Falta al menos una categoría.' using errcode = 'P0001';
  end if;

  -- De uno en uno: dos pestañas no crean dos torneos ni toman el mismo enlace.
  perform pg_advisory_xact_lock(hashtext('save_tournament'));

  if p_id is null then
    if exists (select 1 from public.tournaments where owner_id = v_owner and status in ('Borrador', 'Publicado')) then
      raise exception 'Ya tienes un torneo activo. Finalízalo o archívalo antes de crear otro.' using errcode = 'P0001';
    end if;
    insert into public.tournaments (
      owner_id, slug, name, date, modality, venue, system, rounds, time_control,
      prize_mxn, rules, organizer, end_date, registration_close_at, status
    ) values (
      v_owner, public.tournament_slug(v_name), v_name, v_date, p_data->>'modality', nullif(p_data->>'venue', ''),
      p_data->>'system', (p_data->>'rounds')::int, p_data->>'time_control',
      coalesce((p_data->>'prize_mxn')::numeric, 0), nullif(p_data->>'rules', ''), nullif(p_data->>'organizer', ''),
      nullif(p_data->>'end_date', '')::date, v_close, 'Borrador'
    ) returning id into v_id;
  else
    select * into v_old from public.tournaments where id = p_id and owner_id = v_owner for update;
    if not found then
      raise exception 'No encontramos ese torneo.' using errcode = 'P0001';
    end if;
    if v_old.status not in ('Borrador', 'Publicado') then
      raise exception 'Este torneo ya es solo de consulta.' using errcode = 'P0001';
    end if;
    if p_updated_at is not null and p_updated_at <> v_old.updated_at then
      raise exception 'El torneo cambió en otra pestaña o teléfono. Vuelve a abrirlo para editar la versión actual.'
        using errcode = 'P0001';
    end if;
    update public.tournaments set
      slug = case when v_old.published_at is null then public.tournament_slug(v_name, p_id) else v_old.slug end,
      name = v_name, date = v_date, modality = p_data->>'modality', venue = nullif(p_data->>'venue', ''),
      system = p_data->>'system', rounds = (p_data->>'rounds')::int, time_control = p_data->>'time_control',
      prize_mxn = coalesce((p_data->>'prize_mxn')::numeric, 0), rules = nullif(p_data->>'rules', ''),
      organizer = nullif(p_data->>'organizer', ''), end_date = nullif(p_data->>'end_date', '')::date,
      registration_close_at = v_close
    where id = p_id;
  end if;

  -- Bloquea las categorías: una compra simultánea espera y ve los lugares nuevos.
  perform 1 from public.tournament_categories where tournament_id = v_id order by id for update;

  for v_cat in
    select c.name from public.tournament_categories c
    where c.tournament_id = v_id and c.is_active and c.spots_taken > 0
      and not exists (select 1 from jsonb_array_elements(p_categories) j where (j->>'id')::bigint = c.id)
  loop
    raise exception 'No se puede quitar %: ya tiene boletos.', v_cat.name using errcode = 'P0001';
  end loop;
  update public.tournament_categories c set is_active = false
  where c.tournament_id = v_id and c.is_active
    and not exists (select 1 from jsonb_array_elements(p_categories) j where (j->>'id')::bigint = c.id);

  for v_cat in
    select x.*, c.spots_taken, c.id as found_id
    from jsonb_array_elements(p_categories) with ordinality as e(j, ord)
    cross join lateral jsonb_to_record(e.j) as x(
      id bigint, name text, age_filter text, min_age int, max_age int, price_mxn numeric, spots_total int)
    left join public.tournament_categories c on c.id = x.id and c.tournament_id = v_id
    order by e.ord
  loop
    if v_cat.id is null then
      insert into public.tournament_categories (tournament_id, name, age_filter, min_age, max_age, price_mxn, spots_total)
      values (v_id, btrim(v_cat.name), v_cat.age_filter, v_cat.min_age, v_cat.max_age, v_cat.price_mxn, v_cat.spots_total);
    elsif v_cat.found_id is null then
      raise exception 'Una categoría no es de este torneo.' using errcode = 'P0001';
    elsif v_cat.spots_total < v_cat.spots_taken then
      raise exception '% ya tiene % boletos: no puede quedar con % lugares.', v_cat.name, v_cat.spots_taken, v_cat.spots_total
        using errcode = 'P0001';
    else
      update public.tournament_categories set
        name = btrim(v_cat.name), age_filter = v_cat.age_filter, min_age = v_cat.min_age, max_age = v_cat.max_age,
        price_mxn = v_cat.price_mxn, spots_total = v_cat.spots_total, is_active = true
      where id = v_cat.id;
    end if;
  end loop;

  -- Lo guardado, sin el token del escáner: la app no tiene que volver a pedirlo.
  return (
    select to_jsonb(t) - 'checkin_token' || jsonb_build_object('categories', (
      select jsonb_agg(to_jsonb(c) order by c.id)
      from public.tournament_categories c where c.tournament_id = t.id and c.is_active))
    from public.tournaments t where t.id = v_id
  );
end $$;

drop function public.create_tournament_with_categories(
  uuid, text, text, timestamptz, text, text, text, integer, text, numeric,
  text, timestamptz, timestamptz, integer, boolean, jsonb
);

-- ---------------------------------------------------------------------------
-- Pagos y devoluciones
-- ---------------------------------------------------------------------------
create or replace function public.registrations_before_update()
returns trigger language plpgsql set search_path = public as $$
begin
  if public.is_app_request() then
    new.ticket_code := old.ticket_code;
    -- Cambiar la etiqueta no devuelve el dinero: eso lo hace la devolución real.
    if old.payment_reference like 'MP-%' and new.payment_status is distinct from old.payment_status then
      raise exception 'Este boleto se pagó con Mercado Pago. Devuélvelo desde Administración.' using errcode = 'P0001';
    end if;
  end if;

  if new.payment_status in ('Pagado', 'Exento') then
    new.hold_expires_at := null;
  end if;
  if new.payment_status = 'Pagado' and old.payment_status is distinct from 'Pagado' then
    new.paid_at := coalesce(new.paid_at, now());
  end if;

  return new;
end $$;

-- Solo se abre un cobro si el torneo sigue publicado (aunque la venta esté en
-- pausa: quien ya apartó su lugar puede terminar de pagar).
create or replace function public.payment_prepare(p_registration_id bigint, p_user_id uuid)
returns json language plpgsql security definer set search_path = public as $$
declare
  v_reg record;
  v_pay public.payments;
  v_account bigint;
begin
  select r.id, r.tournament_id, r.payment_status, r.attendance_status, r.payment_amount,
         r.hold_expires_at, r.registered_at, r.full_name, r.email, c.name as category,
         t.name as tournament, t.slug, t.owner_id, t.online_payment, t.status as tournament_status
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
  if not v_reg.online_payment or v_account is null or v_reg.tournament_status <> 'Publicado'
     or not public.is_organizer(v_reg.owner_id) then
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

-- Las devoluciones pendientes se reintentan cada 6 horas mientras Mercado Pago
-- las acepte (180 días); lo demás se vuelve a consultar hasta los 3 días.
create or replace function public.payments_to_review(p_limit integer default 20)
returns table (id uuid, owner_id uuid)
language sql volatile security definer set search_path = public as $$
  update public.payments p set checked_at = now()
  where p.id in (
    select x.id from public.payments x
    where x.status in ('open', 'approved', 'refund_due')
      and x.preference_id is not null and x.owner_id is not null
      and x.created_at > now() - case when x.status = 'refund_due' then interval '180 days' else interval '3 days' end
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

-- La tarea conserva la dirección de su propio proyecto (real o de pruebas).
do $do$
declare
  v_url text;
begin
  if to_regclass('cron.job') is null then
    return;
  end if;
  execute $q$ select substring(command from 'https://[^'']+') from cron.job where jobname = 'revisar-cobros' $q$ into v_url;
  if v_url is null then
    raise notice 'No existe la tarea revisar-cobros: no se reprograma.';
    return;
  end if;
  perform cron.schedule('revisar-cobros', '*/5 * * * *', format($job$
    select net.http_post(
      url := %L,
      headers := '{"content-type":"application/json"}'::jsonb,
      body := '{"action":"sweep"}'::jsonb,
      timeout_milliseconds := 60000)
    where exists (
      select 1 from public.payments
      where status in ('open', 'approved', 'refund_due')
        and created_at > now() - case when status = 'refund_due' then interval '180 days' else interval '3 days' end)
  $job$, v_url));
end $do$;

-- ---------------------------------------------------------------------------
-- Permisos: una política por acción y solo las columnas que la app usa
-- ---------------------------------------------------------------------------
drop policy "Anyone can view published tournaments" on public.tournaments;
drop policy "Organizers can manage own tournaments" on public.tournaments;
drop policy "Only organizers can create tournaments" on public.tournaments;
drop policy "Only organizers can update tournaments" on public.tournaments;
drop policy "Only organizers can delete tournaments" on public.tournaments;
create policy "Published tournaments and own ones are visible" on public.tournaments
  for select to anon, authenticated
  using (status = 'Publicado' or owner_id = (select auth.uid()));
create policy "Organizers change own tournaments" on public.tournaments
  for update to authenticated
  using (owner_id = (select auth.uid()) and (select public.is_organizer()))
  with check (owner_id = (select auth.uid()) and (select public.is_organizer()));

drop policy "Anyone can view active categories of published tournaments" on public.tournament_categories;
drop policy "Organizers can manage categories of own tournaments" on public.tournament_categories;
create policy "Categories of visible tournaments" on public.tournament_categories
  for select to anon, authenticated
  using (exists (
    select 1 from public.tournaments t
    where t.id = tournament_categories.tournament_id
      and ((t.status = 'Publicado' and tournament_categories.is_active) or t.owner_id = (select auth.uid()))));

drop policy "Users can view own registrations" on public.registrations;
drop policy "Organizers can view registrations of own tournaments" on public.registrations;
drop policy "Organizers can delete registrations of own tournaments" on public.registrations;
create policy "Buyers see own tickets and organizers those of own tournaments" on public.registrations
  for select to authenticated
  using (
    (user_id = (select auth.uid()) and (select public.has_verified_email_session()))
    or ((select public.is_organizer()) and exists (
      select 1 from public.tournaments t
      where t.id = registrations.tournament_id and t.owner_id = (select auth.uid()))));

alter policy "Organizers can view own record" on public.organizers using (user_id = (select auth.uid()));
alter policy "Organizers can update own record" on public.organizers
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));
alter policy "Buyers can view own record" on public.buyers using (id = (select auth.uid()));

revoke all on public.tournaments, public.tournament_categories, public.registrations from anon, authenticated;
-- checkin_token es secreto. Una columna nueva debe agregarse aquí para que la app la lea.
grant select (
  id, owner_id, slug, name, date, end_date, modality, venue, system, rounds, time_control, prize_mxn, rules,
  organizer, status, sale_paused, published_at, registration_close_at, online_payment, created_at, updated_at
) on public.tournaments to anon, authenticated;
grant update (status, sale_paused, online_payment) on public.tournaments to authenticated;
grant select on public.tournament_categories to anon, authenticated;
grant select on public.registrations to authenticated;
grant insert (tournament_id, category_id, user_id, full_name, email, phone, date_of_birth, curp, city, club)
  on public.registrations to authenticated;
grant update (category_id, full_name, phone, date_of_birth, curp, city, club,
  payment_status, paid_at, attendance_status, checked_in_at) on public.registrations to authenticated;

revoke execute on function public.save_tournament(jsonb, jsonb, bigint, timestamptz) from public, anon;
revoke execute on function public.tournament_slug(text, bigint) from public, anon;
grant execute on function public.save_tournament(jsonb, jsonb, bigint, timestamptz) to authenticated;
grant execute on function public.tournament_slug(text, bigint) to authenticated;
