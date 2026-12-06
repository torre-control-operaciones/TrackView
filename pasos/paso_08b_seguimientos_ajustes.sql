-- PASO 08B - Completa seguimientos si la tabla ya existia
-- Quita llaves foraneas viejas, acepta id de texto y normaliza validacion.
-- Se puede repetir.
reset role;

alter table public.seguimientos
  add column if not exists id_incidencia text,
  add column if not exists fecha_hora timestamptz default now(),
  add column if not exists coordinador text,
  add column if not exists canal text,
  add column if not exists contesto boolean default false,
  add column if not exists version_operador text default '',
  add column if not exists paso_protocolo text,
  add column if not exists cumple boolean default false,
  add column if not exists validacion text default 'no_verificable',
  add column if not exists siguiente_paso text,
  add column if not exists responsable text,
  add column if not exists fecha_limite timestamptz,
  add column if not exists tipo text default 'seguimiento',
  add column if not exists causa_raiz text default '',
  add column if not exists accion_correctiva text default '',
  add column if not exists validacion_supervisor text default '',
  add column if not exists creado_en timestamptz default now(),
  add column if not exists creado_por uuid default auth.uid();

do $$
declare c record;
begin
  for c in
    select conname from pg_constraint
    where conrelid = 'public.seguimientos'::regclass and contype = 'f'
  loop
    execute format('alter table public.seguimientos drop constraint %I', c.conname);
  end loop;

  if exists (select 1 from information_schema.columns
             where table_schema = 'public' and table_name = 'seguimientos'
               and column_name = 'id_incidencia' and data_type = 'uuid') then
    alter table public.seguimientos
      alter column id_incidencia type text using id_incidencia::text;
  end if;
end $$;

do $$
declare c record;
begin
  for c in
    select conname from pg_constraint
    where conrelid = 'public.seguimientos'::regclass and contype = 'c'
      and pg_get_constraintdef(oid) ilike '%validacion%'
  loop
    execute format('alter table public.seguimientos drop constraint %I', c.conname);
  end loop;
end $$;

update public.seguimientos set tipo = case when lower(btrim(coalesce(tipo,''))) = 'cierre'
  then 'cierre' else 'seguimiento' end;
update public.seguimientos set validacion = 'no_verificable'
 where validacion is null or validacion not in ('coincide','no_coincide','no_verificable');

alter table public.seguimientos
  add constraint seguimientos_validacion_check
  check (validacion in ('coincide','no_coincide','no_verificable'));

create index if not exists seguimientos_incidencia_idx
  on public.seguimientos (id_incidencia);
create index if not exists seguimientos_fecha_idx
  on public.seguimientos (fecha_hora desc);

select count(*) as seguimientos from public.seguimientos;
