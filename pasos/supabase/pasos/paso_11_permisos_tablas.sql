-- PASO 11 - Permisos de las tablas operativas
-- Leen los activos; escriben solo los perfiles con puede_editar.
-- No hay DELETE. Se puede repetir.
reset role;

do $$
declare
  t text;
  p record;
begin
  foreach t in array array['operadores','imp_incidencias','imp_unidades',
                           'imp_estadias','prestamos_material','seguimientos'] loop
    if to_regclass('public.' || t) is null then continue; end if;

    execute format('alter table public.%I enable row level security', t);

    for p in select policyname from pg_policies
             where schemaname = 'public' and tablename = t loop
      execute format('drop policy %I on public.%I', p.policyname, t);
    end loop;

    execute format('create policy %I on public.%I for select to authenticated using (public.es_activo())', t || ' leen', t);
    execute format('create policy %I on public.%I for insert to authenticated with check (public.puede_editar())', t || ' insertan', t);

    if t not in ('seguimientos','imp_estadias') then
      execute format('create policy %I on public.%I for update to authenticated using (public.puede_editar()) with check (public.puede_editar())', t || ' actualizan', t);
    end if;
  end loop;
end $$;

grant usage on schema public to authenticated;
grant select, insert, update on public.operadores,
  public.imp_incidencias, public.imp_unidades, public.prestamos_material to authenticated;
grant select, insert on public.imp_estadias, public.seguimientos to authenticated;

select tablename, policyname, cmd
from pg_policies
where schemaname = 'public'
  and tablename in ('operadores','imp_incidencias','imp_unidades',
                    'imp_estadias','prestamos_material','seguimientos')
order by tablename, policyname;
