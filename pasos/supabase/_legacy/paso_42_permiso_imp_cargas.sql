-- PASO 42 - Permite que los 4 usuarios activos suban CSV a las tablas imp_*
-- Ejecutar si los botones "Subir CSV" de los dashboards dan error de permisos.
-- Se puede repetir. No borra datos.
reset role;

do $$
declare
  t text;
begin
  foreach t in array array['imp_camaras', 'imp_incidencias', 'imp_estadias'] loop
    if to_regclass('public.' || t) is null then continue; end if;

    if not exists (select 1 from pg_policies where schemaname = 'public'
                   and tablename = t and policyname = t || ' leen') then
      execute format('create policy %I on public.%I for select to authenticated using (public.es_activo())',
                     t || ' leen', t);
    end if;

    if not exists (select 1 from pg_policies where schemaname = 'public'
                   and tablename = t and policyname = t || ' insertan') then
      execute format('create policy %I on public.%I for insert to authenticated with check (public.es_activo())',
                     t || ' insertan', t);
    end if;
  end loop;
end $$;

grant usage on schema public to authenticated;
grant select, insert on public.imp_camaras, public.imp_incidencias to authenticated;
grant select, insert on public.imp_estadias to authenticated;

select tablename, policyname, cmd
from pg_policies
where schemaname = 'public'
  and tablename in ('imp_camaras', 'imp_incidencias', 'imp_estadias')
order by tablename, policyname;
