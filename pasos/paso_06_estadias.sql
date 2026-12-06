-- PASO 06 - Imp_estadias: la unica tabla de estadias
-- Encabezados exactos del CSV de estadias. Se puede repetir.
reset role;

create table if not exists public.imp_estadias (
  id uuid primary key default gen_random_uuid(),
  "Fecha" text,
  "Unidad" text,
  "Operador principal" text,
  "Autorizadas" text,
  "% Autorizadas" text,
  "No Autorizadas" text,
  "% No Autorizadas" text,
  "Total" text,
  creado_en timestamptz not null default now(),
  creado_por uuid default auth.uid()
);

alter table public.imp_estadias
  add column if not exists id uuid default gen_random_uuid(),
  add column if not exists "Fecha" text,
  add column if not exists "Unidad" text,
  add column if not exists "Operador principal" text,
  add column if not exists "Autorizadas" text,
  add column if not exists "% Autorizadas" text,
  add column if not exists "No Autorizadas" text,
  add column if not exists "% No Autorizadas" text,
  add column if not exists "Total" text,
  add column if not exists creado_en timestamptz default now(),
  add column if not exists creado_por uuid default auth.uid();

create unique index if not exists imp_estadias_id_uidx
  on public.imp_estadias (id);
create index if not exists imp_estadias_fecha_idx
  on public.imp_estadias ("Fecha" desc);
create index if not exists imp_estadias_unidad_idx
  on public.imp_estadias ("Unidad");

select count(*) as estadias from public.imp_estadias;
