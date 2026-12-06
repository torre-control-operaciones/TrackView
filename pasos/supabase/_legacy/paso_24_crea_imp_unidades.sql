-- PASO 24 - Tabla temporal con los encabezados EXACTOS de Unidades.csv
-- Ejecutar una vez. No borra nada. Se puede repetir.
reset role;

create table if not exists public.imp_unidades (
  "ID ECO" text,
  "PROVEEDOR" text,
  "MARCA" text,
  "MODELO" text,
  "N° DE SERIE" text,
  "N° MOTOR" text,
  "PLACAS" text,
  "POLIZA" text,
  "VIGENCIA A.E" text,
  "SERVIDOR DE GPS" text,
  "ESTATUS" text
);

alter table public.imp_unidades enable row level security;

select column_name from information_schema.columns
where table_schema = 'public' and table_name = 'imp_unidades'
order by ordinal_position;
