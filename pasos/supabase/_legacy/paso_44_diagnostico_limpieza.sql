-- PASO 44 (diagnostico) - Muestra las tablas que NO estan en la lista a conservar
-- NO borra nada. Revisa el resultado antes de ejecutar el paso 45.
reset role;

select tablename as tabla_sobrante
from pg_tables
where schemaname = 'public'
  and not (tablename = any (array[
    'perfiles', 'operadores', 'imp_incidencias', 'imp_unidades', 'imp_estadias',
    'prestamos_material', 'seguimientos', 'cat_tipos_incidencia'
  ]))
order by tablename;
