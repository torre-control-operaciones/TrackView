-- PASO 07 - Prestamos de material (8 campos operativos)
-- Operador, No. Empleado, fechas, condiciones y estatus. Se puede repetir.
reset role;

create table if not exists public.prestamos_material (
  id uuid primary key default gen_random_uuid(),
  operador text,
  no_empleado text,
  fecha_prestamo date,
  condiciones_prestamo text,
  fecha_entrega date,
  condiciones_entrega text,
  estatus text not null default 'Prestamo',
  comentario text,
  creado_en timestamptz not null default now(),
  creado_por uuid default auth.uid()
);

alter table public.prestamos_material
  add column if not exists operador text,
  add column if not exists no_empleado text,
  add column if not exists fecha_prestamo date,
  add column if not exists condiciones_prestamo text,
  add column if not exists fecha_entrega date,
  add column if not exists condiciones_entrega text,
  add column if not exists estatus text default 'Prestamo',
  add column if not exists comentario text,
  add column if not exists creado_en timestamptz default now(),
  add column if not exists creado_por uuid default auth.uid();

do $$
declare c record;
begin
  for c in
    select conname from pg_constraint
    where conrelid = 'public.prestamos_material'::regclass and contype = 'c'
      and pg_get_constraintdef(oid) ilike '%estatus%'
  loop
    execute format('alter table public.prestamos_material drop constraint %I', c.conname);
  end loop;
end $$;

update public.prestamos_material set estatus = case lower(btrim(coalesce(estatus,'')))
  when 'entregado' then 'Entregado'
  when 'devuelto' then 'Entregado'
  when 'reposicion' then 'Reposicion'
  when 'vencido' then 'Reposicion'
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

select count(*) as prestamos from public.prestamos_material;
