-- PASO 48 - prestamos_material: columnas de los 8 campos operativos
-- Copia los datos viejos solo cuando esas columnas existen. No borra filas. Se puede repetir.
reset role;

alter table public.prestamos_material
  add column if not exists operador text,
  add column if not exists no_empleado text,
  add column if not exists fecha_prestamo date,
  add column if not exists condiciones_prestamo text,
  add column if not exists fecha_entrega date,
  add column if not exists condiciones_entrega text,
  add column if not exists estatus text,
  add column if not exists comentario text;

do $$
begin
  if exists (select 1 from information_schema.columns
             where table_schema = 'public' and table_name = 'prestamos_material'
               and column_name = 'id_operador') then
    begin
      execute 'update public.prestamos_material set no_empleado = coalesce(no_empleado, id_operador::text)';
    exception when others then null; end;
    if to_regclass('public.operadores') is not null then
      begin
        execute 'update public.prestamos_material p set operador = coalesce(p.operador, o.nombre)
                 from public.operadores o
                 where p.id_operador::text = o.id::text and p.operador is null';
      exception when others then null; end;
    end if;
  end if;

  if exists (select 1 from information_schema.columns
             where table_schema = 'public' and table_name = 'prestamos_material'
               and column_name = 'entrega') then
    begin
      execute 'update public.prestamos_material set fecha_prestamo = coalesce(fecha_prestamo, nullif(entrega::text,'''')::date)';
    exception when others then null; end;
  end if;

  if exists (select 1 from information_schema.columns
             where table_schema = 'public' and table_name = 'prestamos_material'
               and column_name = 'compromiso') then
    begin
      execute 'update public.prestamos_material set fecha_entrega = coalesce(fecha_entrega, nullif(compromiso::text,'''')::date)';
    exception when others then null; end;
  end if;

  if exists (select 1 from information_schema.columns
             where table_schema = 'public' and table_name = 'prestamos_material'
               and column_name = 'devolucion') then
    begin
      execute 'update public.prestamos_material set condiciones_entrega = coalesce(condiciones_entrega, devolucion::text)';
    exception when others then null; end;
  end if;
end $$;

select count(*) as filas from public.prestamos_material;
