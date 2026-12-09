-- INC 01 - Perfiles y funciones de permisos (proyecto Incidencias)
-- Una sola tabla de usuarios: public.perfiles. Se puede repetir.
reset role;

create table if not exists public.perfiles (
  id uuid primary key references auth.users(id) on delete cascade,
  nombre text not null,
  usuario text,
  email text,
  rol text not null default 'jefe',
  region text not null default 'Todas',
  regiones text[] not null default array['Todas'],
  secciones text[],
  activo boolean not null default true,
  puede_editar boolean not null default false,
  puede_respaldar boolean not null default false,
  puede_administrar boolean not null default false,
  creado_en timestamptz not null default now()
);

alter table public.perfiles
  add column if not exists usuario text,
  add column if not exists email text,
  add column if not exists region text default 'Todas',
  add column if not exists regiones text[] not null default array['Todas'],
  add column if not exists secciones text[],
  add column if not exists activo boolean not null default true,
  add column if not exists puede_editar boolean not null default false,
  add column if not exists puede_respaldar boolean not null default false,
  add column if not exists puede_administrar boolean not null default false;

update public.perfiles set rol = 'jefe'
 where rol is null
    or rol not in ('coordinador','gerencia','jefe','desarrollador','supervisor');

do $$
declare c record;
begin
  for c in
    select conname from pg_constraint
    where conrelid = 'public.perfiles'::regclass and contype = 'c'
  loop
    execute format('alter table public.perfiles drop constraint %I', c.conname);
  end loop;
  alter table public.perfiles
    add constraint perfiles_rol_check
    check (rol in ('coordinador','gerencia','jefe','desarrollador','supervisor'));
end $$;

create or replace function public.es_activo()
returns boolean language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.perfiles p where p.id = auth.uid() and p.activo = true);
$$;

create or replace function public.es_admin()
returns boolean language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.perfiles p
                 where p.id = auth.uid() and p.activo = true and p.puede_administrar = true);
$$;

create or replace function public.puede_editar()
returns boolean language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.perfiles p
                 where p.id = auth.uid() and p.activo = true and p.puede_editar = true);
$$;

grant execute on function public.es_activo() to authenticated;
grant execute on function public.es_admin() to authenticated;
grant execute on function public.puede_editar() to authenticated;

select count(*) as perfiles from public.perfiles;
