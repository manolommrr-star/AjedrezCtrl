-- ============================================================================
-- CURP y ciudad en las inscripciones
-- ============================================================================
-- * curp: obligatoria en la compra pública (la app la valida, incluido el
--   dígito verificador). Nullable en la base para no romper inscripciones
--   anteriores; si viene, debe tener formato de CURP.
-- * city: opcional.
-- * El jugador se identifica por su CURP: un mismo CURP no puede tener dos
--   boletos en la misma categoría. Se elimina la regla "un boleto por correo
--   por categoría", para que un mismo correo (p. ej. un papá) pueda comprar
--   boletos para varios jugadores.
-- ============================================================================

alter table public.registrations
  add column curp text
    constraint registrations_curp_format
    check (curp is null or curp ~ '^[A-Z][AEIOUX][A-Z]{2}[0-9]{6}[HMX][A-Z]{5}[A-Z0-9][0-9]$'),
  add column city text;

create unique index registrations_category_curp_key
  on public.registrations (category_id, curp)
  where curp is not null;

alter table public.registrations
  drop constraint registrations_category_id_user_id_key;

-- La compra pública exige CURP y celular de 10 dígitos también en la base,
-- no solo en el formulario.
drop policy "Users can buy tickets of published tournaments" on public.registrations;
create policy "Users can buy tickets of published tournaments"
  on public.registrations for insert
  with check (
    auth.uid() = user_id
    and curp is not null
    and phone ~ '^[0-9]{10}$'
    and exists (
      select 1
      from public.tournament_categories c
      join public.tournaments t on t.id = c.tournament_id
      where c.id = registrations.category_id
        and c.tournament_id = registrations.tournament_id
        and c.is_active = true
        and t.status = 'Publicado'
    )
  );
