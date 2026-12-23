-- =====================================================================
-- Correcciones de la auditoría del 2026-12-23
-- Proyecto OPERACIÓN (supabaseOperacion). Idempotente.
-- Requiere supabase/seguridad_p1.sql. No modifica ningún registro.
-- Supabase -> SQL Editor -> pegar todo -> Run.
--
-- 1. Permite la severidad "Alto" en los tipos de incidencia (la app la
--    ofrece y la base la rechazaba).
-- 2. viajes, bitacora_eventos y entregas_turno: solo escribe quien tiene
--    permiso de edición, aunque antes se haya ejecutado un script que lo abría.
-- =====================================================================
begin;

alter table public.cat_tipos_incidencia
  drop constraint if exists cat_tipos_incidencia_severidad_chk,
  add constraint cat_tipos_incidencia_severidad_chk
    check (severidad in ('critico', 'alto', 'medio', 'bajo'));

do $$
declare
  t text;
begin
  foreach t in array array['viajes', 'bitacora_eventos', 'entregas_turno'] loop
    execute format('drop policy if exists sp_alta on public.%I', t);
    execute format('drop policy if exists sp_edicion on public.%I', t);
    execute format('create policy sp_alta on public.%I for insert to authenticated with check (public.sp_puede_editar())', t);
    execute format('create policy sp_edicion on public.%I for update to authenticated using (public.sp_puede_editar()) with check (public.sp_puede_editar())', t);
  end loop;
end $$;

commit;
