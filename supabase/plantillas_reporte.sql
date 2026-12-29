-- =====================================================================
-- Plantillas de reporte PDF por incidencia, por operador y de sanción laboral
-- Proyecto OPERACIÓN (supabaseOperacion). Idempotente.
-- Supabase -> SQL Editor -> pegar todo -> Run.
--
-- tipo_incidencia_codigo : cat_tipos_incidencia.codigo; null = plantilla
--                          general (todos los tipos sin plantilla propia).
-- campos_iniciales       : lista de campos a mostrar en "Información inicial"
--                          (claves de lib/reportes/plantillas.ts). En las de
--                          operador, los bloques del expediente.
-- alcance                : 'incidencia' (reporte de incidencia), 'operador'
--                          (expediente desde la Ficha 360 y Bitácoras) o
--                          'sancion' (sanción laboral desde la Ficha 360).
-- firmantes              : nombres de quienes firman la sanción laboral.
-- Si la tabla ya existía, vuelve a ejecutar este script: agrega las columnas y
-- plantillas que falten sin tocar las guardadas.
--
-- Todos los usuarios con sesión las leen (botón "Generar reporte PDF"); solo
-- el servidor (service_role) las escribe desde Administrar.
-- =====================================================================
begin;

create table if not exists public.plantillas_reporte (
  id                     uuid primary key default gen_random_uuid(),
  nombre                 text not null,
  tipo_incidencia_codigo text,
  encabezado_titulo      text not null,
  subtitulo_empresa      text,
  campos_iniciales       jsonb not null default '[]'::jsonb check (jsonb_typeof(campos_iniciales) = 'array'),
  mostrar_seguimientos   boolean not null default true,
  texto_pie              text,
  incluir_firma          boolean not null default false,
  activa                 boolean not null default true,
  actualizado_en         timestamptz not null default now()
);

-- Expediente del operador (Ficha 360): documento al que aplica la plantilla.
alter table public.plantillas_reporte
  add column if not exists alcance text not null default 'incidencia' check (alcance in ('incidencia', 'operador'));

-- Sanción laboral: nuevo documento y nombres de quienes firman.
alter table public.plantillas_reporte
  add column if not exists firmantes jsonb not null default '{}'::jsonb;
alter table public.plantillas_reporte
  drop constraint if exists plantillas_reporte_alcance_check,
  add constraint plantillas_reporte_alcance_check check (alcance in ('incidencia', 'operador', 'sancion'));

alter table public.plantillas_reporte enable row level security;

drop policy if exists plantillas_reporte_leer on public.plantillas_reporte;
create policy plantillas_reporte_leer on public.plantillas_reporte
  for select to authenticated using (true);

revoke all on public.plantillas_reporte from anon, authenticated;
grant select on public.plantillas_reporte to authenticated;
grant all on public.plantillas_reporte to service_role;

-- Plantillas precargadas (solo si no hay ninguna de su alcance).
insert into public.plantillas_reporte
  (nombre, encabezado_titulo, subtitulo_empresa, campos_iniciales, texto_pie)
select
  'Plantilla Ejecutiva Estándar',
  'Reporte de incidencia',
  'Seguridad Patrimonial · Torre de Control',
  '["tipo","fecha_hora","prioridad","area","reporta","contesto",
    "operador","no_empleado","tracto","remolques",
    "ubicacion","coordenadas",
    "no_siniestro","ajustador","responsabilidad","genero_costo",
    "comentarios"]'::jsonb,
  'Documento de uso interno y confidencial.'
where not exists (select 1 from public.plantillas_reporte where alcance = 'incidencia');

insert into public.plantillas_reporte
  (alcance, nombre, encabezado_titulo, subtitulo_empresa, campos_iniciales, mostrar_seguimientos, texto_pie, incluir_firma)
select
  'operador',
  'Plantilla de Expediente de Operador',
  'Expediente del operador',
  'Seguridad Patrimonial · Torre de Control',
  '["generales","licencia","emergencia","sanciones","evaluacion","incidencias"]'::jsonb,
  false,
  'Documento de uso interno y confidencial.',
  true
where not exists (select 1 from public.plantillas_reporte where alcance = 'operador');

insert into public.plantillas_reporte
  (alcance, nombre, encabezado_titulo, subtitulo_empresa, mostrar_seguimientos, texto_pie, incluir_firma, firmantes)
select
  'sancion',
  'Plantilla de Sanción Laboral',
  'Solicitud de sanción laboral',
  'Servicios de Operación y Distribución, S.A. de C.V.',
  false,
  'Al vencimiento de las sanciones, los días de ausentismo serán considerados como faltas injustificadas aplicables conforme a la Ley Federal del Trabajo, Artículo 47 Fracción X.',
  true,
  '{"jefe":"Leonel Romero","seguridad":"","relaciones":"","gerencia":""}'::jsonb
where not exists (select 1 from public.plantillas_reporte where alcance = 'sancion');

commit;

-- PostgREST: recargar el esquema para que la API vea la tabla nueva.
notify pgrst, 'reload schema';
