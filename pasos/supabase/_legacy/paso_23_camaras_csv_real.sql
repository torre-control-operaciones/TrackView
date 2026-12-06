-- PASO 23 - Encabezados EXACTOS del archivo Camaras.csv
-- Ejecutar una vez. Agrega columnas, no borra nada. Se puede repetir.
reset role;

create table if not exists public.imp_camaras (" Unidad" text);
alter table public.imp_camaras
  add column if not exists "Unidad" text,
  add column if not exists "Conductor principal" text,
  add column if not exists "Visibilidad S40 (27 sep – 3 oct)" text,
  add column if not exists "Visibilidad S41 (4 oct – 10 oct)" text,
  add column if not exists "Visibilidad S42 (11 oct – 17 oct)" text,
  add column if not exists "Visibilidad S43 (18 oct – 24 oct)" text,
  add column if not exists "Visibilidad S44  (25 oct – 31 oct)" text,
  add column if not exists "Visibilidad S45  (1 nov – 7 nov)" text,
  add column if not exists "Visibilidad S46 (8 nov – 14 nov)" text,
  add column if not exists "% Visibilidad" text;

select column_name from information_schema.columns
where table_schema = 'public' and table_name = 'imp_camaras'
order by ordinal_position;
