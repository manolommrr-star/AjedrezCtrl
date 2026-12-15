-- ============================================================================
-- Registro de organizadores cerrado
-- ============================================================================
-- El registro de Supabase sigue abierto porque la compra de boletos crea
-- cuentas de comprador con el código por correo. Aquí se cierra para todo lo
-- demás: una cuenta nueva solo se crea si
--   * es de comprador (account_type = 'buyer': no puede usar el panel ni
--     crear torneos), o
--   * su correo está autorizado en organizer_allowlist.
--
-- Para dar de alta a un organizador nuevo:
--   insert into public.organizer_allowlist (email) values ('correo@ejemplo.com');
-- y después crear su cuenta en Supabase → Authentication → Add user.
-- Las cuentas que ya existen no cambian.
-- ============================================================================

create table public.organizer_allowlist (
  email text primary key check (email = lower(btrim(email))),
  note text,
  created_at timestamptz not null default now()
);

alter table public.organizer_allowlist enable row level security;
revoke all on public.organizer_allowlist from anon, authenticated;

create or replace function public.handle_new_user()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if coalesce(new.raw_user_meta_data->>'account_type', '') <> 'buyer'
     and not exists (
       select 1 from public.organizer_allowlist a where a.email = lower(btrim(new.email))
     ) then
    raise exception 'El registro de organizadores está cerrado.'
      using errcode = '42501';
  end if;

  insert into public.auth_users (id, email, email_confirmed_at, raw_app_meta_data, raw_user_meta_data, role)
  values (new.id, new.email, new.email_confirmed_at, new.raw_app_meta_data, new.raw_user_meta_data, 'user');

  insert into public.profiles (id, username, full_name)
  values (new.id, new.raw_user_meta_data->>'username', new.raw_user_meta_data->>'full_name');

  return new;
end $$;
