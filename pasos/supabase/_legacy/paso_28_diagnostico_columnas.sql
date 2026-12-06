-- PASO 28 - Diagnostico de columnas de public.unidades
-- Pegar completo en un New query y dar Run. No modifica datos.
reset role;

select c.column_name,
       case when c.column_name in (
         'id_eco','proveedor','marca','modelo','n_serie','n_motor','placas',
         'poliza','vigencia','ae','servidor_gps','estatus','foto')
         then 'OK' else 'RENOMBRADA / EXTRA' end as estado
from information_schema.columns c
where c.table_schema = 'public' and c.table_name = 'unidades'
order by c.ordinal_position;

select to_jsonb(t) as fila_ejemplo
from public.unidades t
limit 1;

select count(*) as total_filas from public.unidades;

select table_name
from information_schema.tables
where table_schema = 'public' and table_name in ('imp_unidades','unidades');
