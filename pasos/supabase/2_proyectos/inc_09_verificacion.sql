-- INC 09 - Verificacion del proyecto Incidencias (solo lectura)
-- No modifica nada. Todos los conteos deben ser mayores que cero al operar.
reset role;

select
  (select count(*) from public.perfiles) as perfiles,
  (select count(*) from public."Operadores") as operadores,
  (select count(*) from public."Manivelas") as manivelas,
  (select count(*) from public."Incidencias") as incidencias,
  (select count(*) from public.seguimientos) as seguimientos,
  (select count(*) from public.cat_tipos_incidencia) as tipos;

select table_name, column_name, data_type
from information_schema.columns
where table_schema = 'public'
  and table_name in ('perfiles','Operadores','Manivelas','Incidencias',
                     'seguimientos','cat_tipos_incidencia')
order by table_name, ordinal_position;

select tablename, policyname, cmd
from pg_policies
where schemaname = 'public'
  and tablename in ('Operadores','Manivelas','Incidencias','seguimientos',
                    'perfiles','cat_tipos_incidencia')
order by tablename, policyname;

select email, usuario, rol, activo
from public.perfiles
where lower(email) in ('coordinador@yaircortes.com','coordinador@josecedillo.com',
                       'jefe@gilbertomonreal.com','desarrollador@melanyortega.com')
order by email;
