-- PASO 17 - Inicio de sesion con usuario (no con correo)
-- Agrega usuario a perfiles, lo genera desde el nombre y resuelve el correo
-- interno de Supabase Auth. Se puede repetir.
reset role;

alter table public.perfiles add column if not exists usuario text;

update public.perfiles p
   set email = u.email
from auth.users u
where u.id = p.id
  and (p.email is null or btrim(p.email) = '');

with base as (
  select id,
         coalesce(nullif(trim(both '.' from regexp_replace(
           translate(lower(btrim(nombre)), 'áéíóúüñ', 'aeiouun'),
           '[^a-z0-9]+', '.', 'g')), ''), 'usuario') as slug
  from public.perfiles
  where usuario is null or btrim(usuario) = ''
), num as (
  select id, slug, row_number() over (partition by slug order by id) as n
  from base
)
update public.perfiles p
   set usuario = case when num.n = 1 then num.slug else num.slug || num.n::text end
from num
where p.id = num.id;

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

select usuario, nombre, email, rol, activo,
       puede_editar, puede_respaldar, puede_administrar
from public.perfiles order by nombre;
