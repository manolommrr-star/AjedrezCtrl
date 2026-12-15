-- ============================================================================
-- AjedrezCtrl — esquema inicial consolidado
-- ============================================================================
-- Reemplaza a supabase/schema.sql, 20261211_fide_swiss_manager.sql y
-- 20261215_isolate_buyer_accounts.sql. Pensado para una base vacía.
--
-- Cambios respecto al esquema anterior:
--   * handle_new_user() asigna SIEMPRE el rol 'user' (antes lo tomaba de los
--     metadatos enviados por el propio usuario: se podía autoasignar 'admin').
--   * Las cuentas creadas por la compra de boletos (account_type = 'buyer')
--     no pueden crear torneos (RLS + validación en la RPC).
--   * create_tournament_with_categories() usa auth.uid() como dueño, no el
--     p_owner_id que manda el cliente.
--   * Cada inscripción descuenta un cupo (spots_taken) de forma atómica y se
--     rechaza si la categoría está llena; al borrarla se libera el cupo.
--   * Solo se puede comprar boleto de torneos publicados y de una categoría
--     activa que pertenezca a ese torneo.
--   * age_filter acepta 'Personalizado' (lo usa la app).
-- ============================================================================

create extension if not exists "pgcrypto" with schema extensions;

-- ============================================================================
-- 1. auth_users: espejo de auth.users para control de acceso
-- ============================================================================
create table public.auth_users (
  id uuid primary key references auth.users(id) on delete cascade,
  email text not null,
  email_confirmed_at timestamptz,
  phone text,
  phone_confirmed_at timestamptz,
  last_sign_in_at timestamptz,
  raw_app_meta_data jsonb,
  raw_user_meta_data jsonb,
  is_super_admin boolean default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  is_active boolean default true,
  role text default 'user' check (role in ('user', 'organizer', 'admin'))
);

create index idx_auth_users_active on public.auth_users (is_active) where is_active = true;
create index idx_auth_users_email on public.auth_users (email);

alter table public.auth_users enable row level security;

create policy "Users can view own auth record"
  on public.auth_users for select
  using (auth.uid() = id);

-- ============================================================================
-- 2. profiles
-- ============================================================================
create table public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  username text unique,
  full_name text,
  avatar_url text,
  bio text,
  phone text,
  date_of_birth date,
  country text,
  city text,
  language text default 'es',
  timezone text default 'America/Mexico_City',
  email_notifications boolean default true,
  push_notifications boolean default true,
  is_active boolean default true,
  is_verified boolean default false,
  verification_token text,
  verified_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index idx_profiles_active on public.profiles (is_active) where is_active = true;

alter table public.profiles enable row level security;

create policy "Users can view all profiles"
  on public.profiles for select
  using (true);

create policy "Users can update own profile"
  on public.profiles for update
  using (auth.uid() = id)
  with check (auth.uid() = id);

create policy "Users can insert own profile"
  on public.profiles for insert
  with check (auth.uid() = id);

