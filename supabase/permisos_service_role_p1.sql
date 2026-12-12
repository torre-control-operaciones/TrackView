-- =============================================================================
-- SEGURIDAD PATRIMONIAL · Restituye los permisos de service_role
-- Proyecto Supabase: supabaseOperacion
--
-- Síntoma: el inicio de sesión muestra "código LECTURA" (Supabase responde
-- 42501 permission denied for table PERFILES) aunque usuario y contraseña
-- sean correctos. El rol service_role, que usa el servidor de Next.js, había
-- perdido los permisos que Supabase le da por defecto sobre el esquema public.
--
-- Qué hace: SOLO concede permisos a service_role (la llave secreta del
-- servidor, que nunca llega al navegador). No toca anon ni authenticated,
-- no cambia políticas RLS y no borra ni modifica datos.
--
-- Cómo ejecutarlo: Supabase -> proyecto de Operación -> SQL Editor -> pegar
-- todo -> Run. Se puede repetir.
-- =============================================================================

begin;

grant usage on schema public to service_role;
grant all on all tables    in schema public to service_role;
grant all on all sequences in schema public to service_role;
grant execute on all functions in schema public to service_role;

-- Tablas, secuencias y funciones que se creen después.
alter default privileges in schema public grant all on tables    to service_role;
alter default privileges in schema public grant all on sequences to service_role;
alter default privileges in schema public grant execute on functions to service_role;

-- Verificación: debe decir true en todas las filas.
select c.relname as tabla,
       has_table_privilege('service_role', c.oid, 'select') as service_role_lee
from pg_class c
join pg_namespace n on n.oid = c.relnamespace
where n.nspname = 'public' and c.relkind in ('r', 'p', 'v')
order by c.relname;

commit;
