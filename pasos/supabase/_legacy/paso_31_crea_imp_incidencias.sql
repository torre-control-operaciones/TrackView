-- PASO 31 - Tabla de importacion con los 18 titulos exactos de Incidencias
-- Importa aqui el CSV/Excel sin renombrar encabezados. No toca public.incidencias.
-- GENERA COSTO se llena con CARGO A CUENTA DE (ver paso 34).
-- DESEMPEÑO DISCIPLINARIO solo existe aqui para que el archivo KCC entre tal cual
-- y NO se guarda en incidencias.
reset role;

create table if not exists public.imp_incidencias (
  "OPERADOR" text,
  "NO. EMPLEADO" text,
  "FECHA" text,
  "HORA" text,
  "INCIDENCIA" text,
  "UNIDAD" text,
  "REMOLQUE 1" text,
  "REMOLQUE 2" text,
  "UBICACION" text,
  "COORDENADAS" text,
  "TIPO DE CONTACTO" text,
  "¿CONTESTO?" text,
  "QUIEN DETECTA" text,
  "COMENTARIOS" text,
  "NO. DE SINIESTRO" text,
  "AJUSTADOR" text,
  "RESPONSABILIDAD" text,
  "GENERA COSTO" text,
  "DESEMPEÑO DISCIPLINARIO" text,
  "CARGO A CUENTA DE" text
);

alter table public.imp_incidencias enable row level security;

-- Helper de lectura por encabezado (exacto o parcial, sin distinguir mayusculas).
-- Tambien existe en paso_18; se redefine igual para no depender de los pasos de camaras.
create or replace function public.imp_valor(p jsonb, p_clave text) returns text
language sql stable set search_path = public as $$
 select coalesce((select v from jsonb_each_text(p) k(key,v)
   where lower(btrim(k.key))=lower(btrim(p_clave)) and nullif(btrim(v),'') is not null limit 1),
  (select v from jsonb_each_text(p) k(key,v)
   where p_clave<>'%' and lower(btrim(k.key)) like '%'||lower(btrim(p_clave))||'%'
     and nullif(btrim(v),'') is not null
   order by lower(btrim(k.key)) like 'visibilidad%' desc limit 1),'');
$$;

select column_name
from information_schema.columns
where table_schema = 'public' and table_name = 'imp_incidencias'
order by ordinal_position;
