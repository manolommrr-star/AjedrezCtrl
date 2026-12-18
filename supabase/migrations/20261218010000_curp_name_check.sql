-- ============================================================================
-- El nombre del jugador debe corresponder a su CURP
-- ============================================================================
-- Compara iniciales: primer apellido (letra 1), segundo apellido (letra 3, X si
-- no tiene) y nombre (letra 4). Misma regla que checkNameMatchesCurp en la app.
-- Solo aplica a compras: el organizador puede corregir datos y hacer excepciones.
-- ============================================================================

create or replace function public.curp_matches_name(p_name text, p_curp text)
returns boolean language plpgsql immutable set search_path = public as $$
declare
  w text[] := regexp_split_to_array(btrim(regexp_replace(
    upper(translate(
      regexp_replace(normalize(coalesce(p_name, ''), NFC), '[.''’`´]', '', 'g'),
      'áàäâãåéèëêíìïîóòöôõúùüûñçÁÀÄÂÃÅÉÈËÊÍÌÏÎÓÒÖÔÕÚÙÜÛÑÇ',
      'aaaaaaeeeeiiiiooooouuuuxcAAAAAAEEEEIIIIOOOOOUUUUXC')),
    '[^A-Z]+', ' ', 'g')), ' ');
  n integer := array_length(w, 1);
  v_first text := substr(p_curp, 1, 1);
  v_second text := substr(p_curp, 3, 1);
  v_given text := substr(p_curp, 4, 1);
  v_start integer;
begin
  -- Nombre primero: Ana López García. Con José o María por delante cuenta el segundo nombre.
  for i in 2..n loop
    if left(w[i], 1) = v_first
       and (left(w[1], 1) = v_given
            or (w[1] in ('JOSE', 'J', 'MARIA', 'MA', 'M')
                and exists (select 1 from generate_series(2, i - 1) g where left(w[g], 1) = v_given)))
       and (v_second = 'X' or exists (select 1 from generate_series(i + 1, n) g where left(w[g], 1) = v_second))
    then
      return true;
    end if;
  end loop;

  -- Apellidos primero: López García Ana.
  if left(w[1], 1) = v_first then
    v_start := case when v_second = 'X' then 1
      else (select min(g) from generate_series(2, n) g where left(w[g], 1) = v_second) end;
    return v_start is not null
      and exists (select 1 from generate_series(v_start + 1, n) g where left(w[g], 1) = v_given);
  end if;
  return false;
end $$;
revoke execute on function public.curp_matches_name(text, text) from public, anon, authenticated;

create or replace function public.registrations_check_name()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if public.is_app_request() and new.curp is not null
     and auth.uid() is distinct from (select owner_id from public.tournaments where id = new.tournament_id)
     and not public.curp_matches_name(new.full_name, new.curp) then
    raise exception 'El nombre no coincide con la CURP. Escríbelo completo, como aparece en ella.'
      using errcode = 'P0001';
  end if;
  return new;
end $$;
revoke execute on function public.registrations_check_name() from public, anon, authenticated;

create trigger registrations_check_name
  before insert on public.registrations
  for each row execute function public.registrations_check_name();
