-- =====================================================================
-- Plantillas de reporte PDF por incidencia
-- Proyecto OPERACIÓN (supabaseOperacion). Idempotente.
-- Supabase -> SQL Editor -> pegar todo -> Run.
--
-- tipo_incidencia_codigo : cat_tipos_incidencia.codigo; null = plantilla
--                          general (todos los tipos sin plantilla propia).
-- campos_iniciales       : lista de campos a mostrar en "Información inicial"
--                          (claves de lib/reportes/plantillas.ts).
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

alter table public.plantillas_reporte enable row level security;

drop policy if exists plantillas_reporte_leer on public.plantillas_reporte;
create policy plantillas_reporte_leer on public.plantillas_reporte
  for select to authenticated using (true);

revoke all on public.plantillas_reporte from anon, authenticated;
grant select on public.plantillas_reporte to authenticated;
grant all on public.plantillas_reporte to service_role;

-- Plantilla precargada (solo si la tabla está vacía).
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
where not exists (select 1 from public.plantillas_reporte);

commit;

-- PostgREST: recargar el esquema para que la API vea la tabla nueva.
notify pgrst, 'reload schema';
