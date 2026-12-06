-- INC 05 - Columnas internas de "Incidencias" (tabla ya existente)
-- La app necesita id, estatus y datos de cierre/auditoria. Se puede repetir.
reset role;

alter table public."Incidencias"
  add column if not exists id uuid default gen_random_uuid(),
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

update public."Incidencias" set id = gen_random_uuid() where id is null;
update public."Incidencias" set estatus = case lower(btrim(coalesce(estatus,'')))
  when 'cerrada' then 'cerrada'
  when 'cancelada' then 'cancelada'
  else 'abierta' end;

alter table public."Incidencias" alter column id set default gen_random_uuid();
alter table public."Incidencias" alter column id set not null;
alter table public."Incidencias" alter column estatus set default 'abierta';
alter table public."Incidencias" alter column estatus set not null;

do $$
declare c record;
begin
  for c in
    select conname from pg_constraint
    where conrelid = to_regclass('public."Incidencias"')
      and contype = 'c'
      and pg_get_constraintdef(oid) ilike '%estatus%'
  loop
    execute format('alter table public."Incidencias" drop constraint %I', c.conname);
  end loop;
  alter table public."Incidencias"
    add constraint incidencias_estatus_check
    check (estatus in ('abierta','cerrada','cancelada'));
end $$;

create unique index if not exists incidencias_id_uidx
  on public."Incidencias" (id);
create index if not exists incidencias_empleado_idx
  on public."Incidencias" ("NO. EMPLEADO");
create index if not exists incidencias_estatus_idx
  on public."Incidencias" (estatus);

select count(*) as incidencias, count(id) as con_id from public."Incidencias";
