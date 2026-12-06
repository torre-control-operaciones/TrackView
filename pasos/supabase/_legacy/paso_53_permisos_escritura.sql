-- PASO 53 - Permisos de escritura: solo perfiles con puede_editar
-- Recrea las politicas de las tablas operativas. No borra datos. Se puede repetir.
reset role;

create or replace function public.puede_editar()
returns boolean language sql stable security definer set search_path = public as $$
  select exists (
    select 1 from public.perfiles p
    where p.id = auth.uid() and p.activo = true and p.puede_editar = true
  );
$$;
grant execute on function public.puede_editar() to authenticated;

do $$
declare
  t text;
  p record;
begin
  foreach t in array array['operadores','imp_incidencias','imp_unidades',
                           'prestamos_material','seguimientos','imp_estadias'] loop
    if to_regclass('public.' || t) is null then continue; end if;

    for p in
      select policyname from pg_policies
      where schemaname = 'public' and tablename = t
    loop
      execute format('drop policy %I on public.%I', p.policyname, t);
    end loop;

    execute format('create policy %I on public.%I for select to authenticated using (public.es_activo())',
                   t || ' leen', t);
    execute format('create policy %I on public.%I for insert to authenticated with check (public.puede_editar())',
                   t || ' insertan', t);

    if t not in ('seguimientos','imp_estadias') then
      execute format('create policy %I on public.%I for update to authenticated using (public.puede_editar()) with check (public.puede_editar())',
                     t || ' actualizan', t);
    end if;

    if t in ('operadores','imp_incidencias','imp_unidades','prestamos_material') then
      execute format('grant select, insert, update on public.%I to authenticated', t);
    else
      execute format('grant select, insert on public.%I to authenticated', t);
    end if;
  end loop;
end $$;

select tablename, policyname, cmd
from pg_policies
where schemaname = 'public'
  and tablename in ('operadores','imp_incidencias','imp_unidades',
                    'prestamos_material','seguimientos','imp_estadias')
order by tablename, policyname;
