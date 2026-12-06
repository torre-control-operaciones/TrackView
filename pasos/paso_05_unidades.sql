-- PASO 05 - Imp_unidades: la unica tabla de unidades
-- Encabezados exactos del CSV de unidades. Se puede repetir.
reset role;

create table if not exists public.imp_unidades (
  "ID ECO" text primary key,
  "PROVEEDOR" text,
  "MARCA" text,
  "MODELO" text,
  "N° DE SERIE" text,
  "N° MOTOR" text,
  "PLACAS" text,
  "POLIZA" text,
  "VIGENCIA A.E" text,
  "SERVIDOR DE GPS" text,
  "ESTATUS" text,
  foto text,
  creado_en timestamptz not null default now(),
  creado_por uuid default auth.uid()
);

alter table public.imp_unidades
  add column if not exists "PROVEEDOR" text,
  add column if not exists "MARCA" text,
  add column if not exists "MODELO" text,
  add column if not exists "N° DE SERIE" text,
  add column if not exists "N° MOTOR" text,
  add column if not exists "PLACAS" text,
  add column if not exists "POLIZA" text,
  add column if not exists "VIGENCIA A.E" text,
  add column if not exists "SERVIDOR DE GPS" text,
  add column if not exists "ESTATUS" text,
  add column if not exists foto text,
  add column if not exists creado_en timestamptz default now(),
  add column if not exists creado_por uuid default auth.uid();

-- Normaliza el ID ECO y deja una sola fila por unidad.
-- Las importaciones anteriores podían insertar la misma unidad varias veces.
update public.imp_unidades
   set "ID ECO" = btrim("ID ECO")
 where "ID ECO" is not null
   and "ID ECO" <> btrim("ID ECO");

delete from public.imp_unidades a
using public.imp_unidades b
where a.ctid < b.ctid
  and coalesce(a."ID ECO", '') = coalesce(b."ID ECO", '');

create unique index if not exists imp_unidades_eco_uidx
  on public.imp_unidades ("ID ECO");
create index if not exists imp_unidades_estatus_idx
  on public.imp_unidades ("ESTATUS");

select count(*) as unidades from public.imp_unidades;
