-- El formulario de registro no pide Elo: se elimina de jugadores y de categorías.
-- Respaldo previo: backups/2026-12-15_antes-quitar-elo/

-- 1. La función de creación de torneos deja de leer min_elo/max_elo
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
      min_age, max_age,
      price_mxn, spots_total, spots_taken, is_active
    )
    select
      v_tournament_id,
      cat->>'name',
      cat->>'description',
      cat->>'age_filter',
      (cat->>'min_age')::int,
      (cat->>'max_age')::int,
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

-- 2. Columnas
alter table public.registrations drop column if exists elo_rating;
alter table public.tournament_categories drop column if exists min_elo;
alter table public.tournament_categories drop column if exists max_elo;
