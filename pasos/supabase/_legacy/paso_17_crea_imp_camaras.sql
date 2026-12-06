-- PASO 17 de 22 - Tabla temporal con los encabezados del CSV de camaras
-- Pegar en New query y dar Run. No borra nada.
reset role;

create table if not exists public.imp_camaras (
  " Unidad" text,
  "Conductor principal" text,
  "Visibilidad S40 (27 sep – 3 oct)" text,
  "Visibilidad S41 (4 oct – 10 oct)" text,
  "Visibilidad S42 (11 oct – 17 oct)" text,
  "Visibilidad S43 (18 oct – 24 oct)" text,
  "Visibilidad S44 (25 oct – 31 oct)" text,
  "Visibilidad S45 (1 nov – 7 nov)" text,
  "Visibilidad S46 (8 nov – 14 nov)" text,
  "Visibilidad S47 (15 nov – 21 nov)" text,
  visibilidad_s47 text,
  "% Visibilidad" text
);

alter table public.imp_camaras enable row level security;
