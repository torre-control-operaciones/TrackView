-- PASO 12 - Permisos de perfiles y del catalogo de tipos
-- Reemplaza cualquier politica anterior. Se puede repetir.
reset role;

do $$
declare
  t text;
  p record;
begin
  foreach t in array array['perfiles','cat_tipos_incidencia'] loop
    execute format('alter table public.%I enable row level security', t);
    for p in select policyname from pg_policies
             where schemaname = 'public' and tablename = t loop
      execute format('drop policy %I on public.%I', p.policyname, t);
    end loop;
  end loop;
end $$;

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

create policy "tipos leen" on public.cat_tipos_incidencia
  for select to authenticated using (public.es_activo());
create policy "tipos admin escribe" on public.cat_tipos_incidencia
  for all to authenticated using (public.es_admin()) with check (public.es_admin());

grant select, insert, update, delete on public.cat_tipos_incidencia to authenticated;

select nombre, rol, activo, puede_editar, puede_respaldar, puede_administrar
from public.perfiles order by nombre;
