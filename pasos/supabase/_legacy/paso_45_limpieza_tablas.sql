-- PASO 45 - Elimina las tablas que NO estan en la lista a conservar
-- ADVERTENCIA: este paso SI borra tablas y sus datos. No se puede deshacer.
-- Ejecuta antes el paso 44 y revisa la lista de tablas sobrantes.
-- Conserva las tablas de la app y las de importacion.
reset role;

do $$
declare
  t text;
  conservar text[] := array[
    'perfiles', 'operadores', 'imp_incidencias', 'imp_unidades', 'imp_estadias',
    'prestamos_material', 'seguimientos', 'cat_tipos_incidencia'
  ];
begin
  for t in
    select tablename from pg_tables
    where schemaname = 'public' and not (tablename = any (conservar))
  loop
    execute format('drop table if exists public.%I cascade', t);
    raise notice 'Tabla eliminada: %', t;
  end loop;
end $$;

notify pgrst, 'reload schema';

select tablename
from pg_tables
where schemaname = 'public'
order by tablename;
