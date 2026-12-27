-- =============================================================================
-- SEGURIDAD PATRIMONIAL · Diagnóstico de la subida de fotos (NO cambia nada)
-- Proyecto Supabase: supabaseFlotaStorage (NEXT_PUBLIC_SUPABASE_FLOTA_URL)
--
-- Repite, con el mismo rol que usa la app (service_role), los pasos de
-- subirFotoUnidad y muestra el error exacto de Postgres de cada uno. Cada paso
-- se deshace siempre: no quedan archivos ni cambios.
--
-- Cómo ejecutarlo: Supabase -> proyecto de Flota -> SQL Editor -> pegar todo
-- -> Run, y copiar la tabla de resultados.
-- =============================================================================
create temp table if not exists diag_fotos (n int, paso text, resultado text);
truncate diag_fotos;

do $$
declare
  pasos text[][] := array[
    ['Storage: registrar el archivo',
     $q$insert into storage.objects (bucket_id, name) values ('fotos-unidades', 'diagnostico/' || gen_random_uuid() || '.jpg')$q$],
    ['UNIDADES: leer la galería',
     $q$select "URL IMAGEN", fotos_galeria from public."UNIDADES" where "ECO" = 'T-436'$q$],
    ['UNIDADES: guardar la galería',
     $q$update public."UNIDADES" set fotos_galeria = '[{"ruta":"diagnostico.jpg"}]'::jsonb where "ECO" = 'T-436'$q$],
    ['UNIDADES: guardar la foto principal',
     $q$update public."UNIDADES" set "URL IMAGEN" = 'diagnostico.jpg' where "ECO" = 'T-436'$q$]
  ];
  r text;
  filas bigint;
begin
  for i in 1 .. array_length(pasos, 1) loop
    begin
      execute 'set local role service_role';
      execute pasos[i][2];
      get diagnostics filas = row_count;
      raise exception 'deshacer' using errcode = 'ZZ999';  -- revierte siempre el paso
    exception
      when sqlstate 'ZZ999' then r := format('OK (%s filas)', filas);
      when others then r := format('ERROR %s: %s', sqlstate, sqlerrm);
    end;
    insert into diag_fotos values (i, pasos[i][1], r);
  end loop;
end $$;

insert into diag_fotos
select 5, 'Bucket ' || id, format('límite %s, tipos %s', file_size_limit, allowed_mime_types)
from storage.buckets where id = 'fotos-unidades'
union all
select 6, 'Trigger en ' || tgrelid::regclass, pg_get_triggerdef(oid)
from pg_trigger
where tgrelid in ('storage.objects'::regclass, 'public."UNIDADES"'::regclass) and not tgisinternal
union all
select 7, 'Restricción ' || conname, pg_get_constraintdef(oid)
from pg_constraint where conrelid = 'public."UNIDADES"'::regclass;

select paso, resultado from diag_fotos order by n;
