-- =====================================================================
-- Tiempo real (Bitácoras y Ficha 360) · proyecto OPERACIÓN (supabaseOperacion)
-- Complementa realtime_centro_control_p1.sql: publica bitacora_eventos y
-- viajes en supabase_realtime para que Bitácoras, Incidencias, Centro de
-- control y Ficha 360 se actualicen en vivo al registrar una incidencia.
-- Idempotente. Realtime respeta las políticas RLS de SELECT.
-- =====================================================================
begin;

do $$
declare
  t text;
begin
  if not exists (select 1 from pg_publication where pubname = 'supabase_realtime') then
    create publication supabase_realtime;
  end if;
  foreach t in array array['INCIDENCIAS', 'SEGUIMIENTOS', 'bitacora_eventos', 'viajes'] loop
    if not exists (
      select 1 from pg_publication_tables
      where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = t
    ) then
      execute format('alter publication supabase_realtime add table public.%I', t);
    end if;
  end loop;
end $$;

commit;
