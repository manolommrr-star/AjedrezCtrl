# Exportación a Swiss Manager (XML) — Manual de pruebas

## Formato real de importación de Swiss Manager

Swiss Manager no importa un torneo completo en un solo XML. Según la guía
oficial *XML-Import SwissManager* (Heinz Herzog, swiss-manager.at), los
archivos son documentos independientes con raíz propia:

- **Jugadores**: raíz `<Players>` con hijos `<Player>` (atributos
  `PlayerUniqueId`, `Lastname`, `Firstname` obligatorios; opcionales
  `Federation`, `Rating`, `Birthday` en formato `AAAAMMDD`, `FIDEId`,
  `Group`, `Club`, entre otros).
- **Resultados**: raíz `<Results>` con hijos
  `<Result Round="1" PlayerWhiteUniqueId=".." PlayerBlackUniqueId=".." Res="1-0"/>`
  (el empate se escribe `Res="1/2"`). Las partidas deben existir ya en
  Swiss Manager (pairings) para importarlos.

Un archivo con raíz `<tournament>` y `<players>` en minúscula produce el
error **"Tag <Players> not found"**. El generador de AjedrezCtrl produce
ambos documentos por separado.

## Antes de desplegar

Aplica primero la migración `supabase/migrations/20261215165304_init_schema.sql` (esquema consolidado)
(`supabase db push` o pegarla en el SQL editor de Supabase). El código selecciona
las columnas nuevas (`organizer`, `start_date`, `end_date`, `prize_money`,
`fide_event_id`, `registrations.fide_id`) y las tablas `tournament_rounds` /
`tournament_games`; sin la migración, PostgREST devolverá error.

## Flujo completo

1. **Crear el torneo** (panel del organizador → Crear torneo):
   - Completa nombre, fecha/hora de inicio, sede y **organizador** (obligatorio).
   - Fecha de fin opcional en el alta, pero obligatoria para exportar; debe ser
     ≥ fecha de inicio (el formulario muestra error si es anterior).
   - Premio total (MXN). El ID del evento FIDE no se pide: lo gestiona Swiss Manager.
   - Publica el torneo.
2. **Inscribir jugadores** desde `/torneos/<slug>`. La fecha de nacimiento es
   obligatoria; el Elo ya no se pide. Tampoco se pide el FIDE ID del jugador:
   el atributo `FIDEId` del XML se exporta vacío.
3. **Registrar rondas (opcional pero validado si se exporta)**: crea las rondas
   con `createRound` y guarda partidas con `saveRoundResults` del store
   (`src/features/tournaments/services/tournaments-store.ts`). La cantidad de
   rondas guardadas debe coincidir con `rounds` del torneo.
4. **Exportar jugadores**:
   - Vista pública del torneo → botón **«Exportar a Swiss Manager (XML)»**
     (requiere sesión del organizador dueño; si faltan datos muestra la lista).
   - Panel de gestión de inscripciones → mismo botón (valida los datos del torneo).
   - API: `GET /api/tournaments/:id/export` (sesión del dueño) devuelve el XML
     de jugadores con `Content-Disposition: attachment; filename="suizo-<slug>-<yyyy-MM-dd>.xml"`;
     con datos faltantes responde `422` con `{ missing: [...] }`.
   - API resultados: `GET /api/tournaments/:id/export?type=results` devuelve el
     XML `<Results>` (filename `suizo-<slug>-resultados-<yyyy-MM-dd>.xml`).
5. **Validar el archivo**: ábrelo y confirma que la raíz es `<Players>` y que
   cada `<Player>` trae `PlayerUniqueId`, `Lastname`, `Firstname`, `Federation`,
   `Rating`, `Birthday`, `FIDEId`, `Group` y `Club`.
6. **Importar en Swiss Manager**:
   1. Crea primero el torneo en Swiss Manager (New Tournament) con rondas,
      ritmo y sede equivalentes.
   2. Menú de importación → **Import Players (XML)** y selecciona el archivo.
      Ojo: la importación borra los jugadores ya cargados en ese torneo.
   3. Genera los pairings en Swiss Manager y luego importa los resultados con
      **Import Player-Results (XML)** usando el archivo `?type=results`.

## Notas

- Los `PlayerUniqueId` son secuenciales según el orden por Elo descendente;
  el archivo de resultados usa los mismos ids, así que expórtalos con el
  mismo conjunto de inscritos.
- La exportación CSV de Swiss Manager fue eliminada a petición; quedan Excel,
  CSV estándar y XML.
