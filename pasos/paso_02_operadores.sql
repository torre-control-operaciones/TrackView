-- PASO 02 - Operadores (unica tabla de personas)
-- El numero de empleado es el id. Se puede repetir.
reset role;

create table if not exists public.operadores (
  id text primary key,
  nombre text not null,
  unidad text,
  semaforo text not null default 'verde' check (semaforo in ('verde','amarillo','rojo')),
  puntaje integer not null default 100,
  incidencias_mes integer not null default 0,
  ultima_incidencia date,
  abiertas integer not null default 0,
  material text not null default 'Al corriente',
  telefono text,
  contacto text,
  parentesco text,
  base text,
  creado_en timestamptz not null default now(),
  creado_por uuid default auth.uid()
);

alter table public.operadores
  add column if not exists unidad text,
  add column if not exists semaforo text default 'verde',
  add column if not exists puntaje integer default 100,
  add column if not exists incidencias_mes integer default 0,
  add column if not exists ultima_incidencia date,
  add column if not exists abiertas integer default 0,
  add column if not exists material text default 'Al corriente',
  add column if not exists telefono text,
  add column if not exists contacto text,
  add column if not exists parentesco text,
  add column if not exists base text,
  add column if not exists creado_en timestamptz default now(),
  add column if not exists creado_por uuid default auth.uid();

create index if not exists operadores_nombre_idx
  on public.operadores (upper(btrim(nombre)));

select count(*) as operadores from public.operadores;
