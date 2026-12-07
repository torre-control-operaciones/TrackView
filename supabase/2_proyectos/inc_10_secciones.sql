-- INC 10 - Apartados visibles por usuario (proyecto Incidencias)
-- Agrega la columna public.perfiles.secciones. Se puede repetir.
reset role;

alter table public.perfiles
  add column if not exists secciones text[];

-- Los perfiles que ya existen conservan acceso a todo hasta que el
-- administrador elija sus apartados en Usuarios y permisos.
update public.perfiles
   set secciones = array['bitacoras','unidades','dashboard','respaldo','admin']
 where secciones is null;

grant select, insert, update, delete on public.perfiles to authenticated;

select nombre, rol, activo, secciones
from public.perfiles
order by nombre;
