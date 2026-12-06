-- INC 08 - Perfiles de los cuatro usuarios
-- Requiere que las cuentas existan en Authentication -> Users de ESTE proyecto.
-- Los UUID se copian solos desde auth.users. Se puede repetir.
reset role;

alter table public.perfiles add column if not exists usuario text;

insert into public.perfiles (id, nombre, email, rol, region, regiones, activo)
select u.id,
       coalesce(nullif(split_part(coalesce(u.email,'usuario'), '@', 1), ''), 'Usuario'),
       u.email, 'jefe', 'Todas', array['Todas'], false
from auth.users u
where not exists (select 1 from public.perfiles p where p.id = u.id);

with datos(email, nombre, usuario, rol, pe, pr, pa) as (
  values
    ('coordinador@yaircortes.com',      'Yair Cortes',      'YAIRCO',     'coordinador',   true,  false, false),
    ('coordinador@josecedillo.com',     'Jose Cedillo',     'CEDJOSE',    'coordinador',   true,  false, false),
    ('coordinador@gilbertomonreal.com', 'Gilberto Monreal', 'GILMONREAL', 'jefe',          false, false, false),
    ('desarrollador@melanyortega.com',  'Melany Ortega',    'MELORTEGA',  'desarrollador', true,  true,  true)
)
update public.perfiles p
set nombre = d.nombre,
    usuario = d.usuario,
    email = d.email,
    rol = d.rol,
    region = 'Todas',
    regiones = array['Todas'],
    activo = true,
    puede_editar = d.pe,
    puede_respaldar = d.pr,
    puede_administrar = d.pa
from datos d
join auth.users u on lower(u.email) = d.email
where p.id = u.id;

select usuario, nombre, email, rol, activo,
       puede_editar, puede_respaldar, puede_administrar
from public.perfiles
order by nombre;

select d.email,
       exists (select 1 from auth.users u where lower(u.email) = d.email) as cuenta_auth,
       exists (select 1 from public.perfiles p where lower(p.email) = d.email) as perfil
from (values
  ('coordinador@yaircortes.com'),
  ('coordinador@josecedillo.com'),
  ('coordinador@gilbertomonreal.com'),
  ('desarrollador@melanyortega.com')
) as d(email)
order by d.email;
