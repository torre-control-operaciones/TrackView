-- PASO 52 - Catalogo de tipos de incidencia editable desde la app
-- Da lectura a usuarios activos y alta/edicion/baja solo al administrador.
-- No borra datos. Se puede repetir.
reset role;

alter table public.cat_tipos_incidencia
  add column if not exists critica boolean not null default false;

create unique index if not exists cat_tipos_incidencia_codigo_uidx
  on public.cat_tipos_incidencia (codigo);

alter table public.cat_tipos_incidencia enable row level security;

drop policy if exists "tipos leen" on public.cat_tipos_incidencia;
create policy "tipos leen" on public.cat_tipos_incidencia
  for select to authenticated using (public.es_activo());

drop policy if exists "tipos admin escribe" on public.cat_tipos_incidencia;
create policy "tipos admin escribe" on public.cat_tipos_incidencia
  for all to authenticated
  using (public.es_admin()) with check (public.es_admin());

grant usage on schema public to authenticated;
grant select, insert, update, delete on public.cat_tipos_incidencia to authenticated;

insert into public.cat_tipos_incidencia (codigo, descripcion, critica) values
  ('percance','Percance',true),
  ('robo_consumado','Robo consumado',true),
  ('robo_parcial','Robo parcial',true),
  ('robo_frustrado','Robo Frustrado',true),
  ('cristalazo','Cristalazo',false),
  ('volcadura','Volcadura',true),
  ('vandalismo','Vandalismo',false)
on conflict (codigo) do nothing;

select codigo, descripcion, critica
from public.cat_tipos_incidencia order by descripcion;
