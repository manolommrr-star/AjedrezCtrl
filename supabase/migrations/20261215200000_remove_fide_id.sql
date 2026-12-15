-- El formulario de registro no pide FIDE ID: se elimina de los boletos.
-- Respaldo previo: backups/2026-12-15_antes-quitar-fide/
-- (borra también su índice idx_registrations_fide_id y la restricción de formato)
alter table public.registrations drop column if exists fide_id;
