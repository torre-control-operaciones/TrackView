-- PASO 43 - Agrega una columna UUID a las tablas que no la tienen
-- Si la tabla no tiene "id", crea "id uuid".
-- Si ya tiene "id" de otro tipo (texto, bigint), crea "id_uuid uuid"
-- para no romper las llaves foraneas existentes.
-- Se puede repetir. No borra datos.
reset role;

do $$
declare
  t text;
  tipo text;
  tablas text[] := array[
    'perfiles', 'operadores', 'unidades', 'camaras', 'eventos_velocidad',
    'incidencias', 'seguimientos', 'alertas_proveedor', 'material',
    'prestamos_material', 'cat_tipos_incidencia', 'cat_corredores',
    'cat_parametros', 'evaluacion_proveedor', 'auditoria', 'gato_tipo_incidencia',
    'imp_camaras', 'imp_incidencias', 'imp_seguimientos', 'imp_unidades', 'imp_estadias'
  ];
begin
  foreach t in array tablas loop
    if not exists (select 1 from pg_tables where schemaname = 'public' and tablename = t) then
      continue;
    end if;

    select data_type into tipo
    from information_schema.columns
    where table_schema = 'public' and table_name = t and column_name = 'id';

    if tipo is null then
      execute format('alter table public.%I add column if not exists id uuid default gen_random_uuid()', t);
    elsif tipo <> 'uuid' then
      execute format('alter table public.%I add column if not exists id_uuid uuid default gen_random_uuid()', t);
    end if;
  end loop;
end $$;

select table_name, column_name, data_type
from information_schema.columns
where table_schema = 'public'
  and column_name in ('id', 'id_uuid')
  and table_name in ('operadores','unidades','material','cat_tipos_incidencia','cat_corredores','cat_parametros','auditoria','imp_camaras','imp_incidencias','imp_unidades','imp_estadias')
order by table_name, column_name;
