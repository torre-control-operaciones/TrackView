-- =====================================================================
-- Áreas visibles en Incidencias por usuario
-- Proyecto OPERACIÓN (supabaseOperacion). Idempotente: se puede ejecutar
-- más de una vez. Supabase -> SQL Editor -> pegar todo -> Run.
--
-- "PERFILES".areas_incidencias (text[]): áreas (area_escalamiento) cuyas
-- incidencias puede ver el usuario en el módulo Incidencias.
--   {Todas}           = todas las áreas (valor por defecto).
--   {SIS,SODISA}      = solo esas áreas.
--   {"Sin asignar"}   = incidencias sin área de escalamiento.
-- El rol Desarrollador / Administrador ve siempre todas las áreas.
-- Se edita en Administrar -> Acceso a paneles.
-- =====================================================================
begin;

alter table public."PERFILES"
  add column if not exists areas_incidencias text[] default array['Todas'];

update public."PERFILES"
   set areas_incidencias = array['Todas']
 where areas_incidencias is null or cardinality(areas_incidencias) = 0;

commit;

-- Recarga el esquema de PostgREST para que la API vea la columna nueva.
notify pgrst, 'reload schema';
