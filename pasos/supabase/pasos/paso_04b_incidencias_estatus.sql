-- PASO 04B - Completa imp_incidencias si la tabla ya existia
-- Agrega columnas faltantes, normaliza estatus y crea indices. Se puede repetir.
reset role;

alter table public.imp_incidencias
  add column if not exists id uuid default gen_random_uuid(),
  add column if not exists "OPERADOR" text,
  add column if not exists "NO. EMPLEADO" text,
  add column if not exists "FECHA" text,
  add column if not exists "HORA" text,
  add column if not exists "INCIDENCIA" text,
  add column if not exists "UNIDAD" text,
  add column if not exists "REMOLQUE 1" text,
  add column if not exists "REMOLQUE 2" text,
  add column if not exists "UBICACION" text,
  add column if not exists "COORDENADAS" text,
  add column if not exists "TIPO DE CONTACTO" text,
  add column if not exists "REPORTANTE" text,
  add column if not exists "¿OP CONTESTO?" text,
  add column if not exists "COMENTARIOS" text,
  add column if not exists "NO. DE SINIESTRO" text,
  add column if not exists "AJUSTADOR" text,
  add column if not exists "RESPONSABILIDAD" text,
  add column if not exists "CARGO A CUENTA DE" text,
  add column if not exists estatus text default 'abierta',
  add column if not exists causa_raiz text default '',
  add column if not exists accion_correctiva text default '',
  add column if not exists validacion_supervisor text default '',
  add column if not exists id_operador text,
  add column if not exists id_externo text,
  add column if not exists creado_en timestamptz default now(),
  add column if not exists creado_por uuid default auth.uid(),
  add column if not exists actualizado_en timestamptz,
  add column if not exists actualizado_por uuid;

do $$
declare c record;
begin
  for c in
    select conname from pg_constraint
    where conrelid = 'public.imp_incidencias'::regclass and contype = 'c'
      and pg_get_constraintdef(oid) ilike '%estatus%'
  loop
    execute format('alter table public.imp_incidencias drop constraint %I', c.conname);
  end loop;
end $$;

update public.imp_incidencias set estatus = case lower(btrim(coalesce(estatus,'')))
  when 'cerrada' then 'cerrada'
  when 'cancelada' then 'cancelada'
  else 'abierta' end;

alter table public.imp_incidencias alter column estatus set default 'abierta';
alter table public.imp_incidencias alter column estatus set not null;
alter table public.imp_incidencias
  add constraint imp_incidencias_estatus_check
  check (estatus in ('abierta','cerrada','cancelada'));

create unique index if not exists imp_incidencias_id_uidx
  on public.imp_incidencias (id);
create index if not exists imp_incidencias_empleado_idx
  on public.imp_incidencias ("NO. EMPLEADO");
create index if not exists imp_incidencias_operador_idx
  on public.imp_incidencias ("OPERADOR");
create index if not exists imp_incidencias_fecha_idx
  on public.imp_incidencias ("FECHA");

select count(*) as incidencias from public.imp_incidencias;
