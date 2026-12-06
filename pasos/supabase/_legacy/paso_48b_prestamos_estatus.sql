-- PASO 48B - prestamos_material: estatus, indices y permisos
-- Ejecutar despues del paso 48. No borra filas. Se puede repetir.
reset role;

do $$
declare c record;
begin
  for c in
    select conname from pg_constraint
    where conrelid = 'public.prestamos_material'::regclass
      and contype = 'c'
      and pg_get_constraintdef(oid) ilike '%estatus%'
  loop
    execute format('alter table public.prestamos_material drop constraint %I', c.conname);
  end loop;
end $$;

update public.prestamos_material set estatus = case lower(btrim(coalesce(estatus,'')))
  when 'devuelto' then 'Entregado'
  when 'entregado' then 'Entregado'
  when 'vencido' then 'Reposicion'
  when 'reposicion' then 'Reposicion'
  else 'Prestamo' end;

alter table public.prestamos_material alter column estatus set default 'Prestamo';
alter table public.prestamos_material alter column estatus set not null;
alter table public.prestamos_material
  add constraint prestamos_material_estatus_check
  check (estatus in ('Prestamo','Entregado','Reposicion'));

create index if not exists prestamos_material_empleado_idx
  on public.prestamos_material (no_empleado);
create index if not exists prestamos_material_fecha_idx
  on public.prestamos_material (fecha_prestamo desc);

alter table public.prestamos_material enable row level security;
drop policy if exists "prestamos inserta activo" on public.prestamos_material;
create policy "prestamos inserta activo" on public.prestamos_material
  for insert to authenticated with check (public.es_activo());
drop policy if exists "prestamos actualiza activo" on public.prestamos_material;
create policy "prestamos actualiza activo" on public.prestamos_material
  for update to authenticated
  using (public.es_activo()) with check (public.es_activo());
drop policy if exists "prestamos leen" on public.prestamos_material;
create policy "prestamos leen" on public.prestamos_material
  for select to authenticated using (public.es_activo());

grant usage on schema public to authenticated;
grant select, insert, update on public.prestamos_material to authenticated;

select count(*) as filas from public.prestamos_material;
