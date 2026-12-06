-- PASO 39 - Permite que los 4 usuarios activos registren prestamos de material
-- Ejecutar si "Prestamo de material" responde con error de permisos.
-- Se puede repetir. No borra datos.
reset role;

-- Quita solo las politicas de alta/edicion de prestamos y las recrea
-- para cualquier usuario activo (Gerencia y Coordinacion tienen lo mismo).
do $$
declare p record;
begin
  for p in
    select policyname
    from pg_policies
    where schemaname = 'public' and tablename = 'prestamos_material'
      and cmd in ('INSERT', 'UPDATE')
  loop
    execute format('drop policy %I on public.prestamos_material', p.policyname);
  end loop;
end $$;

create policy "prestamos inserta activo" on public.prestamos_material
  for insert to authenticated
  with check (public.es_activo());

create policy "prestamos actualiza activo" on public.prestamos_material
  for update to authenticated
  using (public.es_activo())
  with check (public.es_activo());

grant usage on schema public to authenticated;
grant select on public.material to authenticated;
grant select, insert, update on public.prestamos_material to authenticated;

select policyname, cmd, qual, with_check
from pg_policies
where schemaname = 'public' and tablename = 'prestamos_material'
order by policyname;
