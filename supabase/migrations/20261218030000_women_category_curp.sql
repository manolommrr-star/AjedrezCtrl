-- ============================================================================
-- Categorías femeniles: la CURP del jugador no puede indicar H
-- ============================================================================
-- La posición 11 de la CURP es el sexo registrado (H, M o X); M y X pasan.
-- Misma regla que curpFitsCategory en la app. Solo aplica a compras: el
-- organizador puede hacer excepciones.
-- ============================================================================
create or replace function public.registrations_check_women_category()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if public.is_app_request()
     and auth.uid() is distinct from (select owner_id from public.tournaments where id = new.tournament_id)
     and coalesce(substr(new.curp, 11, 1), '') not in ('M', 'X')
     and exists (select 1 from public.tournament_categories where id = new.category_id and age_filter = 'Femenil') then
    raise exception 'Esta categoría es femenil. Elige otra o habla con el organizador.' using errcode = 'P0001';
  end if;
  return new;
end $$;
revoke execute on function public.registrations_check_women_category() from public, anon, authenticated;

create trigger registrations_check_women_category
  before insert on public.registrations
  for each row execute function public.registrations_check_women_category();
