-- PASO 30 - Diagnostico de public.camaras. No modifica datos.
reset role;

select c.column_name,
       case when c.column_name in (
         'id','id_eco','operador','porcentaje',
         'visibilidad_s40','visibilidad_s41','visibilidad_s42','visibilidad_s43',
         'visibilidad_s44','visibilidad_s45','visibilidad_s46','visibilidad_s47')
         then 'OK' else 'RENOMBRADA / EXTRA' end as estado
from information_schema.columns c
where c.table_schema = 'public' and c.table_name = 'camaras'
order by c.ordinal_position;

select to_jsonb(t) as fila_ejemplo
from public.camaras t
limit 1;

select count(*) as total_camaras from public.camaras;

select table_name
from information_schema.tables
where table_schema = 'public' and table_name in ('imp_camaras','camaras');
