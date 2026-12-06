-- KPI 01 - RLS de Camaras, Estadias, Unidades y Velocidades
-- public.perfiles vive en el proyecto Incidencias; aqui solo se exige sesion.
-- La interfaz decide quien puede editar. Sin DELETE.
reset role;

do $$
declare
  t text;
  p record;
begin
  foreach t in array array['Camaras','Estadias','Unidades','Velocidades'] loop
    if to_regclass('public.' || quote_ident(t)) is null then continue; end if;
    execute format('alter table public.%I enable row level security', t);
    for p in select policyname from pg_policies
             where schemaname = 'public' and tablename = t loop
      execute format('drop policy %I on public.%I', p.policyname, t);
    end loop;
    execute format('create policy %I on public.%I for select to authenticated using (true)', t || ' leen', t);
    execute format('create policy %I on public.%I for insert to authenticated with check (true)', t || ' insertan', t);
    execute format('create policy %I on public.%I for update to authenticated using (true) with check (true)', t || ' actualizan', t);
  end loop;
end $$;

grant usage on schema public to authenticated;
grant select, insert, update on public."Camaras", public."Estadias",
  public."Unidades", public."Velocidades" to authenticated;

select tablename, policyname, cmd
from pg_policies
where schemaname = 'public'
  and tablename in ('Camaras','Estadias','Unidades','Velocidades')
order by tablename, policyname;
