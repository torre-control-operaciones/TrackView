-- INC 02 - Inicio de sesion con usuario (no con correo)
-- Resuelve el correo interno de Supabase Auth a partir del usuario. Se puede repetir.
reset role;

alter table public.perfiles add column if not exists usuario text;

do $$
begin
  execute 'create unique index if not exists perfiles_usuario_uidx
             on public.perfiles (lower(usuario))';
exception when unique_violation then
  raise notice 'Hay usuarios repetidos. Corrige la columna usuario y vuelve a correr este paso.';
end $$;

create or replace function public.correo_para_usuario(p_usuario text)
returns text language sql stable security definer set search_path = public as $$
  select email from public.perfiles
   where lower(usuario) = lower(btrim(p_usuario))
     and activo = true
   limit 1;
$$;

grant execute on function public.correo_para_usuario(text) to anon, authenticated;

select usuario, nombre, email, rol, activo
from public.perfiles
order by nombre;
