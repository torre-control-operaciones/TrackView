-- =============================================================================
-- SEGURIDAD PATRIMONIAL · Inicio de sesión con public.perfiles
-- Proyecto Supabase: supabaseOperacion (donde están auth.users y public.perfiles)
--
-- Qué hace (NO borra ni modifica usuarios ni perfiles):
--   1. Apunta las funciones de permisos sp_usuario_activo() y sp_es_admin()
--      a public.perfiles (antes buscaban la tabla "PERFILES").
--   2. Permite que cada usuario con sesión lea SU PROPIO perfil (solo si la
--      tabla tiene RLS activo; agrega una política, no quita ninguna).
--   3. Muestra qué usuarios pueden iniciar sesión.
--
-- Cómo ejecutarlo: Supabase -> proyecto de Operación -> SQL Editor -> pegar
-- todo -> Run. Una sola transacción; se puede repetir.
-- =============================================================================

begin;

do $$
begin
  if to_regclass('public.perfiles') is null then
    raise exception 'No existe public.perfiles en este proyecto. ¿Es el proyecto de Operación? (no se aplicó ningún cambio)';
  end if;
end $$;

-- 1. Funciones de permisos (usadas por las políticas RLS de viajes,
--    bitacora_eventos, entregas_turno y auditoria_eventos).
create or replace function public.sp_usuario_activo()
returns boolean language sql stable security definer set search_path = public as
'select exists (select 1 from public.perfiles p where p.id = auth.uid() and p.activo is true)';

create or replace function public.sp_es_admin()
returns boolean language sql stable security definer set search_path = public as
'select exists (select 1 from public.perfiles p where p.id = auth.uid() and p.activo is true and p.puede_administrar is true)';

revoke all on function public.sp_usuario_activo() from public, anon;
revoke all on function public.sp_es_admin()       from public, anon;
grant execute on function public.sp_usuario_activo() to authenticated, service_role;
grant execute on function public.sp_es_admin()       to authenticated, service_role;

-- 2. Lectura del propio perfil con la sesión del usuario.
grant select on public.perfiles to authenticated;
do $$
begin
  if (select relrowsecurity from pg_class where oid = 'public.perfiles'::regclass) then
    drop policy if exists sp_perfil_propio on public.perfiles;
    create policy sp_perfil_propio on public.perfiles
      for select to authenticated using (id = auth.uid());
  end if;
end $$;

-- 3. Verificación: quién puede entrar a la plataforma.
select p.usuario,
       p.nombre,
       p.rol,
       p.activo,
       u.id is not null                  as cuenta_auth,
       u.email_confirmed_at is not null  as correo_confirmado,
       (p.activo is true and u.id is not null and u.email_confirmed_at is not null
        and coalesce(trim(p.usuario), '') <> '') as puede_entrar
from public.perfiles p
left join auth.users u on u.id = p.id
order by p.nombre;

commit;
