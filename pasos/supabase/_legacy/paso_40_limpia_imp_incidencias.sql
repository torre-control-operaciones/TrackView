-- PASO 40 - Limpia SOLO los datos de imp_incidencias y asegura sus columnas
-- No toca public.incidencias ni ninguna otra tabla. Se puede repetir.
reset role;

-- 1) Borra unicamente las filas de la tabla de importacion.
delete from public.imp_incidencias;

-- 2) Renombra las columnas viejas para dejar los titulos nuevos.
do $$
begin
  if exists (select 1 from information_schema.columns
             where table_schema = 'public' and table_name = 'imp_incidencias'
               and column_name = '¿CONTESTO?')
     and not exists (select 1 from information_schema.columns
             where table_schema = 'public' and table_name = 'imp_incidencias'
               and column_name = '¿OP CONTESTO?') then
    alter table public.imp_incidencias
      rename column "¿CONTESTO?" to "¿OP CONTESTO?";
  end if;

  if exists (select 1 from information_schema.columns
             where table_schema = 'public' and table_name = 'imp_incidencias'
               and column_name = 'QUIEN DETECTA')
     and not exists (select 1 from information_schema.columns
             where table_schema = 'public' and table_name = 'imp_incidencias'
               and column_name = 'REPORTANTE') then
    alter table public.imp_incidencias
      rename column "QUIEN DETECTA" to "REPORTANTE";
  end if;
end $$;

-- 3) Crea las columnas que falten con los titulos exactos solicitados.
alter table public.imp_incidencias
  add column if not exists "OPERADOR" text,
  add column if not exists "NO. EMPLEADO" text,
  add column if not exists "FECHA" text,
  add column if not exists "HORA" text,
  add column if not exists "INCIDENCIA" text,
  add column if not exists "UNIDAD" text,
  add column if not exists "REMOLQUE 1" text,
  add column if not exists "REMOLQUE 2" text,
  add column if not exists "UBICACION" text,
  add column if not exists "COORDENADAS" text,
  add column if not exists "TIPO DE CONTACTO" text,
  add column if not exists "REPORTANTE" text,
  add column if not exists "¿OP CONTESTO?" text,
  add column if not exists "COMENTARIOS" text,
  add column if not exists "NO. DE SINIESTRO" text,
  add column if not exists "AJUSTADOR" text,
  add column if not exists "RESPONSABILIDAD" text,
  add column if not exists "CARGO A CUENTA DE" text;

select count(*) as filas_actuales from public.imp_incidencias;
