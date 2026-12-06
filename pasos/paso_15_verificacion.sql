-- PASO 15 - Verificacion final (solo lectura)
-- Muestra las tablas, sus filas y sus politicas. No modifica nada.
reset role;

select 'tablas' as grupo, tablename as nombre
from pg_tables where schemaname='public'
union all
select 'vistas', viewname from pg_views where schemaname='public'
order by 1, 2;

select
  (select count(*) from public.perfiles) as perfiles,
  (select count(*) from public.operadores) as operadores,
  (select count(*) from public.imp_incidencias) as incidencias,
  (select count(*) from public.imp_unidades) as unidades,
  (select count(*) from public.imp_estadias) as estadias,
  (select count(*) from public.prestamos_material) as prestamos,
  (select count(*) from public.seguimientos) as seguimientos,
  (select count(*) from public.v_scorecard_90) as scorecard;

select table_name, column_name, data_type
from information_schema.columns
where table_schema='public'
  and table_name in ('imp_incidencias','imp_unidades','imp_estadias',
                     'operadores','prestamos_material','seguimientos','perfiles')
order by table_name, ordinal_position;

select tablename, policyname, cmd
from pg_policies
where schemaname='public'
order by tablename, policyname;
