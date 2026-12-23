-- =====================================================================
-- Correcciones de la auditoría del 2026-12-23
-- Proyecto OPERACIÓN (supabaseOperacion). Idempotente.
-- No requiere seguridad_p1.sql. No modifica ningún registro.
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

-- Permiso de edición: misma regla que supabase/seguridad_p1.sql.
create or replace function public.sp_puede_editar()
returns boolean language sql stable security definer set search_path = public as $$
  select auth.uid() is not null and exists (
    select 1 from public."PERFILES" p
     where p.id = auth.uid() and p.activo is true
       and (p.puede_editar is true or p.puede_administrar is true
            or lower(trim(p.rol::text)) in ('desarrollador', 'admin', 'administrador')))
$$;
revoke all on function public.sp_puede_editar() from public, anon;
grant execute on function public.sp_puede_editar() to authenticated, service_role;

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
