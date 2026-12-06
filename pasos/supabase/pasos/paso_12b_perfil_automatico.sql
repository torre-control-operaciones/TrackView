-- PASO 12B - Perfil automatico para cada usuario de Supabase Auth
-- Crea el perfil si falta; no duplica filas. Los perfiles nuevos quedan
-- inactivos hasta que el administrador los active. Se puede repetir.
reset role;

alter table public.perfiles add column if not exists usuario text;

insert into public.perfiles (id, nombre, usuario, email, rol, region, regiones, activo)
select u.id,
       coalesce(nullif(split_part(coalesce(u.email,'usuario'), '@', 1), ''), 'Usuario'),
       lower(coalesce(nullif(split_part(coalesce(u.email,'usuario'), '@', 1), ''), 'usuario')),
       u.email,
       'jefe', 'Todas', array['Todas'], false
from auth.users u
where not exists (select 1 from public.perfiles p where p.id = u.id);

update public.perfiles p
   set email = u.email
from auth.users u
where u.id = p.id
  and (p.email is null or btrim(p.email) = '');

create or replace function public.crear_perfil_nuevo()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  insert into public.perfiles (id, nombre, usuario, email, rol, region, regiones, activo)
  values (
    new.id,
    coalesce(nullif(split_part(coalesce(new.email,'usuario'), '@', 1), ''), 'Usuario'),
    lower(coalesce(nullif(split_part(coalesce(new.email,'usuario'), '@', 1), ''), 'usuario')),
    new.email,
    'jefe', 'Todas', array['Todas'], false
  )
  on conflict (id) do nothing;
  return new;
end $$;

do $$
begin
  drop trigger if exists on_auth_user_created on auth.users;
  create trigger on_auth_user_created
    after insert on auth.users
    for each row execute function public.crear_perfil_nuevo();
exception when insufficient_privilege then
  raise notice 'Sin permiso para el trigger en auth.users. Crea los perfiles a mano en Table Editor.';
end $$;

select u.email, p.usuario, p.nombre, p.rol, p.activo
from auth.users u left join public.perfiles p on p.id = u.id
order by u.email;
