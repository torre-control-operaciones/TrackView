-- KPI 04 - Verificacion del proyecto KPI (solo lectura)
-- No modifica nada. Revisa tablas, columnas, politicas y bucket.
reset role;

select
  (select count(*) from public."Camaras") as camaras,
  (select count(*) from public."Estadias") as estadias,
  (select count(*) from public."Unidades") as unidades,
  (select count(*) from public."Velocidades") as velocidades;

select table_name, column_name, data_type, column_default
from information_schema.columns
where table_schema = 'public'
  and table_name in ('Camaras','Estadias','Unidades','Velocidades')
order by table_name, ordinal_position;

select tablename, policyname, cmd
from pg_policies
where schemaname = 'public'
  and tablename in ('Camaras','Estadias','Unidades','Velocidades')
order by tablename, policyname;

select id, name, public from storage.buckets where id = 'fotos-unidades';
