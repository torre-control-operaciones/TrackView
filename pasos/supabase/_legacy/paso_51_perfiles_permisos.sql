-- PASO 51 - Roles y permisos por usuario en perfiles
-- Agrega correo, permisos y regiones; asigna los 4 usuarios por nombre.
-- No borra perfiles. Se puede repetir.
reset role;

alter table public.perfiles
  add column if not exists email text,
  add column if not exists region text default 'Todas',
  add column if not exists activo boolean not null default true,
  add column if not exists puede_editar boolean not null default false,
  add column if not exists puede_respaldar boolean not null default false,
  add column if not exists puede_administrar boolean not null default false,
  add column if not exists regiones text[] not null default array['Todas'];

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
end $$;

alter table public.perfiles
  add constraint perfiles_rol_check
  check (rol in ('coordinador','gerencia','jefe','desarrollador','supervisor'));

update public.perfiles set rol='coordinador', puede_editar=true,
  puede_respaldar=false, puede_administrar=false
 where lower(btrim(nombre)) like '%jose cedillo%'
    or lower(btrim(nombre)) like '%yair cortes%';

update public.perfiles set rol='jefe', puede_editar=false,
  puede_respaldar=false, puede_administrar=false
 where lower(btrim(nombre)) like '%gilberto monreal%';

update public.perfiles set rol='desarrollador', puede_editar=true,
  puede_respaldar=true, puede_administrar=true
 where lower(btrim(nombre)) like '%melany ortega%';

create or replace function public.es_admin()
returns boolean language sql stable security definer set search_path = public as $$
  select exists (
    select 1 from public.perfiles p
    where p.id = auth.uid() and p.activo = true and p.puede_administrar = true
  );
$$;
grant execute on function public.es_admin() to authenticated;

alter table public.perfiles enable row level security;
drop policy if exists "perfiles leen propio" on public.perfiles;
create policy "perfiles leen propio" on public.perfiles
  for select to authenticated using (id = auth.uid());
drop policy if exists "perfiles admin lee" on public.perfiles;
create policy "perfiles admin lee" on public.perfiles
  for select to authenticated using (public.es_admin());
drop policy if exists "perfiles admin inserta" on public.perfiles;
create policy "perfiles admin inserta" on public.perfiles
  for insert to authenticated with check (public.es_admin());
drop policy if exists "perfiles admin actualiza" on public.perfiles;
create policy "perfiles admin actualiza" on public.perfiles
  for update to authenticated
  using (public.es_admin()) with check (public.es_admin());
drop policy if exists "perfiles admin borra" on public.perfiles;
create policy "perfiles admin borra" on public.perfiles
  for delete to authenticated using (public.es_admin());

grant usage on schema public to authenticated;
grant select, insert, update, delete on public.perfiles to authenticated;

select nombre, rol, puede_editar, puede_respaldar, puede_administrar
from public.perfiles order by nombre;
