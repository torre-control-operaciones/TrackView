-- =====================================================================
-- Área a la que pertenece cada tipo de incidencia (Administrar › Tipos de
-- incidencia y reglas). Proyecto OPERACIÓN (supabaseOperacion). Idempotente.
-- Supabase -> SQL Editor -> pegar todo -> Run.
--
-- cat_tipos_incidencia.area : área del tipo (null = sin área). Es informativa:
--   no cambia el área destino de la transferencia ni los permisos.
-- =====================================================================
alter table public.cat_tipos_incidencia add column if not exists area text;

-- PostgREST: recargar el esquema para que la API vea la columna nueva.
notify pgrst, 'reload schema';
