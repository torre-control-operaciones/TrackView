-- =============================================================================
-- SEGURIDAD PATRIMONIAL · Permisos para registrar préstamos y devoluciones
-- Proyecto Supabase: supabaseOperacion (NEXT_PUBLIC_SUPABASE_URL)
--
-- Síntoma: "Registrar préstamo" responde "No se pudo guardar en la base de datos".
--
-- Causa (reproducida en una copia local): limpieza_y_migracion_p1.sql agregó "MATERIAL".id como bigserial. A
-- diferencia de las demás tablas (uuid o identity), bigserial exige permiso
-- sobre su secuencia, y el usuario con sesión (rol authenticated) no lo tiene:
--   ERROR 42501: permission denied for sequence MATERIAL_id_seq
-- Ese permiso y las políticas de "MATERIAL" venían en seguridad_p1.sql, que
-- no se aplicó en este proyecto.
--
-- Qué hace: SOLO concede a "MATERIAL" los permisos que seguridad_p1.sql ya
-- define. No borra políticas, no modifica registros y no toca otras tablas.
-- Requisito: correcciones_auditoria.sql (función sp_puede_editar, ya instalada).
--
-- Cómo ejecutarlo: Supabase -> proyecto de Operación -> SQL Editor -> pegar
-- todo -> Run. Una sola transacción e idempotente (se puede repetir).
-- =============================================================================
begin;

do $$
declare
  s text := pg_get_serial_sequence('public."MATERIAL"', 'id');
begin
  if s is not null then
    execute format('grant usage, select on sequence %s to authenticated, service_role', s);
  end if;
end $$;

alter table public."MATERIAL" enable row level security;
grant select, insert, update on public."MATERIAL" to authenticated;

drop policy if exists sp_lectura on public."MATERIAL";
drop policy if exists sp_alta    on public."MATERIAL";
drop policy if exists sp_edicion on public."MATERIAL";
create policy sp_lectura on public."MATERIAL" for select to authenticated
  using (public.sp_usuario_activo());
create policy sp_alta on public."MATERIAL" for insert to authenticated
  with check (public.sp_puede_editar());
create policy sp_edicion on public."MATERIAL" for update to authenticated
  using (public.sp_puede_editar()) with check (public.sp_puede_editar());

commit;

-- Verificación: las tres columnas deben decir true.
select has_table_privilege('authenticated', 'public."MATERIAL"', 'insert') as puede_insertar,
       coalesce(has_sequence_privilege('authenticated', pg_get_serial_sequence('public."MATERIAL"', 'id'), 'usage'), true) as puede_usar_secuencia,
       exists (select 1 from pg_policies where schemaname = 'public' and tablename = 'MATERIAL' and policyname = 'sp_alta') as politica_alta;
