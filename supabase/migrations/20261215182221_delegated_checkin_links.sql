-- ============================================================================
-- Escáner delegado: enlace secreto para marcar asistencia sin cuenta
-- ============================================================================
-- El organizador genera un enlace /escanear/<token> por torneo y lo comparte
-- con su staff. Con ese token solo se puede:
--   * ver nombre/fecha del torneo y el conteo de llegadas,
--   * validar un boleto y marcar la llegada (o deshacerla en 10 minutos).
-- No expone correos, celulares, CURP ni permite editar nada más.
-- El token vive en su propia tabla (sin políticas) para que nunca se filtre
-- por la política pública de lectura de torneos; solo se usa vía funciones.
-- Cambiar el enlace invalida el anterior; desactivarlo lo borra.
-- ============================================================================

create table public.tournament_checkin_links (
  tournament_id bigint primary key references public.tournaments(id) on delete cascade,
  token uuid not null unique default gen_random_uuid(),
  created_at timestamptz not null default now()
);

alter table public.tournament_checkin_links enable row level security;
revoke all on public.tournament_checkin_links from anon, authenticated;

-- ---------------------------------------------------------------------------
-- Organizador: ver / cambiar / desactivar el enlace de su torneo
-- ---------------------------------------------------------------------------
create or replace function public.get_checkin_link(p_tournament_id bigint)
returns uuid language sql stable security definer set search_path = public as $$
  select l.token
  from public.tournament_checkin_links l
  join public.tournaments t on t.id = l.tournament_id
  where l.tournament_id = p_tournament_id and t.owner_id = auth.uid();
$$;

create or replace function public.reset_checkin_link(p_tournament_id bigint)
returns uuid language plpgsql security definer set search_path = public as $$
declare
  v_token uuid;
begin
  if not exists (
    select 1 from public.tournaments where id = p_tournament_id and owner_id = auth.uid()
  ) then
    raise exception 'No autorizado' using errcode = '42501';
  end if;

  insert into public.tournament_checkin_links (tournament_id)
  values (p_tournament_id)
  on conflict (tournament_id)
    do update set token = gen_random_uuid(), created_at = now()
  returning token into v_token;

  return v_token;
end $$;

create or replace function public.disable_checkin_link(p_tournament_id bigint)
returns void language plpgsql security definer set search_path = public as $$
begin
  if not exists (
    select 1 from public.tournaments where id = p_tournament_id and owner_id = auth.uid()
  ) then
    raise exception 'No autorizado' using errcode = '42501';
  end if;
  delete from public.tournament_checkin_links where tournament_id = p_tournament_id;
end $$;

-- ---------------------------------------------------------------------------
-- Staff (sin cuenta): sesión, check-in y deshacer — solo con token válido
-- ---------------------------------------------------------------------------
create or replace function public.scanner_tournament_id(p_token uuid)
returns bigint language sql stable security definer set search_path = public as $$
  select t.id
  from public.tournament_checkin_links l
  join public.tournaments t on t.id = l.tournament_id
  where l.token = p_token
    and t.status in ('Publicado', 'En curso');
$$;

create or replace function public.scanner_counts(p_tournament_id bigint)
returns json language sql stable security definer set search_path = public as $$
  select json_build_object(
    'total', count(*),
    'arrived', count(*) filter (where attendance_status = 'Presente')
  )
  from public.registrations
  where tournament_id = p_tournament_id
    and attendance_status <> 'Retirado';
$$;

create or replace function public.scanner_session(p_token uuid)
returns json language plpgsql stable security definer set search_path = public as $$
declare
  v_tid bigint := public.scanner_tournament_id(p_token);
  v_result json;
begin
  if v_tid is null then
    return null;
  end if;

  select json_build_object(
    'tournament', json_build_object('id', t.id, 'name', t.name, 'date', t.date, 'venue', t.venue),
    'counts', public.scanner_counts(t.id),
    'recent', coalesce((
      select json_agg(x order by x.checked_in_at desc)
      from (
        select r.id, r.full_name, c.name as category, r.checked_in_at
        from public.registrations r
        left join public.tournament_categories c on c.id = r.category_id
        where r.tournament_id = t.id and r.attendance_status = 'Presente'
        order by r.checked_in_at desc nulls last
        limit 8
      ) x
    ), '[]'::json)
  )
  into v_result
  from public.tournaments t
  where t.id = v_tid;

  return v_result;
end $$;

create or replace function public.scanner_check_in(p_token uuid, p_code text)
returns json language plpgsql security definer set search_path = public as $$
declare
  v_tid bigint := public.scanner_tournament_id(p_token);
  v_code text := btrim(coalesce(p_code, ''));
  v_json jsonb;
  v_reg bigint;
  v_tour bigint;
  v_match text[];
  v_row record;
