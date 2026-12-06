-- INC 07 - RLS del proyecto Incidencias
-- Leen los activos; escriben los de puede_editar. Sin DELETE operativo.
reset role;

do $$
declare
  t text;
  p record;
begin
  foreach t in array array['Operadores','Manivelas','Incidencias','seguimientos'] loop
    if to_regclass('public.' || quote_ident(t)) is null then continue; end if;
    execute format('alter table public.%I enable row level security', t);
    for p in select policyname from pg_policies
             where schemaname = 'public' and tablename = t loop
      execute format('drop policy %I on public.%I', p.policyname, t);
    end loop;
    execute format('create policy %I on public.%I for select to authenticated using (public.es_activo())', t || ' leen', t);
    execute format('create policy %I on public.%I for insert to authenticated with check (public.puede_editar())', t || ' insertan', t);
    if t <> 'seguimientos' then
      execute format('create policy %I on public.%I for update to authenticated using (public.puede_editar()) with check (public.puede_editar())', t || ' actualizan', t);
    end if;
  end loop;
end $$;

grant usage on schema public to authenticated;
grant select, insert, update on public."Operadores", public."Manivelas",
  public."Incidencias" to authenticated;
grant select, insert on public.seguimientos to authenticated;

alter table public.perfiles enable row level security;
drop policy if exists "perfiles leen propio" on public.perfiles;
drop policy if exists "perfiles admin lee" on public.perfiles;
drop policy if exists "perfiles admin inserta" on public.perfiles;
drop policy if exists "perfiles admin actualiza" on public.perfiles;
drop policy if exists "perfiles admin borra" on public.perfiles;

create policy "perfiles leen propio" on public.perfiles
  for select to authenticated using (id = auth.uid());
create policy "perfiles admin lee" on public.perfiles
  for select to authenticated using (public.es_admin());
create policy "perfiles admin inserta" on public.perfiles
  for insert to authenticated with check (public.es_admin());
create policy "perfiles admin actualiza" on public.perfiles
  for update to authenticated using (public.es_admin()) with check (public.es_admin());
create policy "perfiles admin borra" on public.perfiles
  for delete to authenticated using (public.es_admin());

grant select, insert, update, delete on public.perfiles to authenticated;

alter table public.cat_tipos_incidencia enable row level security;
drop policy if exists "tipos leen" on public.cat_tipos_incidencia;
drop policy if exists "tipos admin escribe" on public.cat_tipos_incidencia;

create policy "tipos leen" on public.cat_tipos_incidencia
  for select to authenticated using (public.es_activo());
create policy "tipos admin escribe" on public.cat_tipos_incidencia
  for all to authenticated using (public.es_admin()) with check (public.es_admin());

grant select, insert, update, delete on public.cat_tipos_incidencia to authenticated;
