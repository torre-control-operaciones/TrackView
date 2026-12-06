-- PASO 04C - Copia datos de columnas viejas de imp_incidencias
-- Si la tabla venia de pasos anteriores, conserva CONTESTO, QUIEN DETECTA y GENERA COSTO.
-- No crea tablas. Se puede repetir.
reset role;

do $$
begin
  if exists (select 1 from information_schema.columns
             where table_schema = 'public' and table_name = 'imp_incidencias'
               and column_name = '¿CONTESTO?') then
    execute $q$update public.imp_incidencias
      set "¿OP CONTESTO?" = coalesce(nullif("¿OP CONTESTO?", ''), "¿CONTESTO?")$q$;
  end if;

  if exists (select 1 from information_schema.columns
             where table_schema = 'public' and table_name = 'imp_incidencias'
               and column_name = 'QUIEN DETECTA') then
    execute $q$update public.imp_incidencias
      set "REPORTANTE" = coalesce(nullif("REPORTANTE", ''), "QUIEN DETECTA")$q$;
  end if;

  if exists (select 1 from information_schema.columns
             where table_schema = 'public' and table_name = 'imp_incidencias'
               and column_name = 'GENERA COSTO') then
    execute $q$update public.imp_incidencias
      set "CARGO A CUENTA DE" = coalesce(nullif("CARGO A CUENTA DE", ''), "GENERA COSTO")$q$;
  end if;
end $$;

select count(*) as incidencias from public.imp_incidencias;
