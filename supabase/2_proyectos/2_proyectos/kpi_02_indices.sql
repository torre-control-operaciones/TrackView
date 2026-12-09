-- KPI 02 - Indices de busqueda de las tablas KPI
-- Hacen mas rapidas las cargas y los filtros de los dashboards. Se puede repetir.
reset role;

create index if not exists unidades_eco_idx
  on public."Unidades" ("ECO");
create index if not exists camaras_unidad_idx
  on public."Camaras" ("Unidad");
create index if not exists estadias_unidad_idx
  on public."Estadias" ("Unidad");
create index if not exists estadias_operador_idx
  on public."Estadias" ("Operador");
create index if not exists velocidades_fecha_idx
  on public."Velocidades" ("Fecha");
create index if not exists velocidades_operador_idx
  on public."Velocidades" ("Operador");
create index if not exists velocidades_unidad_idx
  on public."Velocidades" ("Unidad");

-- Si alguna tabla usa id UUID sin valor por omision, la app no podria insertar filas nuevas.
do $$
declare c record;
begin
  for c in
    select table_name from information_schema.columns
    where table_schema = 'public'
      and column_name = 'id'
      and data_type = 'uuid'
      and column_default is null
      and table_name in ('Unidades','Camaras','Estadias','Velocidades')
  loop
    execute format('alter table public.%I alter column id set default gen_random_uuid()', c.table_name);
  end loop;
end $$;

select tablename, indexname
from pg_indexes
where schemaname = 'public'
  and tablename in ('Unidades','Camaras','Estadias','Velocidades')
order by tablename, indexname;