begin
  if v_tid is null then
    return json_build_object('status', 'link_invalid');
  end if;

  -- 1. Interpretar el código: QR (JSON), AJZ-<torneo>-<boleto>, número o correo
  begin
    if v_code ~ '^\{.*\}$' then
      v_json := v_code::jsonb;
      v_reg := coalesce(v_json ->> 'registrationId', v_json ->> 'registration_id', v_json ->> 'id')::bigint;
      v_tour := coalesce(v_json ->> 'tournamentId', v_json ->> 'tournament_id')::bigint;
    elsif v_code ~* '^AJZ[-_ ]?\d{1,12}[-_ ]\d{1,12}$' then
      v_match := regexp_match(v_code, '^AJZ[-_ ]?(\d+)[-_ ](\d+)$', 'i');
      v_tour := v_match[1]::bigint;
      v_reg := v_match[2]::bigint;
    elsif v_code ~ '^#?\d{1,12}$' then
      v_reg := ltrim(v_code, '#')::bigint;
    elsif position('@' in v_code) > 1 then
      select r.id into v_reg
      from public.registrations r
      where r.tournament_id = v_tid and lower(r.email) = lower(v_code)
      limit 1;
      if v_reg is null then
        return json_build_object('status', 'not_found');
      end if;
    end if;
  exception when others then
    v_reg := null;
  end;

  if v_reg is null then
    return json_build_object('status', 'invalid_format');
  end if;
  if v_tour is not null and v_tour <> v_tid then
    return json_build_object('status', 'other_tournament');
  end if;

  -- 2. Buscar el boleto (con bloqueo para evitar doble entrada simultánea)
  select r.id, r.full_name, r.attendance_status, r.payment_status, r.checked_in_at, c.name as category
  into v_row
  from public.registrations r
  left join public.tournament_categories c on c.id = r.category_id
  where r.id = v_reg and r.tournament_id = v_tid
  for update of r;

  if not found then
    return json_build_object('status', 'not_found');
  end if;

  if v_row.attendance_status = 'Presente' then
    return json_build_object(
      'status', 'already_used',
      'registration', json_build_object(
        'id', v_row.id, 'full_name', v_row.full_name, 'category', v_row.category,
        'payment_status', v_row.payment_status, 'checked_in_at', v_row.checked_in_at
      ),
      'counts', public.scanner_counts(v_tid)
    );
  end if;

  if v_row.attendance_status = 'Retirado' then
    return json_build_object(
      'status', 'withdrawn',
      'registration', json_build_object(
        'id', v_row.id, 'full_name', v_row.full_name, 'category', v_row.category,
        'payment_status', v_row.payment_status, 'checked_in_at', null
      )
    );
  end if;

  -- 3. Marcar llegada
  update public.registrations
    set attendance_status = 'Presente', checked_in_at = now(), updated_at = now()
    where id = v_row.id;

  return json_build_object(
    'status', 'valid',
    'registration', json_build_object(
      'id', v_row.id, 'full_name', v_row.full_name, 'category', v_row.category,
      'payment_status', v_row.payment_status, 'checked_in_at', now()
    ),
    'counts', public.scanner_counts(v_tid)
  );
end $$;

create or replace function public.scanner_undo_check_in(p_token uuid, p_registration_id bigint)
returns json language plpgsql security definer set search_path = public as $$
declare
  v_tid bigint := public.scanner_tournament_id(p_token);
begin
  if v_tid is null then
    return json_build_object('status', 'link_invalid');
  end if;

  update public.registrations
    set attendance_status = 'Pendiente', checked_in_at = null, updated_at = now()
    where id = p_registration_id
      and tournament_id = v_tid
      and attendance_status = 'Presente'
      and checked_in_at > now() - interval '10 minutes';

  if not found then
    return json_build_object('status', 'too_late');
  end if;

  return json_build_object('status', 'undone', 'counts', public.scanner_counts(v_tid));
end $$;

-- ---------------------------------------------------------------------------
-- Permisos
-- ---------------------------------------------------------------------------
revoke execute on function public.get_checkin_link(bigint) from public, anon, authenticated;
revoke execute on function public.reset_checkin_link(bigint) from public, anon, authenticated;
revoke execute on function public.disable_checkin_link(bigint) from public, anon, authenticated;
revoke execute on function public.scanner_tournament_id(uuid) from public, anon, authenticated;
revoke execute on function public.scanner_counts(bigint) from public, anon, authenticated;
revoke execute on function public.scanner_session(uuid) from public, anon, authenticated;
revoke execute on function public.scanner_check_in(uuid, text) from public, anon, authenticated;
revoke execute on function public.scanner_undo_check_in(uuid, bigint) from public, anon, authenticated;

grant execute on function public.get_checkin_link(bigint) to authenticated;
grant execute on function public.reset_checkin_link(bigint) to authenticated;
grant execute on function public.disable_checkin_link(bigint) to authenticated;
grant execute on function public.scanner_session(uuid) to anon, authenticated;
grant execute on function public.scanner_check_in(uuid, text) to anon, authenticated;
grant execute on function public.scanner_undo_check_in(uuid, bigint) to anon, authenticated;
