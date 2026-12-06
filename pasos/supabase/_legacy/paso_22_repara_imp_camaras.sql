-- PASO 22 (opcional) - Agregar encabezados faltantes a imp_camaras
-- Ejecutar si el CSV dice que columnas no estan presentes. Se puede repetir.
reset role;

do $$
declare n text; d text; i int;
begin
  if to_regclass('public.imp_camaras') is null then
    execute 'create table public.imp_camaras (" Unidad" text)';
  end if;
  foreach n in array array[' Unidad','Unidad','Conductor principal','Conductor','Operador',
                           '% Visibilidad','% visibilidad','Porcentaje'] loop
    execute format('alter table public.imp_camaras add column if not exists %I text', n);
  end loop;
  foreach i in array array[40,41,42,43,44,45,46,47] loop
    execute format('alter table public.imp_camaras add column if not exists %I text', 'visibilidad_s' || i);
    foreach d in array array['–','-'] loop
      n := case i
        when 40 then format('Visibilidad S40 (27 sep %s 3 oct)', d)
        when 41 then format('Visibilidad S41 (4 oct %s 10 oct)', d)
        when 42 then format('Visibilidad S42 (11 oct %s 17 oct)', d)
        when 43 then format('Visibilidad S43 (18 oct %s 24 oct)', d)
        when 44 then format('Visibilidad S44 (25 oct %s 31 oct)', d)
        when 45 then format('Visibilidad S45 (1 nov %s 7 nov)', d)
        when 46 then format('Visibilidad S46 (8 nov %s 14 nov)', d)
        else format('Visibilidad S47 (15 nov %s 21 nov)', d)
      end;
      execute format('alter table public.imp_camaras add column if not exists %I text', n);
      execute format('alter table public.imp_camaras add column if not exists %I text', ' ' || n);
    end loop;
  end loop;
end $$;

select column_name from information_schema.columns
where table_schema = 'public' and table_name = 'imp_camaras'
order by ordinal_position;
