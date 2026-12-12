-- =====================================================================
-- Tipos de incidencia "Sin tiempo de seguimiento (solo registro)"
-- Proyecto OPERACIÓN (supabaseOperacion). Idempotente.
-- Supabase -> SQL Editor -> pegar todo -> Run.
--
-- Solo si ya ejecutaste supabase/administrar_y_reglas_tiempo.sql antes de
-- este cambio: permite tiempo_seguimiento_minutos = 0, que la app usa para
-- los tipos sin tiempo de seguimiento (sin hora límite ni alertas
-- Por vencer / Vencida; se muestran como "Solo registro (sin SLA)").
-- =====================================================================
begin;

alter table public.cat_tipos_incidencia
  drop constraint if exists cat_tipos_incidencia_tiempo_check;
alter table public.cat_tipos_incidencia
  add constraint cat_tipos_incidencia_tiempo_check
  check (tiempo_seguimiento_minutos between 0 and 43200);  -- 0 = solo registro

commit;
