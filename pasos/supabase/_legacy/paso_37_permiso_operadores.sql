-- PASO 37 - Permite que los 4 usuarios activos capturen operadores
-- Ejecutar si "Nuevo operador" muestra "No se pudo guardar la informacion".
-- Se puede repetir. No borra datos.
reset role;

-- Asegura el valor por defecto de creado_por (la politica anterior lo exigia).
do $$
begin
  if not exists (
    select 1 from information_schema.columns
    where table_schema = 'public' and table_name = 'operadores'
      and column_name = 'creado_por'
  ) then
    alter table public.operadores add column creado_por uuid default auth.uid();
  else
    alter table public.operadores alter column creado_por set default auth.uid();
  end if;
end $$;

-- Quita solo las politicas de alta/edicion de operadores y las recrea
-- para cualquier usuario activo (Gerencia y Coordinacion tienen lo mismo).
do $$
declare p record;
begin
  for p in
    select policyname
    from pg_policies
    where schemaname = 'public' and tablename = 'operadores'
      and cmd in ('INSERT', 'UPDATE')
  loop
    execute format('drop policy %I on public.operadores', p.policyname);
  end loop;
end $$;

create policy "operadores inserta activo" on public.operadores
  for insert to authenticated
  with check (public.es_activo());

create policy "operadores actualiza activo" on public.operadores
  for update to authenticated
  using (public.es_activo())
  with check (public.es_activo());

grant usage on schema public to authenticated;
grant insert, update on public.operadores to authenticated;

select policyname, cmd, qual, with_check
from pg_policies
where schemaname = 'public' and tablename = 'operadores'
order by policyname;
