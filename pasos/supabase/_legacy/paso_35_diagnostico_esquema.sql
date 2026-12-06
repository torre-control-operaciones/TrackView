-- PASO 35 (DIAGNOSTICO) - Muestra el esquema real de las tablas implicadas
-- No modifica nada. Ejecutar y pegar el resultado completo.
reset role;

select 'incidencias' as tabla,
       string_agg(column_name || ' ' || data_type, ', ' order by ordinal_position) as columnas
from information_schema.columns
where table_schema = 'public' and table_name = 'incidencias'
union all
select 'unidades',
       string_agg(column_name || ' ' || data_type, ', ' order by ordinal_position)
from information_schema.columns
where table_schema = 'public' and table_name = 'unidades'
union all
select 'camaras',
       string_agg(column_name || ' ' || data_type, ', ' order by ordinal_position)
from information_schema.columns
where table_schema = 'public' and table_name = 'camaras'
union all
select 'imp_incidencias',
       string_agg(column_name || ' ' || data_type, ', ' order by ordinal_position)
from information_schema.columns
where table_schema = 'public' and table_name = 'imp_incidencias'
order by tabla;

select tablename, indexname, indexdef
from pg_indexes
where schemaname = 'public' and tablename in ('incidencias', 'unidades', 'camaras')
order by tablename, indexname;
