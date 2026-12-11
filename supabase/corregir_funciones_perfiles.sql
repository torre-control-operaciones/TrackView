-- =============================================================================
-- SEGURIDAD PATRIMONIAL · Corrección de funciones de permisos
-- Proyecto Supabase: supabaseOperacion (NEXT_PUBLIC_SUPABASE_URL)
--
-- Problema:
--   Las funciones public.es_activo(), public.es_admin() y public.puede_editar()
--   consultan la tabla public.perfiles (minúsculas), que ya no existe: la tabla
--   real es public."PERFILES". Las políticas RLS de INCIDENCIAS (y demás tablas
--   que las usen) llaman a estas funciones, así que cualquier lectura con la
--   sesión del usuario falla con:
--     relation "public.perfiles" does not exist
--   Por eso Centro de control, Entrega de turno y Bitácoras no muestran nada.
--
-- Solución:
--   Se redefinen las tres funciones apuntando a public."PERFILES". Se conserva
--   el nombre, la firma (sin argumentos) y los permisos existentes, por lo que
--   las políticas RLS que ya las usan siguen funcionando sin cambios.
--
-- Cómo ejecutarlo: Supabase -> proyecto de Operación -> SQL Editor -> pegar todo
-- -> Run. Una sola transacción e idempotente.
-- =============================================================================

begin;

create or replace function public.es_activo()
returns boolean
language sql stable security definer
set search_path = public
as $$
  select exists (
    select 1 from public."PERFILES" p
    where p.id = auth.uid() and p.activo is true
  );
$$;

create or replace function public.es_admin()
returns boolean
language sql stable security definer
set search_path = public
as $$
  select exists (
    select 1 from public."PERFILES" p
    where p.id = auth.uid() and p.activo is true and p.puede_administrar is true
  );
$$;

create or replace function public.puede_editar()
returns boolean
language sql stable security definer
set search_path = public
as $$
  select exists (
    select 1 from public."PERFILES" p
    where p.id = auth.uid() and p.activo is true
      and (p.puede_editar is true or p.puede_administrar is true)
  );
$$;

revoke all on function public.es_activo()    from public, anon;
revoke all on function public.es_admin()     from public, anon;
revoke all on function public.puede_editar() from public, anon;
grant execute on function public.es_activo()    to authenticated, service_role;
grant execute on function public.es_admin()     to authenticated, service_role;
grant execute on function public.puede_editar() to authenticated, service_role;

-- Verificación: no debe quedar ninguna función del esquema public que siga
-- leyendo public.perfiles en minúsculas.
do $$
declare
  restantes text;
begin
  select string_agg(p.proname, ', ')
    into restantes
  from pg_proc p
  join pg_namespace n on n.oid = p.pronamespace
  where n.nspname = 'public'
    and p.prosrc ~* '(public\.)?\mperfiles\M'
    and p.prosrc !~ '"PERFILES"';
  if restantes is not null then
    raise warning 'Funciones que aún mencionan public.perfiles: %', restantes;
  end if;
end $$;

commit;
