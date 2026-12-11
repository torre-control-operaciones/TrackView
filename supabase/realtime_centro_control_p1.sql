-- =====================================================================
-- Tiempo real (Centro de control y Entrega de turno) · proyecto OPERACIÓN (supabaseOperacion)
-- Publica INCIDENCIAS, SEGUIMIENTOS y entregas_turno en supabase_realtime.
-- Idempotente: se puede ejecutar varias veces. Realtime respeta las
-- políticas RLS de SELECT, así que cada usuario solo recibe lo que puede leer.
-- =====================================================================
begin;

do $$
declare
  t text;
begin
  if not exists (select 1 from pg_publication where pubname = 'supabase_realtime') then
    create publication supabase_realtime;
  end if;
  foreach t in array array['INCIDENCIAS', 'SEGUIMIENTOS', 'entregas_turno'] loop
    if not exists (
      select 1 from pg_publication_tables
      where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = t
    ) then
      execute format('alter publication supabase_realtime add table public.%I', t);
    end if;
  end loop;
end $$;

commit;
