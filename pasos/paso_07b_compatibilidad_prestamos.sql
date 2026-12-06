-- PASO 07B - Copia datos de columnas viejas de prestamos_material
-- Si la tabla venia de pasos anteriores, conserva operador, empleado y fechas.
-- No crea tablas. Se puede repetir.
reset role;

do $$
begin
  if exists (select 1 from information_schema.columns
             where table_schema = 'public' and table_name = 'prestamos_material'
               and column_name = 'id_operador') then
    execute $q$update public.prestamos_material
      set no_empleado = coalesce(nullif(no_empleado, ''), id_operador)$q$;

    execute $q$update public.prestamos_material p
      set operador = coalesce(nullif(p.operador, ''), o.nombre)
      from public.operadores o
      where o.id = p.id_operador$q$;
  end if;

  if exists (select 1 from information_schema.columns
             where table_schema = 'public' and table_name = 'prestamos_material'
               and column_name = 'entrega') then
    execute $q$update public.prestamos_material
      set fecha_prestamo = coalesce(fecha_prestamo, entrega)$q$;
  end if;

  if exists (select 1 from information_schema.columns
             where table_schema = 'public' and table_name = 'prestamos_material'
               and column_name = 'compromiso') then
    execute $q$update public.prestamos_material
      set fecha_entrega = coalesce(fecha_entrega, compromiso)$q$;
  end if;

  if exists (select 1 from information_schema.columns
             where table_schema = 'public' and table_name = 'prestamos_material'
               and column_name = 'devolucion') then
    execute $q$update public.prestamos_material
      set fecha_entrega = coalesce(fecha_entrega, devolucion)$q$;
  end if;
end $$;

select count(*) as prestamos from public.prestamos_material;
