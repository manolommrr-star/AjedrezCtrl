-- ============================================================================
-- Esquema mínimo con organizadores y compradores separados
-- ============================================================================
-- Antes: auth_users, profiles, tournaments, tournament_categories,
--        registrations, tournament_rounds, tournament_games,
--        tournament_checkin_links, organizer_allowlist (9 tablas)
-- Ahora: organizers, buyers, tournaments, tournament_categories,
--        registrations (5 tablas)
--
-- * organizers: quién puede usar el panel. Es la ÚNICA fuente de verdad: los
--   permisos ya no dependen de la marca "buyer" que el navegador manda al
--   crear la cuenta. También es la invitación: una fila sin user_id es un
--   correo autorizado que aún no crea su cuenta (sustituye organizer_allowlist).
-- * buyers: cuentas que compran boletos (los datos del jugador viven en cada
--   boleto). Una persona puede ser organizadora y compradora a la vez.
-- * auth_users y profiles se eliminan: duplicaban auth.users y profiles era
--   legible por cualquiera (exponía nombres de compradores).
-- * tournament_rounds y tournament_games se eliminan: estaban vacías y la app
--   no tiene pantallas para capturar rondas (eso se hace en Swiss Manager).
-- * tournament_checkin_links pasa a ser la columna tournaments.checkin_token,
--   oculta por permisos de columna (ver el final del archivo).
--
-- Alta de un organizador nuevo:
--   select public.invite_organizer('correo@ejemplo.com', 'Nombre o club');
-- y después Supabase → Authentication → Add user con ese correo.
-- ============================================================================

