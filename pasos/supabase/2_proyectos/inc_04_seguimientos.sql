-- INC 04 - Seguimientos: linea de tiempo y cierre de incidencias
-- id_incidencia es texto para aceptar cualquier id real, con o sin UUID.
-- No hay llaves foraneas hacia tablas viejas. Se puede repetir.
reset role;

create table if not exists public.seguimientos (
  id uuid primary key default gen_random_uuid(),
  id_incidencia text not null,
  fecha_hora timestamptz not null default now(),
  coordinador text,
  canal text,
  contesto boolean not null default false,
  version_operador text not null default '',
  paso_protocolo text,
  cumple boolean not null default false,
  validacion text not null default 'no_verificable'
    check (validacion in ('coincide','no_coincide','no_verificable')),
  siguiente_paso text,
  responsable text,
  fecha_limite timestamptz,
  tipo text not null default 'seguimiento',
  causa_raiz text not null default '',
  accion_correctiva text not null default '',
  validacion_supervisor text not null default '',
  creado_en timestamptz not null default now(),
  creado_por uuid default auth.uid()
);

alter table public.seguimientos
  add column if not exists id_incidencia text,
  add column if not exists fecha_hora timestamptz default now(),
  add column if not exists tipo text default 'seguimiento',
  add column if not exists causa_raiz text default '',
  add column if not exists accion_correctiva text default '',
  add column if not exists validacion_supervisor text default '',
  add column if not exists creado_en timestamptz default now(),
  add column if not exists creado_por uuid default auth.uid();

create index if not exists seguimientos_incidencia_idx
  on public.seguimientos (id_incidencia);
create index if not exists seguimientos_fecha_idx
  on public.seguimientos (fecha_hora desc);

select count(*) as seguimientos from public.seguimientos;
