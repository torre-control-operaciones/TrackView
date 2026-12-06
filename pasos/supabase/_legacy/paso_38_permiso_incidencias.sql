-- PASO 38 - Permite que los 4 usuarios activos capturen incidencias
-- Ejecutar si "Nueva incidencia" muestra "Supabase rechazo el guardado por permisos".
-- Tambien habilita los seguimientos y el cierre de incidencias.
-- Se puede repetir. No borra datos.
reset role;

do $$
begin
  if not exists (
    select 1 from information_schema.columns
    where table_schema = 'public' and table_name = 'incidencias'
      and column_name = 'creado_por'
  ) then
    alter table public.incidencias add column creado_por uuid default auth.uid();
  else
    alter table public.incidencias alter column creado_por set default auth.uid();
  end if;

  if not exists (
    select 1 from information_schema.columns
    where table_schema = 'public' and table_name = 'seguimientos'
      and column_name = 'creado_por'
  ) then
    alter table public.seguimientos add column creado_por uuid default auth.uid();
  else
    alter table public.seguimientos alter column creado_por set default auth.uid();
  end if;
end $$;

-- Recrea las politicas de alta/edicion para cualquier usuario activo.
do $$
declare p record;
begin
  for p in
    select tablename, policyname
    from pg_policies
    where schemaname = 'public'
      and tablename in ('incidencias', 'seguimientos')
      and cmd in ('INSERT', 'UPDATE')
  loop
    execute format('drop policy %I on public.%I', p.policyname, p.tablename);
  end loop;
end $$;

create policy "incidencias inserta activo" on public.incidencias
  for insert to authenticated
  with check (public.es_activo());

create policy "incidencias actualiza activo" on public.incidencias
  for update to authenticated
  using (public.es_activo())
  with check (public.es_activo());

create policy "seguimientos inserta activo" on public.seguimientos
  for insert to authenticated
  with check (public.es_activo());

create policy "seguimientos actualiza activo" on public.seguimientos
  for update to authenticated
  using (public.es_activo())
  with check (public.es_activo());

grant usage on schema public to authenticated;
grant insert, update on public.incidencias to authenticated;
grant insert, update on public.seguimientos to authenticated;

select tablename, policyname, cmd, qual, with_check
from pg_policies
where schemaname = 'public'
  and tablename in ('incidencias', 'seguimientos')
order by tablename, policyname;
