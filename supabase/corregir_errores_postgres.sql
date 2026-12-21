-- =============================================================================
-- SEGURIDAD PATRIMONIAL · Corrección de errores recurrentes en Postgres
-- Proyecto Supabase: supabaseOperacion (NEXT_PUBLIC_SUPABASE_URL)
--
-- Diagnóstico (revisado contra la base real el 2026-12-21):
--   1. public.correo_para_usuario(p_usuario) sigue leyendo public.perfiles
--      (minúsculas), que ya no existe:
--        ERROR 42P01: relation "public.perfiles" does not exist
--      corregir_funciones_perfiles.sql arregló es_activo/es_admin/puede_editar,
--      pero no esta función.
--   2. seguridad_p1.sql NUNCA se aplicó en este proyecto (no existen
--      sp_puede_editar, sp_es_desarrollador ni sp_perfil_es_desarrollador):
--      "PERFILES" conserva sus políticas anteriores. Una política sobre
--      "PERFILES" que consulta la propia tabla "PERFILES" provoca en CADA
--      lectura con la sesión del usuario:
--        ERROR 42P17: infinite recursion detected in policy for relation "PERFILES"
--      La app lo ocultaba (reintentaba con service_role), por eso no se veía
--      en pantalla pero llenaba el log en cada carga de página.
--
-- Qué hace (sin borrar datos, sin desactivar RLS):
--   A. Reescribe cualquier función de public que lea public.perfiles para que
--      lea public."PERFILES" (misma firma, mismo cuerpo, mismos permisos).
--   B. Sustituye SOLO las políticas de "PERFILES" que se consultan a sí mismas
--      por las equivalentes sin recursión:
--        - cada usuario lee su propio registro (id = auth.uid());
--        - los administradores leen todos (public.sp_es_admin(), security
--          definer, que no pasa por la RLS de "PERFILES").
--      Escritura en "PERFILES": sigue solo por service_role (Administrar).
--   C. Asegura las columnas recientes con ADD COLUMN IF NOT EXISTS.
--   D. Verificación final (solo lectura).
--
-- Cómo ejecutarlo: Supabase -> proyecto de Operación -> SQL Editor -> pegar
-- todo -> Run. Una sola transacción e idempotente (se puede repetir).
-- =============================================================================

begin;

-- -----------------------------------------------------------------------------
-- A. Funciones que aún leen public.perfiles (minúsculas)
-- -----------------------------------------------------------------------------
do $$
declare
  f record;
  def text;
begin
  for f in
    select p.oid, p.oid::regprocedure as firma
    from pg_proc p
    join pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'public'
      and p.prokind = 'f'
      and p.prosrc ~ '(^|[^"A-Za-z0-9_])perfiles([^A-Za-z0-9_]|$)'
  loop
    def := pg_get_functiondef(f.oid);
    -- public.perfiles / perfiles -> public."PERFILES" (no toca "PERFILES" ya citado).
    def := regexp_replace(def, '(^|[^"A-Za-z0-9_.])(public\.)?perfiles(?![A-Za-z0-9_"])', '\1public."PERFILES"', 'g');
    execute def;  -- create or replace: conserva firma, dueño y permisos
    raise notice 'Función corregida: %', f.firma;
  end loop;
end $$;

-- -----------------------------------------------------------------------------
-- B. Políticas recursivas de "PERFILES"
-- -----------------------------------------------------------------------------
do $$
declare
  p record;
  quitadas int := 0;
begin
  if to_regclass('public."PERFILES"') is null then
    raise notice 'No existe public."PERFILES"; se omite.';
    return;
  end if;

  -- sp_es_admin() ya existe en este proyecto (limpieza_y_migracion_p1.sql);
  -- se crea solo si faltara, con la misma definición (security definer).
  if to_regprocedure('public.sp_es_admin()') is null then
    execute $f$
      create function public.sp_es_admin()
      returns boolean language sql stable security definer set search_path = public as
      'select exists (select 1 from public."PERFILES" p where p.id = auth.uid() and p.activo is true and p.puede_administrar is true)'
    $f$;
    revoke all on function public.sp_es_admin() from public, anon;
    grant execute on function public.sp_es_admin() to authenticated, service_role;
  end if;

  for p in
    select policyname, cmd
    from pg_policies
    where schemaname = 'public' and tablename = 'PERFILES'
      and (coalesce(qual, '') ~* 'perfiles' or coalesce(with_check, '') ~* 'perfiles')
  loop
    if p.cmd in ('SELECT', 'ALL') then
      execute format('drop policy %I on public."PERFILES"', p.policyname);
      quitadas := quitadas + 1;
      raise notice 'Política recursiva retirada de "PERFILES": % (%)', p.policyname, p.cmd;
    else
      raise warning 'Política % (%) de "PERFILES" consulta la propia tabla; revísala (solo afecta escrituras con sesión).', p.policyname, p.cmd;
    end if;
  end loop;

  alter table public."PERFILES" enable row level security;

  if not exists (select 1 from pg_policies where schemaname = 'public' and tablename = 'PERFILES' and policyname = 'sp_lectura_propia') then
    create policy sp_lectura_propia on public."PERFILES"
      for select to authenticated
      using (id = auth.uid());
  end if;

  if not exists (select 1 from pg_policies where schemaname = 'public' and tablename = 'PERFILES' and policyname = 'sp_lectura_admin') then
    create policy sp_lectura_admin on public."PERFILES"
      for select to authenticated
      using (public.sp_es_admin());
  end if;

  raise notice 'Políticas recursivas retiradas: %', quitadas;
end $$;

-- -----------------------------------------------------------------------------
-- C. Columnas de fases recientes (no hace nada si ya existen)
-- -----------------------------------------------------------------------------
alter table public."PERFILES"
  add column if not exists secciones text[],
  add column if not exists areas_incidencias text[] default array['Todas'];

alter table public."INCIDENCIAS"
  add column if not exists estado_operativo text,
  add column if not exists transferida_en   timestamptz,
  add column if not exists atendida_area_en timestamptz;

alter table public.cat_tipos_incidencia
  add column if not exists tiempo_seguimiento_minutos  integer not null default 60,
  add column if not exists transferencia_automatica    boolean not null default false,
  add column if not exists area_transferencia_auto     text,
  add column if not exists meta_respuesta_area_minutos integer;

alter table public.cat_opciones
  add column if not exists tipo_codigo text,
  add column if not exists activo      boolean not null default true,
  add column if not exists orden       integer not null default 0;

-- PostgREST: recarga el esquema para reconocer columnas y funciones nuevas.
notify pgrst, 'reload schema';

commit;

-- -----------------------------------------------------------------------------
-- D. Verificación (solo lectura)
-- -----------------------------------------------------------------------------
-- Políticas vigentes de "PERFILES": ninguna debe mencionar PERFILES en su expresión.
select policyname, cmd, roles, qual, with_check
from pg_policies
where schemaname = 'public' and tablename = 'PERFILES'
order by policyname;

-- Funciones que aún mencionen perfiles en minúsculas: debe salir vacío.
select p.oid::regprocedure as funcion
from pg_proc p
join pg_namespace n on n.oid = p.pronamespace
where n.nspname = 'public'
  and p.prosrc ~ '(^|[^"A-Za-z0-9_])perfiles([^A-Za-z0-9_]|$)';
