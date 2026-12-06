-- PASO 03 - Catalogo unico de tipos de incidencia
-- La app captura y muestra este catalogo. Se puede repetir.
reset role;

create table if not exists public.cat_tipos_incidencia (
  codigo text primary key,
  descripcion text not null,
  critica boolean not null default false
);

alter table public.cat_tipos_incidencia
  add column if not exists critica boolean not null default false;

create unique index if not exists cat_tipos_incidencia_codigo_uidx
  on public.cat_tipos_incidencia (codigo);

insert into public.cat_tipos_incidencia (codigo, descripcion, critica)
select v.codigo, v.descripcion, v.critica
from (values
  ('percance','Percance',true),
  ('robo_consumado','Robo consumado',true),
  ('robo_parcial','Robo parcial',true),
  ('robo_frustrado','Robo Frustrado',true),
  ('cristalazo','Cristalazo',false),
  ('volcadura','Volcadura',true),
  ('vandalismo','Vandalismo',false),
  ('camara_tapada','Cám. tapada',false),
  ('parada_no_autorizada','Parada no autorizada',true),
  ('desvio','Desvío',false),
  ('siniestro_con_costo','Siniestro con costo',true)
) as v(codigo, descripcion, critica)
where not exists (
  select 1 from public.cat_tipos_incidencia c where c.codigo = v.codigo
);

select codigo, descripcion, critica
from public.cat_tipos_incidencia
order by descripcion;
