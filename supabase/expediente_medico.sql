-- =====================================================================
-- Expediente médico del operador (Ficha 360 · Datos)
-- Proyecto OPERACIÓN (supabaseOperacion). Idempotente. No modifica registros.
-- Supabase -> SQL Editor -> pegar todo -> Run.
-- =====================================================================
begin;

alter table public."OPERADORES" add column if not exists "EXP. MED" text;

commit;

-- PostgREST: recargar el esquema para que la API vea la columna nueva.
notify pgrst, 'reload schema';
