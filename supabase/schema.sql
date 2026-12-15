-- OBSOLETO: la fuente de verdad es supabase/migrations/20261215165304_init_schema.sql
-- Se conserva solo como referencia histórica; no lo apliques.

-- ============================================================================
-- SUPABASE AUTH INTEGRATION SCHEMA
-- ============================================================================
-- This schema uses Supabase Auth UUID (auth.users.id) as the primary key
-- for all user-related tables. User creation/management is done EXCLUSIVELY
-- through Supabase Auth Console or Auth API.
-- ============================================================================

-- Enable required extensions
create extension if not exists "uuid-ossp";
create extension if not exists "pgcrypto";

-- ============================================================================
-- 1. AUTHENTICATION TABLE (Reference/Control only)
-- ============================================================================
-- This table exists ONLY for access control and audit purposes.
-- It mirrors the Supabase Auth user ID and tracks authentication metadata.
-- DO NOT insert users here manually - use Supabase Auth.
-- ============================================================================

create table if not exists public.auth_users (
  -- Primary key IS the Supabase Auth UUID
  id uuid primary key references auth.users(id) on delete cascade,

  -- Authentication status and metadata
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

  -- Access control
  is_active boolean default true,
  role text default 'user' check (role in ('user', 'organizer', 'admin'))
);

-- Index for active users lookup
create index if not exists idx_auth_users_active on public.auth_users (is_active) where is_active = true;
create index if not exists idx_auth_users_email on public.auth_users (email);

-- RLS: Users can only see their own auth record
alter table public.auth_users enable row level security;

create policy "Users can view own auth record"
  on public.auth_users for select
  using (auth.uid() = id);

create policy "Service role can manage auth_users"
  on public.auth_users for all
  using (auth.role() = 'service_role');

-- ============================================================================
-- 2. USER PROFILES TABLE (Extended user data)
-- ============================================================================
-- Linked to auth_users via Supabase Auth UUID.
-- This is where you store display name, avatar, preferences, etc.
-- ============================================================================

create table if not exists public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,

  username text unique,
  full_name text,
  avatar_url text,
  bio text,
  phone text,
  date_of_birth date,
  country text,
  city text,

  -- Preferences
  language text default 'es',
  timezone text default 'America/Mexico_City',
  email_notifications boolean default true,
  push_notifications boolean default true,

  -- Status
  is_active boolean default true,
  is_verified boolean default false,
  verification_token text,
  verified_at timestamptz,

  -- Timestamps
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- Indexes
create index if not exists idx_profiles_username on public.profiles (username);
create index if not exists idx_profiles_active on public.profiles (is_active) where is_active = true;

-- RLS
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

create policy "Service role can manage profiles"
  on public.profiles for all
  using (auth.role() = 'service_role');

-- ============================================================================
-- 3. TOURNAMENTS TABLE (Linked to organizer via Supabase Auth UUID)
-- ============================================================================

