-- =============================================================================
-- SEGURIDAD PATRIMONIAL · Blindaje RLS — Proyecto 1 (Operación y Personal)
-- Proyecto Supabase: supabaseOperacion (NEXT_PUBLIC_SUPABASE_URL)
--
-- Qué hace:
--   1. Funciones de permisos basadas en "PERFILES" (usuario autenticado,
--      activo = true, puede_editar, puede_administrar, rol Desarrollador).
--   2. Activa ROW LEVEL SECURITY en todas las tablas de la app y retira sus
--      políticas anteriores para dejar un conjunto único y auditable.
--   3. Políticas: solo usuarios autenticados (auth.uid() IS NOT NULL) con
--      activo = true en "PERFILES" leen; insertan/actualizan según permisos.
--   4. Prohíbe el DELETE físico en "INCIDENCIAS", "SEGUIMIENTOS", "MATERIAL",
--      entregas_turno y auditoria_eventos (trigger: aplica también a
--      service_role y al SQL Editor).
--   5. auditoria_eventos: solo INSERT y SELECT; UPDATE, DELETE y TRUNCATE
--      bloqueados para todos.
--
-- La app (Next.js) usa la sesión del usuario para leer y escribir datos
-- operativos, y service_role (que omite RLS) solo en el servidor para
-- iniciar sesión y administrar usuarios/catálogos tras validar permisos.
--
-- Cómo ejecutarlo: Supabase -> proyecto de Operación -> SQL Editor -> pegar
-- todo -> Run. Una sola transacción e idempotente (se puede repetir).
-- Requisito: "PERFILES".id = id del usuario de Supabase Auth (auth.users.id).
-- =============================================================================

begin;

-- =============================================================================
-- 1. Funciones de permisos (security definer: leen "PERFILES" sin pasar por
--    su propia RLS y evitan recursión). Se generan según las columnas que
--    realmente tenga "PERFILES".
-- =============================================================================
do $$
declare
  v_tiene_id      boolean;
  v_tiene_activo  boolean;
  v_tiene_editar  boolean;
  v_tiene_admin   boolean;
  v_tiene_rol     boolean;
  v_activo        text;
  v_rol_total     text;
  v_rol_dev       text;
begin
  select coalesce(bool_or(column_name = 'id'), false),
         coalesce(bool_or(column_name = 'activo'), false),
         coalesce(bool_or(column_name = 'puede_editar'), false),
         coalesce(bool_or(column_name = 'puede_administrar'), false),
         coalesce(bool_or(column_name = 'rol'), false)
    into v_tiene_id, v_tiene_activo, v_tiene_editar, v_tiene_admin, v_tiene_rol
  from information_schema.columns
  where table_schema = 'public' and table_name = 'PERFILES';

  if not v_tiene_id then
    raise exception '"PERFILES" no tiene la columna id (uuid del usuario de Auth); no se pueden crear las políticas.';
  end if;
  if not v_tiene_activo then
    raise exception '"PERFILES" no tiene la columna activo; es obligatoria para el blindaje.';
  end if;

  v_activo    := 'p.id = auth.uid() and p.activo is true';
  v_rol_total := case when v_tiene_rol
                      then ' or lower(trim(p.rol::text)) in (''desarrollador'', ''admin'', ''administrador'')'
                      else '' end;
  v_rol_dev   := case when v_tiene_rol
                      then 'lower(trim(p.rol::text)) = ''desarrollador'''
                      else 'false' end;

  -- Usuario autenticado con perfil activo.
  execute format($f$
    create or replace function public.sp_usuario_activo()
    returns boolean language sql stable security definer set search_path = public as
    $b$select auth.uid() is not null and exists (select 1 from public."PERFILES" p where %s)$b$
  $f$, v_activo);

  -- Administrador: puede_administrar = true o rol Desarrollador/Administrador.
  execute format($f$
    create or replace function public.sp_es_admin()
    returns boolean language sql stable security definer set search_path = public as
    $b$select auth.uid() is not null and exists (select 1 from public."PERFILES" p where %s and (%s%s))$b$
  $f$, v_activo,
       case when v_tiene_admin then 'p.puede_administrar is true' else 'false' end,
       v_rol_total);

  -- Edición: puede_editar o administración.
  execute format($f$
    create or replace function public.sp_puede_editar()
    returns boolean language sql stable security definer set search_path = public as
    $b$select auth.uid() is not null and exists (select 1 from public."PERFILES" p where %s and (%s or %s%s))$b$
  $f$, v_activo,
       case when v_tiene_editar then 'p.puede_editar is true' else 'false' end,
       case when v_tiene_admin then 'p.puede_administrar is true' else 'false' end,
       v_rol_total);

  -- Desarrollador (cuenta protegida).
  execute format($f$
    create or replace function public.sp_es_desarrollador()
    returns boolean language sql stable security definer set search_path = public as
    $b$select auth.uid() is not null and exists (select 1 from public."PERFILES" p where %s and %s)$b$
  $f$, v_activo, v_rol_dev);

  -- ¿La fila de "PERFILES" con ese id es Desarrollador?
  execute format($f$
    create or replace function public.sp_perfil_es_desarrollador(p_id uuid)
    returns boolean language sql stable security definer set search_path = public as
    $b$select exists (select 1 from public."PERFILES" p where p.id = p_id and %s)$b$
  $f$, v_rol_dev);