-- ---------------------------------------------------------------------------
-- 1. Usuarios: organizadores y compradores
-- ---------------------------------------------------------------------------
create table public.organizers (
  id bigint generated always as identity primary key,
  user_id uuid unique references auth.users(id) on delete restrict,
  email text not null unique check (email = lower(btrim(email))),
  full_name text,
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.buyers (
  id uuid primary key references auth.users(id) on delete cascade,
  email text not null,
  created_at timestamptz not null default now()
);

create trigger update_organizers_updated_at before update on public.organizers
  for each row execute function public.update_updated_at_column();

-- Datos actuales: toda cuenta que no es de comprador es organizadora.
insert into public.organizers (user_id, email, full_name)
select u.id, lower(btrim(u.email)), p.full_name
from auth.users u
left join public.profiles p on p.id = u.id
where coalesce(u.raw_user_meta_data->>'account_type', '') <> 'buyer';

-- Invitaciones pendientes de la lista anterior.
insert into public.organizers (email)
select a.email from public.organizer_allowlist a
on conflict (email) do nothing;

insert into public.buyers (id, email)
select u.id, lower(btrim(u.email))
from auth.users u
where u.raw_user_meta_data->>'account_type' = 'buyer'
   or exists (select 1 from public.registrations r where r.user_id = u.id)
on conflict (id) do nothing;

create or replace function public.is_organizer(p_user_id uuid default auth.uid())
returns boolean language sql stable security definer set search_path = public as $$
  select exists (
    select 1 from public.organizers
    where user_id = p_user_id and is_active
  );
$$;

-- Invitar organizador (solo desde SQL / servidor).
create or replace function public.invite_organizer(p_email text, p_full_name text default null)
returns void language plpgsql security definer set search_path = public as $$
declare
  v_email text := lower(btrim(p_email));
begin
  insert into public.organizers (email, full_name, user_id)
  values (v_email, p_full_name, (select id from auth.users where lower(email) = v_email))
  on conflict (email) do update
    set is_active = true,
        full_name = coalesce(excluded.full_name, organizers.full_name),
        user_id = coalesce(organizers.user_id, excluded.user_id);
end $$;

-- Alta de cuentas: comprador (compra con código) u organizador invitado.
create or replace function public.handle_new_user()
returns trigger language plpgsql security definer set search_path = public as $$
declare
  v_invited boolean;
begin
  update public.organizers
    set user_id = new.id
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

-- Perfil del organizador para el panel (null = no tiene acceso).
create or replace function public.get_my_profile()
returns json language sql stable security definer set search_path = public as $$
  select json_build_object(
    'id', o.user_id,
    'username', null,
    'full_name', o.full_name,
    'email', o.email,
    'email_confirmed_at', u.email_confirmed_at,
    'avatar_url', null,
    'bio', null,
    'role', 'organizer',
    'is_active', o.is_active,
    'is_verified', true,
    'created_at', o.created_at
  )
  from public.organizers o
  join auth.users u on u.id = o.user_id
  where o.user_id = auth.uid() and o.is_active;
$$;

-- ---------------------------------------------------------------------------
-- 2. Relaciones: torneos → organizadores, boletos → compradores
-- ---------------------------------------------------------------------------
alter table public.tournaments
  drop constraint tournaments_owner_id_fkey,
  add constraint tournaments_owner_id_fkey
    foreign key (owner_id) references public.organizers(user_id) on delete restrict;

alter table public.registrations
  drop constraint registrations_user_id_fkey,
  add constraint registrations_user_id_fkey
    foreign key (user_id) references public.buyers(id) on delete cascade;

-- Al comprar, la cuenta queda registrada como compradora (aunque también
-- sea organizadora).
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

-- Solo organizadores activos crean, cambian o borran torneos.
drop policy "Buyer accounts cannot create tournaments" on public.tournaments;

create policy "Only organizers can create tournaments"
  on public.tournaments as restrictive for insert to authenticated
  with check (public.is_organizer());
create policy "Only organizers can update tournaments"
  on public.tournaments as restrictive for update to authenticated
  using (public.is_organizer());
create policy "Only organizers can delete tournaments"
  on public.tournaments as restrictive for delete to authenticated
  using (public.is_organizer());

create or replace function public.create_tournament_with_categories(
  p_owner_id uuid,
  p_name text,
  p_description text,
  p_date timestamptz,
  p_modality text,
  p_venue text,
  p_system text,
  p_rounds integer,
  p_time_control text,
  p_prize_mxn numeric(12,2),
  p_rules text,
  p_registration_open_at timestamptz,
  p_registration_close_at timestamptz,
  p_max_participants integer,
  p_require_approval boolean,
  p_categories jsonb
)
returns json language plpgsql security definer set search_path = public as $$
declare
  v_owner uuid := auth.uid();
  v_tournament_id bigint;
  v_slug text;
begin
  if v_owner is null then
    raise exception 'Usuario no autenticado' using errcode = '42501';
  end if;
  if p_owner_id is not null and p_owner_id <> v_owner then
    raise exception 'No autorizado' using errcode = '42501';
  end if;
  if not public.is_organizer(v_owner) then
    raise exception 'Solo los organizadores pueden crear torneos' using errcode = '42501';
  end if;

  v_slug := lower(regexp_replace(p_name, '[^a-zA-Z0-9]+', '-', 'g'));
  v_slug := regexp_replace(v_slug, '^-|-$', '', 'g');
  v_slug := v_slug || '-' || extract(epoch from now())::text;

  insert into public.tournaments (
    owner_id, slug, name, description, date, modality, venue,
    system, rounds, time_control, prize_mxn, rules,
    registration_open_at, registration_close_at,
    max_participants, require_approval, status
  ) values (
    v_owner, v_slug, p_name, p_description, p_date, p_modality, p_venue,
    p_system, p_rounds, p_time_control, p_prize_mxn, p_rules,
    p_registration_open_at, p_registration_close_at,
    p_max_participants, p_require_approval, 'Publicado'
  ) returning id into v_tournament_id;

  if p_categories is not null and jsonb_array_length(p_categories) > 0 then
    insert into public.tournament_categories (
      tournament_id, name, description, age_filter,
      min_age, max_age, min_elo, max_elo,
      price_mxn, spots_total, spots_taken, is_active
    )
    select
      v_tournament_id,
      cat->>'name',
      cat->>'description',
      cat->>'age_filter',
      (cat->>'min_age')::int,
      (cat->>'max_age')::int,
      (cat->>'min_elo')::int,
      (cat->>'max_elo')::int,
      (cat->>'price_mxn')::numeric(10,2),
      (cat->>'spots_total')::int,
      0,
      true
    from jsonb_array_elements(p_categories) as cat;
  end if;

  return json_build_object(
    'tournament_id', v_tournament_id,
    'slug', v_slug,
    'name', p_name,
    'categories_count', coalesce(jsonb_array_length(p_categories), 0)
  );
end $$;

-- ---------------------------------------------------------------------------
-- 3. Enlace del escáner del staff: columna en tournaments
-- ---------------------------------------------------------------------------
alter table public.tournaments add column checkin_token uuid unique;

update public.tournaments t
  set checkin_token = l.token
  from public.tournament_checkin_links l
  where l.tournament_id = t.id;

create or replace function public.get_checkin_link(p_tournament_id bigint)
returns uuid language sql stable security definer set search_path = public as $$
  select checkin_token from public.tournaments
  where id = p_tournament_id and owner_id = auth.uid();
$$;

create or replace function public.reset_checkin_link(p_tournament_id bigint)
returns uuid language plpgsql security definer set search_path = public as $$
declare
  v_token uuid;
begin
  update public.tournaments set checkin_token = gen_random_uuid()
    where id = p_tournament_id and owner_id = auth.uid()
    returning checkin_token into v_token;
  if v_token is null then
    raise exception 'No autorizado' using errcode = '42501';
  end if;
  return v_token;
end $$;

create or replace function public.disable_checkin_link(p_tournament_id bigint)
returns void language plpgsql security definer set search_path = public as $$
begin
  update public.tournaments set checkin_token = null
    where id = p_tournament_id and owner_id = auth.uid();
  if not found then
    raise exception 'No autorizado' using errcode = '42501';
  end if;
end $$;

create or replace function public.scanner_tournament_id(p_token uuid)
returns bigint language sql stable security definer set search_path = public as $$
  select id from public.tournaments
  where checkin_token = p_token and status in ('Publicado', 'En curso');
$$;

-- ---------------------------------------------------------------------------
-- 4. Fuera lo que sobra
-- ---------------------------------------------------------------------------
drop function public.get_my_tournaments();
drop function public.is_organizer_or_admin(uuid);
drop function public.is_buyer_account(uuid);

drop table public.tournament_checkin_links;
drop table public.organizer_allowlist;
drop table public.tournament_games;
drop table public.tournament_rounds;
drop table public.profiles;
drop table public.auth_users;

-- ---------------------------------------------------------------------------
-- 5. Permisos
-- ---------------------------------------------------------------------------
alter table public.organizers enable row level security;
alter table public.buyers enable row level security;

create policy "Organizers can view own record"
  on public.organizers for select to authenticated
  using (user_id = auth.uid());
create policy "Organizers can update own record"
  on public.organizers for update to authenticated
  using (user_id = auth.uid()) with check (user_id = auth.uid());
create policy "Buyers can view own record"
  on public.buyers for select to authenticated
  using (id = auth.uid());

revoke all on public.organizers, public.buyers from anon, authenticated;
grant select on public.organizers, public.buyers to authenticated;
grant update (full_name) on public.organizers to authenticated;

-- checkin_token es secreto: se lee solo con get_checkin_link (organizador).
-- OJO: una columna nueva en tournaments debe agregarse a esta lista para que
-- la app pueda leerla.
revoke select on public.tournaments from anon, authenticated;
grant select (
  id, owner_id, slug, name, description, date, modality, venue, system, rounds,
  time_control, prize_mxn, rules, status, organizer, start_date, end_date,
  prize_money, fide_event_id, registration_open_at, registration_close_at,
  max_participants, require_approval, created_at, updated_at, online_payment
) on public.tournaments to anon, authenticated;

revoke execute on function public.invite_organizer(text, text) from public, anon, authenticated;
revoke execute on function public.is_organizer(uuid) from public, anon;
grant execute on function public.is_organizer(uuid) to authenticated;
grant execute on function public.get_my_profile() to authenticated;