create table if not exists public.tournaments (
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
  status text not null default 'Borrador' check (status in ('Borrador', 'Publicado', 'En curso', 'Finalizado', 'Cancelado')),

  -- FIDE / Swiss Manager export fields
  organizer text,
  start_date date,
  end_date date,
  prize_money integer,
  fide_event_id text,
  check (end_date is null or start_date is null or end_date >= start_date),

  -- Registration settings
  registration_open_at timestamptz,
  registration_close_at timestamptz,
  max_participants integer,
  require_approval boolean default false,

  -- Metadata
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- Indexes
create index if not exists idx_tournaments_owner on public.tournaments (owner_id);
create index if not exists idx_tournaments_status on public.tournaments (status);
create index if not exists idx_tournaments_date on public.tournaments (date);
create index if not exists idx_tournaments_slug on public.tournaments (slug);

-- RLS
alter table public.tournaments enable row level security;

create policy "Anyone can view published tournaments"
  on public.tournaments for select
  using (status = 'Publicado' or auth.uid() = owner_id);

create policy "Organizers can manage own tournaments"
  on public.tournaments for all
  using (auth.uid() = owner_id)
  with check (auth.uid() = owner_id);

create policy "Service role can manage tournaments"
  on public.tournaments for all
  using (auth.role() = 'service_role');

-- ============================================================================
-- 4. TOURNAMENT CATEGORIES TABLE
-- ============================================================================

create table if not exists public.tournament_categories (
  id bigserial primary key,
  tournament_id bigint not null references public.tournaments(id) on delete cascade,
  name text not null,
  description text,
  age_filter text not null check (age_filter in ('Libre', 'Sub-8', 'Sub-10', 'Sub-12', 'Sub-14', 'Sub-16', 'Sub-18', 'Sub-20', 'Veterano', 'Femenil', 'Mixta')),
  min_age integer,
  max_age integer,
  min_elo integer,
  max_elo integer,
  price_mxn numeric(10,2) not null default 0,
  spots_total integer not null default 0,
  spots_taken integer not null default 0,
  is_active boolean default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- Indexes
create index if not exists idx_tournament_categories_tournament on public.tournament_categories (tournament_id);
create index if not exists idx_tournament_categories_active on public.tournament_categories (is_active) where is_active = true;

-- RLS
alter table public.tournament_categories enable row level security;

create policy "Anyone can view active categories of published tournaments"
  on public.tournament_categories for select
  using (
    is_active = true and exists (
      select 1 from public.tournaments t
      where t.id = tournament_categories.tournament_id
      and (t.status = 'Publicado' or t.owner_id = auth.uid())
    )
  );

create policy "Organizers can manage categories of own tournaments"
  on public.tournament_categories for all
  using (
    exists (
      select 1 from public.tournaments t
      where t.id = tournament_categories.tournament_id
      and t.owner_id = auth.uid()
    )
  )
  with check (
    exists (
      select 1 from public.tournaments t
      where t.id = tournament_categories.tournament_id
      and t.owner_id = auth.uid()
    )
  );

create policy "Service role can manage categories"
  on public.tournament_categories for all
  using (auth.role() = 'service_role');

-- ============================================================================
-- 5. REGISTRATIONS / PARTICIPANTS TABLE
-- ============================================================================

create table if not exists public.registrations (
  id bigserial primary key,
  tournament_id bigint not null references public.tournaments(id) on delete cascade,
  category_id bigint not null references public.tournament_categories(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,

  -- Participant info (can differ from profile)
  full_name text not null,
  email text not null,
  phone text,
  date_of_birth date,
  elo_rating integer,
  fide_id text check (fide_id is null or fide_id = '' or fide_id ~ '^[0-9]{6}$'),
  club text,

  -- Payment
  payment_status text not null default 'Pendiente' check (payment_status in ('Pendiente', 'Pagado', 'Reembolsado', 'Exento')),
  payment_reference text,
  payment_amount numeric(10,2),
  paid_at timestamptz,

  -- Attendance
  attendance_status text not null default 'Pendiente' check (attendance_status in ('Pendiente', 'Presente', 'Ausente', 'Retirado')),
  checked_in_at timestamptz,

  -- Metadata
  registered_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),

  -- Ensure one registration per user per category
  unique (category_id, user_id)
);

-- Indexes
create index if not exists idx_registrations_tournament on public.registrations (tournament_id);
create index if not exists idx_registrations_user on public.registrations (user_id);
create index if not exists idx_registrations_category on public.registrations (category_id);
create index if not exists idx_registrations_payment on public.registrations (payment_status);

-- RLS
alter table public.registrations enable row level security;

create policy "Users can view own registrations"
  on public.registrations for select
  using (auth.uid() = user_id);

create policy "Organizers can view registrations of own tournaments"
  on public.registrations for select
  using (
    exists (
      select 1 from public.tournaments t
      where t.id = registrations.tournament_id
      and t.owner_id = auth.uid()
    )
  );

create policy "Users can create own registrations"
  on public.registrations for insert
  with check (auth.uid() = user_id);

create policy "Organizers can update registrations of own tournaments"
  on public.registrations for update
  using (
    exists (
      select 1 from public.tournaments t
      where t.id = registrations.tournament_id
      and t.owner_id = auth.uid()
    )
  )
  with check (
    exists (
      select 1 from public.tournaments t
      where t.id = registrations.tournament_id
      and t.owner_id = auth.uid()
    )
  );

create policy "Service role can manage registrations"
  on public.registrations for all
  using (auth.role() = 'service_role');

-- ============================================================================
-- 6. AUTOMATIC PROFILE CREATION TRIGGER
-- ============================================================================
-- When a user signs up via Supabase Auth, automatically create:
-- 1. auth_users record (for access control)
-- 2. profiles record (for extended data)
-- ============================================================================

create or replace function public.handle_new_user()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  -- Insert into auth_users (access control table)
  insert into public.auth_users (id, email, email_confirmed_at, raw_app_meta_data, raw_user_meta_data, role)
  values (
    new.id,
    new.email,
    new.email_confirmed_at,
    new.raw_app_meta_data,
    new.raw_user_meta_data,
    coalesce(new.raw_user_meta_data->>'role', 'user')
  );

  -- Insert into profiles (extended data)
  insert into public.profiles (id, username, full_name)
  values (
    new.id,
    new.raw_user_meta_data->>'username',
    new.raw_user_meta_data->>'full_name'
  );

  return new;
end $$;

-- Trigger on auth.users insert
drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();

-- ============================================================================
-- 7. UPDATE TIMESTAMP TRIGGER
-- ============================================================================

create or replace function public.update_updated_at_column()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  new.updated_at = now();
  return new;
end $$;

create trigger update_auth_users_updated_at
  before update on public.auth_users
  for each row execute function public.update_updated_at_column();

create trigger update_profiles_updated_at
  before update on public.profiles
  for each row execute function public.update_updated_at_column();

create trigger update_tournaments_updated_at
  before update on public.tournaments
  for each row execute function public.update_updated_at_column();

create trigger update_tournament_categories_updated_at
  before update on public.tournament_categories
  for each row execute function public.update_updated_at_column();

create trigger update_registrations_updated_at
  before update on public.registrations
  for each row execute function public.update_updated_at_column();

-- ============================================================================
-- 8. HELPER FUNCTIONS
-- ============================================================================

-- Get current user's profile with auth info
create or replace function public.get_my_profile()
returns json language plpgsql security definer set search_path = public as $$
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

-- Check if user is organizer or admin
create or replace function public.is_organizer_or_admin(user_id uuid default auth.uid())
returns boolean language sql security definer set search_path = public as $$
  select exists (
    select 1 from public.auth_users
    where id = user_id
    and is_active = true
    and role in ('organizer', 'admin')
  );
$$;

-- Get tournaments for current user (as organizer)
create or replace function public.get_my_tournaments()
returns setof public.tournaments language sql security definer set search_path = public as $$
  select * from public.tournaments
  where owner_id = auth.uid()
  order by created_at desc;
$$;

-- ============================================================================
-- 9. GRANTS
-- ============================================================================

grant usage on schema public to anon, authenticated, service_role;

grant select on public.auth_users to anon, authenticated;
grant all on public.auth_users to service_role;

grant select, insert, update on public.profiles to authenticated;
grant all on public.profiles to service_role;

grant select on public.tournaments to anon, authenticated;
grant insert, update, delete on public.tournaments to authenticated;
grant all on public.tournaments to service_role;

grant select on public.tournament_categories to anon, authenticated;
grant insert, update, delete on public.tournament_categories to authenticated;
grant all on public.tournament_categories to service_role;

grant select, insert on public.registrations to authenticated;
grant update, delete on public.registrations to authenticated;
grant all on public.registrations to service_role;

grant usage, select on sequence public.registrations_id_seq to authenticated;
grant usage, select on sequence public.tournament_categories_id_seq to authenticated;

grant execute on function public.get_my_profile to authenticated;
grant execute on function public.is_organizer_or_admin to authenticated;
grant execute on function public.get_my_tournaments to authenticated;

-- ============================================================================
-- FUNCIÓN RPC: Crear torneo con categorías de forma atómica
-- ============================================================================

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
  v_tournament_id bigint;
  v_slug text;
  v_result json;
begin
  -- Generar slug
  v_slug := lower(regexp_replace(p_name, '[^a-z0-9]+', '-', 'g'));
  v_slug := regexp_replace(v_slug, '^-|-$', '', 'g');
  v_slug := v_slug || '-' || extract(epoch from now())::text;

  -- Insertar torneo
  insert into public.tournaments (
    owner_id, slug, name, description, date, modality, venue,
    system, rounds, time_control, prize_mxn, rules,
    registration_open_at, registration_close_at,
    max_participants, require_approval, status
  ) values (
    p_owner_id, v_slug, p_name, p_description, p_date, p_modality, p_venue,
    p_system, p_rounds, p_time_control, p_prize_mxn, p_rules,
    p_registration_open_at, p_registration_close_at,
    p_max_participants, p_require_approval, 'Publicado'
  ) returning id into v_tournament_id;

  -- Insertar categorías si las hay
  if p_categories is not null and jsonb_array_length(p_categories) > 0 then
    insert into public.tournament_categories (
      tournament_id, name, description, age_filter,
      min_age, max_age, min_elo, max_elo,
      price_mxn, spots_total, spots_taken, is_active
    )
    select
      v_tournament_id,
      (cat->>'name')::text,
      (cat->>'description')::text,
      (cat->>'age_filter')::text,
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

  -- Retornar el torneo creado con sus categorías
  select json_build_object(
    'tournament_id', v_tournament_id,
    'slug', v_slug,
    'name', p_name,
    'categories_count', coalesce(jsonb_array_length(p_categories), 0)
  ) into v_result;

  return v_result;
end $$;

grant execute on function public.create_tournament_with_categories to authenticated;
grant usage, select on sequence public.tournaments_id_seq to authenticated;

-- ============================================================================
-- ROUNDS & GAMES (Swiss Manager export)
-- ============================================================================

create table if not exists public.tournament_rounds (
  id bigint generated by default as identity primary key,
  tournament_id bigint not null references public.tournaments(id) on delete cascade,
  number integer not null check (number > 0),
  start_time timestamptz,
  end_time timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (tournament_id, number)
);

create index if not exists idx_tournament_rounds_tournament
  on public.tournament_rounds (tournament_id, number);

create table if not exists public.tournament_games (
  id bigint generated by default as identity primary key,
  round_id bigint not null references public.tournament_rounds(id) on delete cascade,
  white_id bigint references public.registrations(id) on delete set null,
  black_id bigint references public.registrations(id) on delete set null,
  result text check (result is null or result in ('1-0', '0-1', '1/2-1/2', '*', '')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists idx_tournament_games_round
  on public.tournament_games (round_id);

alter table public.tournament_rounds enable row level security;
alter table public.tournament_games enable row level security;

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
    where t.id = tournament_rounds.tournament_id
    and t.owner_id = auth.uid()
  ))
  with check (exists (
    select 1 from public.tournaments t
    where t.id = tournament_rounds.tournament_id
    and t.owner_id = auth.uid()
  ));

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
    where r.id = tournament_games.round_id
    and t.owner_id = auth.uid()
  ))
  with check (exists (
    select 1 from public.tournament_rounds r
    join public.tournaments t on t.id = r.tournament_id
    where r.id = tournament_games.round_id
    and t.owner_id = auth.uid()
  ));

create policy "Service role can manage tournament rounds"
  on public.tournament_rounds for all
  using (auth.role() = 'service_role');

create policy "Service role can manage tournament games"
  on public.tournament_games for all
  using (auth.role() = 'service_role');

grant select on public.tournament_rounds to anon, authenticated;
grant insert, update, delete on public.tournament_rounds to authenticated;
grant all on public.tournament_rounds to service_role;

grant select on public.tournament_games to anon, authenticated;
grant insert, update, delete on public.tournament_games to authenticated;
grant all on public.tournament_games to service_role;

grant usage, select on sequence public.tournament_rounds_id_seq to authenticated;
grant usage, select on sequence public.tournament_games_id_seq to authenticated;
