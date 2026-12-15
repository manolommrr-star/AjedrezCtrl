-- ============================================================================
-- Un boleto por cuenta (correo) por torneo
-- ============================================================================
-- Cada correo verificado puede tener un solo boleto en cada torneo. Si intenta
-- comprar otro, la app muestra el que ya tiene. Se mantiene además la regla de
-- un boleto por CURP en cada categoría.
-- ============================================================================

alter table public.registrations
  add constraint registrations_tournament_user_key unique (tournament_id, user_id);
