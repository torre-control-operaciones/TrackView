-- PASO 14 - Asigna usuarios, roles y permisos por nombre, usuario o correo
-- No crea usuarios de Auth ni inventa UUID. Se puede repetir.
reset role;

alter table public.perfiles add column if not exists usuario text;

-- Jose Cedillo: Coordinador de Seguridad, todas las regiones.
update public.perfiles set nombre='Jose Cedillo', rol='coordinador',
  region='Todas', regiones=array['Todas'], usuario='jose.cedillo',
  activo=true, puede_editar=true, puede_respaldar=false, puede_administrar=false
 where lower(coalesce(nombre,'')) like '%cedillo%'
    or lower(coalesce(usuario,'')) like '%jose%cedillo%'
    or lower(coalesce(email,'')) like '%jose%cedillo%'
    or lower(btrim(coalesce(nombre,''))) = 'jose'
    or lower(btrim(coalesce(usuario,''))) = 'jose';

-- Yair Cortes: Coordinador de Seguridad, todas las regiones, sin respaldos.
update public.perfiles set nombre='Yair Cortes', rol='coordinador',
  region='Todas', regiones=array['Todas'], usuario='yair.cortes',
  activo=true, puede_editar=true, puede_respaldar=false, puede_administrar=false
 where lower(coalesce(nombre,'')) like '%yair%'
    or lower(coalesce(usuario,'')) like '%yair%'
    or lower(coalesce(email,'')) like '%yair%';

-- Gilberto Monreal: Jefe de Seguridad, solo lectura en todo.
update public.perfiles set nombre='Gilberto Monreal', rol='jefe',
  region='Todas', regiones=array['Todas'], usuario='gilberto.monreal',
  activo=true, puede_editar=false, puede_respaldar=false, puede_administrar=false
 where lower(coalesce(nombre,'')) like '%gilberto%'
    or lower(coalesce(usuario,'')) like '%gilberto%'
    or lower(coalesce(email,'')) like '%gilberto%';

-- Melany Ortega: Desarrollador, todo habilitado.
update public.perfiles set nombre='Melany Ortega', rol='desarrollador',
  region='Todas', regiones=array['Todas'], usuario='melany.ortega',
  activo=true, puede_editar=true, puede_respaldar=true, puede_administrar=true
 where lower(coalesce(nombre,'')) like '%melany%'
    or lower(coalesce(usuario,'')) like '%melany%'
    or lower(coalesce(email,'')) like '%melany%';

select usuario, nombre, rol, region, activo,
       puede_editar, puede_respaldar, puede_administrar
from public.perfiles order by nombre;
