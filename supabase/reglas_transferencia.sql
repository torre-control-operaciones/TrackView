-- =====================================================================
-- Reglas de transferencia automática por tipo de incidencia
-- Proyecto OPERACIÓN (supabaseOperacion). Idempotente.
-- Supabase -> SQL Editor -> pegar todo -> Run.
--
-- cat_tipos_incidencia
--   transferencia_automatica     : al registrar una incidencia de este tipo
--                                  se asigna sola al área destino.
--   area_transferencia_auto      : área destino (INCIDENCIAS.area_escalamiento).
--   meta_respuesta_area_minutos  : meta informativa de atención del área.
--
-- INCIDENCIAS
--   transferida_en    : momento en que la incidencia pasó al área (inicia el
--                       cronómetro de atención del área).
--   atendida_area_en  : momento en que el área registró su atención o se
--                       cerró la incidencia (detiene el cronómetro).
-- =====================================================================
begin;

alter table public.cat_tipos_incidencia
  add column if not exists area_transferencia_auto text,
  add column if not exists transferencia_automatica boolean not null default false,
  add column if not exists meta_respuesta_area_minutos integer;

alter table public.cat_tipos_incidencia
  drop constraint if exists cat_tipos_incidencia_meta_area_check;
alter table public.cat_tipos_incidencia
  add constraint cat_tipos_incidencia_meta_area_check
  check (meta_respuesta_area_minutos is null or meta_respuesta_area_minutos between 1 and 43200);

-- Una regla activa necesita área destino.
alter table public.cat_tipos_incidencia
  drop constraint if exists cat_tipos_incidencia_transferencia_check;
alter table public.cat_tipos_incidencia
  add constraint cat_tipos_incidencia_transferencia_check
  check (not transferencia_automatica or nullif(btrim(area_transferencia_auto), '') is not null);

alter table public."INCIDENCIAS"
  add column if not exists transferida_en timestamptz,
  add column if not exists atendida_area_en timestamptz;

alter table public."INCIDENCIAS"
  drop constraint if exists incidencias_atencion_area_check;
alter table public."INCIDENCIAS"
  add constraint incidencias_atencion_area_check
  check (atendida_area_en is null or (transferida_en is not null and atendida_area_en >= transferida_en));

-- Incidencias esperando atención del área (Centro de control / Análisis).
create index if not exists incidencias_transferencia_pendiente_idx
  on public."INCIDENCIAS" (area_escalamiento, transferida_en)
  where transferida_en is not null and atendida_area_en is null;

commit;

-- PostgREST: recargar el esquema para que la API vea las columnas nuevas.
notify pgrst, 'reload schema';