end $$;

revoke all on function public.sp_usuario_activo()               from public, anon;
revoke all on function public.sp_es_admin()                     from public, anon;
revoke all on function public.sp_puede_editar()                 from public, anon;
revoke all on function public.sp_es_desarrollador()             from public, anon;
revoke all on function public.sp_perfil_es_desarrollador(uuid)  from public, anon;
grant execute on function public.sp_usuario_activo()              to authenticated, service_role;
grant execute on function public.sp_es_admin()                    to authenticated, service_role;
grant execute on function public.sp_puede_editar()                to authenticated, service_role;
grant execute on function public.sp_es_desarrollador()            to authenticated, service_role;
grant execute on function public.sp_perfil_es_desarrollador(uuid) to authenticated, service_role;


-- =============================================================================
-- 2. RLS activo en todas las tablas y retiro de las políticas anteriores.
--    (Se omite con aviso cualquier tabla que no exista en este proyecto.)
-- =============================================================================
do $$
declare
  t text;
  p record;
begin
  foreach t in array array[
    'INCIDENCIAS', 'SEGUIMIENTOS', 'MATERIAL', 'OPERADORES', 'PERFILES',
    'cat_opciones', 'cat_tipos_incidencia', 'viajes', 'bitacora_eventos',
    'entregas_turno', 'auditoria_eventos'
  ] loop
    if to_regclass(format('public.%I', t)) is null then
      raise notice 'La tabla public.% no existe; se omite.', t;
      continue;
    end if;

    execute format('alter table public.%I enable row level security', t);

    for p in select policyname from pg_policies where schemaname = 'public' and tablename = t loop
      execute format('drop policy if exists %I on public.%I', p.policyname, t);
    end loop;

    -- anon no tiene acceso directo; authenticated nunca borra físicamente.
    execute format('revoke all on public.%I from anon', t);
    execute format('revoke delete, truncate on public.%I from authenticated', t);
    execute format('grant select, insert, update on public.%I to authenticated', t);
    execute format('grant all on public.%I to service_role', t);
  end loop;
end $$;


-- =============================================================================
-- 3. Políticas
-- =============================================================================

-- 3.1 Tablas operativas: leer con perfil activo; insertar/actualizar con
--     permiso de edición (puede_editar, puede_administrar o rol total).
--     Sin política DELETE: el borrado queda denegado para authenticated.
do $$
declare
  t text;
