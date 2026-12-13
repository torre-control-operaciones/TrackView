-- =====================================================================
-- Análisis diario de IA (Detector de patrones)
-- Proyecto OPERACIÓN (supabaseOperacion). Idempotente.
-- Supabase -> SQL Editor -> pegar todo -> Run.
--
-- Guarda UN SOLO registro por análisis (clave = 'patrones'): la tarea
-- automática de las 8:00 a.m. lo sobrescribe cada día, así que no se
-- acumula historial ni ocupa espacio. Todos los usuarios con sesión lo
-- leen; solo el servidor (service_role) lo escribe.
-- =====================================================================
begin;

create table if not exists public.ia_analisis_diario (
  clave       text primary key,
  resultado   jsonb not null,
  generado_en timestamptz not null default now()
);

alter table public.ia_analisis_diario enable row level security;

drop policy if exists ia_analisis_diario_leer on public.ia_analisis_diario;
create policy ia_analisis_diario_leer on public.ia_analisis_diario
  for select to authenticated using (true);

revoke all on public.ia_analisis_diario from anon;
grant select on public.ia_analisis_diario to authenticated;
grant all on public.ia_analisis_diario to service_role;

commit;
