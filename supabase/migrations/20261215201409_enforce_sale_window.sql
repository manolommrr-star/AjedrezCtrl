-- Respeta las fechas de venta del torneo: no se venden boletos antes de la
-- apertura ni después del cierre (registration_open_at / registration_close_at).
-- Aplica a compras desde la app; el servidor y SQL (service_role) no se bloquean.

create or replace function public.registrations_check_sale_window()
returns trigger language plpgsql security definer set search_path = public as $$
declare
  v_open timestamptz;
  v_close timestamptz;
begin
  if not public.is_app_request() then
    return new;
  end if;

  select t.registration_open_at, t.registration_close_at
    into v_open, v_close
  from public.tournaments t
  where t.id = new.tournament_id;

  if v_close is not null and now() > v_close then
    raise exception 'La venta de boletos para este torneo ya cerró.' using errcode = 'P0001';
  end if;
  if v_open is not null and now() < v_open then
    raise exception 'La venta de boletos para este torneo todavía no abre.' using errcode = 'P0001';
  end if;

  return new;
end $$;

revoke execute on function public.registrations_check_sale_window() from public, anon, authenticated;

drop trigger if exists registrations_check_sale_window on public.registrations;
create trigger registrations_check_sale_window
  before insert on public.registrations
  for each row execute function public.registrations_check_sale_window();