begin
  foreach t in array array[
    'INCIDENCIAS', 'SEGUIMIENTOS', 'MATERIAL', 'OPERADORES',
    'viajes', 'bitacora_eventos', 'entregas_turno'
  ] loop
    continue when to_regclass(format('public.%I', t)) is null;
    execute format(
      'create policy sp_lectura on public.%I for select to authenticated
         using (public.sp_usuario_activo())', t);
    execute format(
      'create policy sp_alta on public.%I for insert to authenticated
         with check (public.sp_puede_editar())', t);
    execute format(
      'create policy sp_edicion on public.%I for update to authenticated
         using (public.sp_puede_editar()) with check (public.sp_puede_editar())', t);
  end loop;
end $$;

-- 3.2 Catálogos: lectura con perfil activo; cambios solo administradores.
do $$
declare
  t text;
begin
  foreach t in array array['cat_opciones', 'cat_tipos_incidencia'] loop
    continue when to_regclass(format('public.%I', t)) is null;
    execute format(
      'create policy sp_lectura on public.%I for select to authenticated
         using (public.sp_usuario_activo())', t);
    execute format(
      'create policy sp_alta_admin on public.%I for insert to authenticated
         with check (public.sp_es_admin())', t);
    execute format(
      'create policy sp_edicion_admin on public.%I for update to authenticated
         using (public.sp_es_admin()) with check (public.sp_es_admin())', t);
    execute format(
      'create policy sp_baja_admin on public.%I for delete to authenticated
         using (public.sp_es_admin())', t);
    execute format('grant delete on public.%I to authenticated', t);
  end loop;
end $$;

-- 3.3 "PERFILES":
--   - Cada usuario lee su propio registro (necesario para cargar su sesión).
--   - Los administradores leen todos, EXCEPTO las cuentas Desarrollador, que
--     solo ve otro Desarrollador.
--   - Altas, cambios y bajas de perfiles: solo desde el servidor con
--     service_role (Administrar valida permisos y protege al Desarrollador),
--     por eso authenticated no tiene políticas de escritura.
create policy sp_lectura_propia on public."PERFILES"
  for select to authenticated
  using (id = auth.uid());

create policy sp_lectura_admin on public."PERFILES"
  for select to authenticated
  using (
    public.sp_es_admin()
    and (public.sp_es_desarrollador() or not public.sp_perfil_es_desarrollador(id))
  );

revoke insert, update on public."PERFILES" from authenticated;

-- 3.4 auditoria_eventos: lectura para administradores; inserción para
--     usuarios activos y solo a su nombre (el trigger sp_auditar inserta con
--     auth.uid()). Sin políticas UPDATE/DELETE.
create policy sp_lectura_admin on public.auditoria_eventos
  for select to authenticated
  using (public.sp_es_admin());

create policy sp_alta on public.auditoria_eventos
  for insert to authenticated
  with check (public.sp_usuario_activo() and (usuario_id is null or usuario_id = auth.uid()));

revoke update on public.auditoria_eventos from authenticated;


-- =============================================================================
-- 4. Sin borrado físico en tablas críticas (aplica a TODOS los roles,
--    incluidos service_role y el SQL Editor). Para "dar de baja" un registro
--    se usa su estatus (p. ej. cerrar la incidencia).
-- =============================================================================
create or replace function public.sp_prohibir_borrado()
returns trigger
language plpgsql
as $$
begin
  raise exception 'Operación no permitida: los registros de % no se pueden eliminar.', tg_table_name
    using errcode = '42501';
end;
$$;

do $$
declare
  t text;
begin
  foreach t in array array['INCIDENCIAS', 'SEGUIMIENTOS', 'MATERIAL', 'entregas_turno', 'auditoria_eventos'] loop
    continue when to_regclass(format('public.%I', t)) is null;
    execute format('drop trigger if exists trg_sin_borrado on public.%I', t);
    execute format(
      'create trigger trg_sin_borrado before delete on public.%I
         for each row execute function public.sp_prohibir_borrado()', t);
    execute format('drop trigger if exists trg_sin_truncate on public.%I', t);
    execute format(
      'create trigger trg_sin_truncate before truncate on public.%I
         for each statement execute function public.sp_prohibir_borrado()', t);
    execute format('revoke delete, truncate on public.%I from authenticated, anon', t);
  end loop;
end $$;


-- =============================================================================
-- 5. auditoria_eventos inmutable: solo INSERT y SELECT.
-- =============================================================================
create or replace function public.sp_auditoria_inmutable()
returns trigger
language plpgsql
as $$
begin
  raise exception 'Operación no permitida: el historial de cambios (auditoria_eventos) es de solo inserción.'
    using errcode = '42501';
end;
$$;

drop trigger if exists trg_auditoria_inmutable on public.auditoria_eventos;
create trigger trg_auditoria_inmutable
  before update on public.auditoria_eventos
  for each row execute function public.sp_auditoria_inmutable();

revoke update, delete, truncate on public.auditoria_eventos from anon, authenticated, service_role;
grant select, insert on public.auditoria_eventos to authenticated, service_role;

-- Secuencias de identidad necesarias para insertar.
grant usage, select on all sequences in schema public to authenticated, service_role;
revoke all on all sequences in schema public from anon;

commit;


-- =============================================================================
-- 6. Verificación (solo lectura). Revisa el resultado después de ejecutar.
-- =============================================================================

-- 6.1 RLS activo (rowsecurity = true en todas).
select tablename, rowsecurity
from pg_tables
where schemaname = 'public'
  and tablename in ('INCIDENCIAS', 'SEGUIMIENTOS', 'MATERIAL', 'OPERADORES', 'PERFILES',
                    'cat_opciones', 'cat_tipos_incidencia', 'viajes', 'bitacora_eventos',
                    'entregas_turno', 'auditoria_eventos')
order by tablename;

-- 6.2 Políticas vigentes (ninguna FOR DELETE en tablas operativas ni en auditoría).
select tablename, policyname, cmd, roles
from pg_policies
where schemaname = 'public'
order by tablename, cmd, policyname;

-- 6.3 Triggers de protección.
select event_object_table as tabla, trigger_name, action_timing, event_manipulation
from information_schema.triggers
where trigger_schema = 'public'
  and trigger_name in ('trg_sin_borrado', 'trg_auditoria_inmutable')
order by tabla, trigger_name;
