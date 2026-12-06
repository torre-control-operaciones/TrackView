-- PASO 27 - Diagnostico de lectura. NO requiere pegar UUID.
reset role;

grant usage on schema public to authenticated;
grant select on all tables in schema public to authenticated;

select set_config('request.jwt.claim.sub',
  coalesce((select id::text from auth.users where email like 'gerencia%' order by email limit 1),
           (select id::text from auth.users order by email limit 1)),
  false) as uuid_usado;

select public.es_activo() as perfil_activo;

set role authenticated;
select count(*) as unidades_que_ve_la_app from public.unidades;
reset role;

select u.email, (p.id is not null) as tiene_perfil, p.rol, p.activo
from auth.users u left join public.perfiles p on p.id = u.id
order by u.email;