-- ============================================================================
-- 3. tournaments
-- ============================================================================
create table public.tournaments (
  id bigserial primary key,
  owner_id uuid not null references auth.users(id) on delete restrict,
  slug text unique not null,
  name text not null,
  description text,
  date timestamptz not null,
  modality text not null check (modality in ('Presencial', 'Online', 'Híbrido')),
  venue text,
  system text not null check (system in ('Suizo', 'Arena', 'Round Robin', 'Eliminación')),
  rounds integer not null default 7,
  time_control text not null,
  prize_mxn numeric(12,2) default 0,
  rules text,
  status text not null default 'Borrador'
    check (status in ('Borrador', 'Publicado', 'En curso', 'Finalizado', 'Cancelado')),

  -- FIDE / Swiss Manager
  organizer text,
  start_date date,
  end_date date,
  prize_money integer,
  fide_event_id text,
  constraint tournaments_dates_order
    check (end_date is null or start_date is null or end_date >= start_date),

  -- Inscripciones
  registration_open_at timestamptz,
  registration_close_at timestamptz,
  max_participants integer,
  require_approval boolean default false,

  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index idx_tournaments_owner on public.tournaments (owner_id);
create index idx_tournaments_status on public.tournaments (status);
create index idx_tournaments_date on public.tournaments (date);

-- ============================================================================
-- 4. tournament_categories
-- ============================================================================
create table public.tournament_categories (
  id bigserial primary key,
  tournament_id bigint not null references public.tournaments(id) on delete cascade,
  name text not null,
  description text,
  age_filter text not null check (age_filter in (
    'Libre', 'Sub-8', 'Sub-10', 'Sub-12', 'Sub-14', 'Sub-16', 'Sub-18', 'Sub-20',
    'Veterano', 'Femenil', 'Mixta', 'Personalizado'
  )),
  min_age integer,
  max_age integer,
  min_elo integer,
  max_elo integer,
  price_mxn numeric(10,2) not null default 0,
  spots_total integer not null default 0 check (spots_total >= 0),
  spots_taken integer not null default 0 check (spots_taken >= 0),
  is_active boolean default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index idx_tournament_categories_tournament on public.tournament_categories (tournament_id);

-- ============================================================================
-- 5. registrations (boletos)
-- ============================================================================
create table public.registrations (
  id bigserial primary key,
  tournament_id bigint not null references public.tournaments(id) on delete cascade,
  category_id bigint not null references public.tournament_categories(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,

  full_name text not null,
  email text not null,
  phone text,
  date_of_birth date,
  elo_rating integer,
  fide_id text constraint registrations_fide_id_format
    check (fide_id is null or fide_id = '' or fide_id ~ '^[0-9]{6}$'),
  club text,

  payment_status text not null default 'Pendiente'
    check (payment_status in ('Pendiente', 'Pagado', 'Reembolsado', 'Exento')),
  payment_reference text,
  payment_amount numeric(10,2),
  paid_at timestamptz,

  attendance_status text not null default 'Pendiente'
    check (attendance_status in ('Pendiente', 'Presente', 'Ausente', 'Retirado')),
  checked_in_at timestamptz,

  registered_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),

  unique (category_id, user_id)
);

create index idx_registrations_tournament on public.registrations (tournament_id);
create index idx_registrations_user on public.registrations (user_id);
create index idx_registrations_category on public.registrations (category_id);
create index idx_registrations_payment on public.registrations (payment_status);
create index idx_registrations_fide_id on public.registrations (fide_id) where fide_id is not null;

-- ============================================================================
-- 6. tournament_rounds / tournament_games (Swiss Manager)
-- ============================================================================
create table public.tournament_rounds (
  id bigint generated by default as identity primary key,
  tournament_id bigint not null references public.tournaments(id) on delete cascade,
  number integer not null check (number > 0),
  start_time timestamptz,
  end_time timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (tournament_id, number)
);

create table public.tournament_games (
  id bigint generated by default as identity primary key,
  round_id bigint not null references public.tournament_rounds(id) on delete cascade,
  white_id bigint references public.registrations(id) on delete set null,
  black_id bigint references public.registrations(id) on delete set null,
  result text check (result is null or result in ('1-0', '0-1', '1/2-1/2', '*', '')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index idx_tournament_games_round on public.tournament_games (round_id);

-- ============================================================================
-- 7. Funciones auxiliares
-- ============================================================================

-- Cuentas creadas por la compra de boletos sin contraseña.
-- Lee la copia en auth_users (el usuario no puede modificarla).
create or replace function public.is_buyer_account(p_user_id uuid default auth.uid())
returns boolean language sql stable security definer set search_path = public as $$
  select exists (
    select 1 from public.auth_users
    where id = p_user_id
      and raw_user_meta_data->>'account_type' = 'buyer'
  );
$$;

create or replace function public.is_organizer_or_admin(user_id uuid default auth.uid())
returns boolean language sql stable security definer set search_path = public as $$
  select exists (
    select 1 from public.auth_users
    where id = user_id and is_active = true and role in ('organizer', 'admin')
  );
$$;

create or replace function public.get_my_profile()
returns json language plpgsql stable security definer set search_path = public as $$
declare
  result json;
begin
  select json_build_object(
    'id', p.id,
    'username', p.username,
    'full_name', p.full_name,
    'email', au.email,
    'email_confirmed_at', au.email_confirmed_at,
    'avatar_url', p.avatar_url,
    'bio', p.bio,
    'role', au.role,
    'is_active', p.is_active,
    'is_verified', p.is_verified,
    'created_at', p.created_at
  ) into result
  from public.profiles p
  join public.auth_users au on au.id = p.id
  where p.id = auth.uid();

  return result;
end $$;

create or replace function public.get_my_tournaments()
returns setof public.tournaments language sql stable security definer set search_path = public as $$
  select * from public.tournaments
  where owner_id = auth.uid()
  order by created_at desc;
$$;

-- ============================================================================
-- 8. Triggers
-- ============================================================================

-- Alta automática de auth_users + profiles. El rol SIEMPRE empieza en 'user':
-- promover a organizer/admin se hace a mano (SQL) o con service_role.
create or replace function public.handle_new_user()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  insert into public.auth_users (id, email, email_confirmed_at, raw_app_meta_data, raw_user_meta_data, role)
  values (new.id, new.email, new.email_confirmed_at, new.raw_app_meta_data, new.raw_user_meta_data, 'user');

  insert into public.profiles (id, username, full_name)
  values (new.id, new.raw_user_meta_data->>'username', new.raw_user_meta_data->>'full_name');

  return new;
end $$;

create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();

create or replace function public.update_updated_at_column()
returns trigger language plpgsql as $$
begin
  new.updated_at = now();
  return new;
end $$;

create trigger update_auth_users_updated_at before update on public.auth_users
  for each row execute function public.update_updated_at_column();
create trigger update_profiles_updated_at before update on public.profiles
  for each row execute function public.update_updated_at_column();
create trigger update_tournaments_updated_at before update on public.tournaments
  for each row execute function public.update_updated_at_column();
create trigger update_tournament_categories_updated_at before update on public.tournament_categories
  for each row execute function public.update_updated_at_column();
create trigger update_registrations_updated_at before update on public.registrations
  for each row execute function public.update_updated_at_column();
create trigger update_tournament_rounds_updated_at before update on public.tournament_rounds
  for each row execute function public.update_updated_at_column();
create trigger update_tournament_games_updated_at before update on public.tournament_games
  for each row execute function public.update_updated_at_column();

-- Cupos: cada inscripción ocupa un lugar de su categoría (con bloqueo de fila
-- para que dos compras simultáneas no vendan el mismo último lugar).
create or replace function public.registrations_manage_spots()
returns trigger language plpgsql security definer set search_path = public as $$
declare
  v_total integer;
  v_taken integer;
begin
  if tg_op = 'INSERT' or (tg_op = 'UPDATE' and new.category_id <> old.category_id) then
    select spots_total, spots_taken into v_total, v_taken
    from public.tournament_categories
    where id = new.category_id
    for update;

    if v_taken >= v_total then
      raise exception 'No hay cupos disponibles en esta categoría'
        using errcode = 'P0001';
    end if;

    update public.tournament_categories
      set spots_taken = spots_taken + 1
      where id = new.category_id;
  end if;

  if tg_op = 'DELETE' or (tg_op = 'UPDATE' and new.category_id <> old.category_id) then
    update public.tournament_categories
      set spots_taken = greatest(spots_taken - 1, 0)
      where id = old.category_id;
  end if;

  if tg_op = 'DELETE' then
    return old;
  end if;
  return new;
end $$;

create trigger registrations_manage_spots
  after insert or delete or update of category_id on public.registrations
  for each row execute function public.registrations_manage_spots();

-- ============================================================================
-- 9. RLS
-- ============================================================================
alter table public.tournaments enable row level security;
alter table public.tournament_categories enable row level security;
alter table public.registrations enable row level security;
alter table public.tournament_rounds enable row level security;
alter table public.tournament_games enable row level security;

-- tournaments
create policy "Anyone can view published tournaments"
  on public.tournaments for select
  using (status = 'Publicado' or auth.uid() = owner_id);

create policy "Organizers can manage own tournaments"
  on public.tournaments for all
  using (auth.uid() = owner_id)
  with check (auth.uid() = owner_id);

create policy "Buyer accounts cannot create tournaments"
  on public.tournaments as restrictive for insert to authenticated
  with check (not public.is_buyer_account());

-- tournament_categories
create policy "Anyone can view active categories of published tournaments"
  on public.tournament_categories for select
  using (
    exists (
      select 1 from public.tournaments t
      where t.id = tournament_categories.tournament_id
        and ((t.status = 'Publicado' and tournament_categories.is_active = true)
             or t.owner_id = auth.uid())
    )
  );

create policy "Organizers can manage categories of own tournaments"
  on public.tournament_categories for all
  using (exists (
    select 1 from public.tournaments t
    where t.id = tournament_categories.tournament_id and t.owner_id = auth.uid()
  ))
  with check (exists (
    select 1 from public.tournaments t
    where t.id = tournament_categories.tournament_id and t.owner_id = auth.uid()
  ));

-- registrations
create policy "Users can view own registrations"
  on public.registrations for select
  using (auth.uid() = user_id);

create policy "Organizers can view registrations of own tournaments"
  on public.registrations for select
  using (exists (
    select 1 from public.tournaments t
    where t.id = registrations.tournament_id and t.owner_id = auth.uid()
  ));

create policy "Users can buy tickets of published tournaments"
  on public.registrations for insert
  with check (
    auth.uid() = user_id
    and exists (
      select 1
      from public.tournament_categories c
      join public.tournaments t on t.id = c.tournament_id
      where c.id = registrations.category_id
        and c.tournament_id = registrations.tournament_id
        and c.is_active = true
        and t.status = 'Publicado'
    )
  );

create policy "Organizers can update registrations of own tournaments"
  on public.registrations for update
  using (exists (
    select 1 from public.tournaments t
    where t.id = registrations.tournament_id and t.owner_id = auth.uid()
  ))
  with check (exists (
    select 1 from public.tournaments t
    where t.id = registrations.tournament_id and t.owner_id = auth.uid()
  ));

create policy "Organizers can delete registrations of own tournaments"
  on public.registrations for delete
  using (exists (
    select 1 from public.tournaments t
    where t.id = registrations.tournament_id and t.owner_id = auth.uid()
  ));

-- tournament_rounds
create policy "Anyone can view rounds of published tournaments"
  on public.tournament_rounds for select
  using (exists (
    select 1 from public.tournaments t
    where t.id = tournament_rounds.tournament_id
      and (t.status = 'Publicado' or t.owner_id = auth.uid())
  ));

create policy "Organizers can manage own tournament rounds"
  on public.tournament_rounds for all
  using (exists (
    select 1 from public.tournaments t
    where t.id = tournament_rounds.tournament_id and t.owner_id = auth.uid()
  ))
  with check (exists (
    select 1 from public.tournaments t
    where t.id = tournament_rounds.tournament_id and t.owner_id = auth.uid()
  ));

-- tournament_games
create policy "Anyone can view games of published tournaments"
  on public.tournament_games for select
  using (exists (
    select 1 from public.tournament_rounds r
    join public.tournaments t on t.id = r.tournament_id
    where r.id = tournament_games.round_id
      and (t.status = 'Publicado' or t.owner_id = auth.uid())
  ));

create policy "Organizers can manage games of own tournaments"
  on public.tournament_games for all
  using (exists (
    select 1 from public.tournament_rounds r
    join public.tournaments t on t.id = r.tournament_id
    where r.id = tournament_games.round_id and t.owner_id = auth.uid()
  ))
  with check (exists (
    select 1 from public.tournament_rounds r
    join public.tournaments t on t.id = r.tournament_id
    where r.id = tournament_games.round_id and t.owner_id = auth.uid()
  ));

-- ============================================================================
-- 10. RPC: crear torneo con categorías (atómico)
-- ============================================================================
-- p_owner_id se conserva por compatibilidad con la app, pero el dueño es
-- siempre auth.uid().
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
  if public.is_buyer_account(v_owner) then
    raise exception 'Las cuentas de comprador no pueden crear torneos' using errcode = '42501';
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

-- ============================================================================
-- 11. Permisos
-- ============================================================================
grant usage on schema public to anon, authenticated, service_role;

grant select on public.auth_users to authenticated;
grant select, insert, update on public.profiles to authenticated;
grant select on public.profiles to anon;

grant select on public.tournaments, public.tournament_categories,
  public.tournament_rounds, public.tournament_games to anon, authenticated;
grant insert, update, delete on public.tournaments, public.tournament_categories,
  public.tournament_rounds, public.tournament_games to authenticated;
grant select, insert, update, delete on public.registrations to authenticated;

grant all on all tables in schema public to service_role;
grant usage, select on all sequences in schema public to authenticated, service_role;

revoke execute on all functions in schema public from public, anon;
grant execute on function public.get_my_profile() to authenticated;
grant execute on function public.is_organizer_or_admin(uuid) to authenticated;
grant execute on function public.get_my_tournaments() to authenticated;
grant execute on function public.is_buyer_account(uuid) to authenticated;
grant execute on function public.create_tournament_with_categories(
  uuid, text, text, timestamptz, text, text, text, integer, text, numeric,
  text, timestamptz, timestamptz, integer, boolean, jsonb
) to authenticated;
