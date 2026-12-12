-- =====================================================================
-- Módulo "Administrar" y reglas de tiempo de seguimiento
-- Proyecto OPERACIÓN (supabaseOperacion). Idempotente: se puede ejecutar
-- más de una vez. Supabase -> SQL Editor -> pegar todo -> Run.
--
-- 1. cat_tipos_incidencia.tiempo_seguimiento_minutos (default 60): regla de
--    tiempo por tipo. Al registrar una incidencia o un seguimiento la app
--    calcula proximo_seguimiento / fecha_limite = ahora + esta regla.
-- 2. "PERFILES".secciones (text[]): módulos visibles por usuario.
--    null = sin configurar (módulos operativos) · {} = ningún módulo.
-- 3. cat_opciones: tipo_codigo, activo y orden para el catálogo
--    'estados_incidencia' (estados por tipo de incidencia).
-- 4. INCIDENCIAS.estado_operativo: estado elegido en el panel SEGUIMIENTO.
-- =====================================================================
begin;

-- 1. Regla de tiempo por tipo de incidencia ---------------------------
alter table public.cat_tipos_incidencia
  add column if not exists tiempo_seguimiento_minutos integer not null default 60;

alter table public.cat_tipos_incidencia
  drop constraint if exists cat_tipos_incidencia_tiempo_check;
alter table public.cat_tipos_incidencia
  add constraint cat_tipos_incidencia_tiempo_check
  check (tiempo_seguimiento_minutos between 1 and 43200);

-- Reglas iniciales sugeridas (solo donde sigue el valor por defecto).
update public.cat_tipos_incidencia
   set tiempo_seguimiento_minutos = 15
 where tiempo_seguimiento_minutos = 60
   and (codigo ilike 'robo%' or codigo ilike '%panico%' or descripcion ilike 'robo%' or descripcion ilike '%pánico%');
update public.cat_tipos_incidencia
   set tiempo_seguimiento_minutos = 30
 where tiempo_seguimiento_minutos = 60
   and (codigo ilike 'percance%' or descripcion ilike 'percance%');

-- 2. Módulos visibles por usuario --------------------------------------
alter table public."PERFILES"
  add column if not exists secciones text[];

-- 3. Estados por tipo de incidencia -------------------------------------
alter table public.cat_opciones add column if not exists tipo_codigo text;
alter table public.cat_opciones add column if not exists activo boolean not null default true;
alter table public.cat_opciones add column if not exists orden integer not null default 0;

create index if not exists cat_opciones_catalogo_idx on public.cat_opciones (catalogo, tipo_codigo);

-- Estados generales (aplican a todos los tipos) si el catálogo está vacío.
insert into public.cat_opciones (catalogo, valor, tipo_codigo, activo, orden)
select 'estados_incidencia', v.valor, null, true, v.orden
  from (values
    ('Por atender', 1), ('En seguimiento', 2), ('En espera de ajustador', 3),
    ('En taller', 4), ('Atendida', 5), ('Cerrada', 6)
  ) as v(valor, orden)
 where not exists (select 1 from public.cat_opciones where catalogo = 'estados_incidencia');

-- 4. Estado operativo de la incidencia ----------------------------------
alter table public."INCIDENCIAS" add column if not exists estado_operativo text;

commit;

-- Las escrituras del módulo Administrar (usuarios, permisos y catálogos) se
-- hacen desde el servidor con service_role, después de validar que el perfil
-- conectado tiene acceso a "Administrar"; no se abren políticas RLS nuevas.
