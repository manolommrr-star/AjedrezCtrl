-- ============================================================================
-- Organizadores exentos de la comisión de la plataforma
-- ============================================================================
-- Solo se cambia desde el panel de Supabase o SQL. El organizador puede leer su
-- valor pero no modificarlo: en organizers la app solo puede actualizar full_name.
-- Aplica a los cobros que se abran después del cambio.
alter table public.organizers add column fee_exempt boolean not null default false;
comment on column public.organizers.fee_exempt is 'No paga la comisión de la plataforma en los cobros en línea';
