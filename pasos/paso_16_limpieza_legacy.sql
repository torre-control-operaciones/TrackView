-- PASO 16 (OPCIONAL) - Elimina tablas viejas que ya no usa la app
-- ADVERTENCIA: borra esas tablas y sus datos. Ejecutar solo si ya migraste
-- la informacion a las tablas nuevas. No toca las 8 tablas de la app.
reset role;

do $$
declare
  t text;
  viejas text[] := array[
    'incidencias','unidades','camaras','eventos_velocidad','alertas_proveedor',
    'material','imp_camaras','imp_seguimientos','cat_corredores','cat_parametros',
    'evaluacion_proveedor','auditoria','gato_tipo_incidencia'
  ];
begin
  foreach t in array viejas loop
    if to_regclass('public.' || t) is not null then
      execute format('drop table if exists public.%I cascade', t);
      raise notice 'Tabla vieja eliminada: %', t;
    end if;
  end loop;
end $$;

notify pgrst, 'reload schema';
select tablename from pg_tables where schemaname='public' order by tablename;
