-- PASO 14 de 14 - Igualar permisos de Gerencia y Coordinacion
-- Pegar en un New query vacio y dar Run. Se puede repetir sin borrar datos.
reset role;

create or replace function public.es_rol(p_rol text) returns boolean language sql stable security definer set search_path = public as $$ select public.es_activo(); $$;

alter table public.perfiles drop constraint if exists perfiles_rol_check;

alter table public.perfiles add constraint perfiles_rol_check check (rol in ('coordinador','gerencia'));

update public.perfiles set rol = 'coordinador' where rol = 'supervisor';

grant execute on function public.es_rol(text) to authenticated;
