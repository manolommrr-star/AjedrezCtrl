-- OBSOLETO: la fuente de verdad es supabase/migrations/20261215165304_init_schema.sql
-- Se conserva solo como referencia histórica; no lo apliques.

-- ============================================================================
-- FUNCIÓN RPC: Crear torneo con categorías de forma atómica
-- Ejecutar este archivo en el SQL Editor de Supabase
-- ============================================================================

-- Función RPC para creación atómica de torneo + categorías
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

  -- Retornar resultado
  select json_build_object(
    'tournament_id', v_tournament_id,
    'slug', v_slug,
    'name', p_name,
    'categories_count', coalesce(jsonb_array_length(p_categories), 0)
  ) into v_result;

  return v_result;
end $$;

-- Permitir ejecución a usuarios autenticados
grant execute on function public.create_tournament_with_categories to authenticated;

-- Permitir uso de secuencias para inserciones
grant usage, select on sequence public.registrations_id_seq to authenticated;
grant usage, select on sequence public.tournament_categories_id_seq to authenticated;

-- ============================================================================
-- FIN
-- ============================================================================
