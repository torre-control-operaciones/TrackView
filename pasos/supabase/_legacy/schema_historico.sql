-- >>> INICIO DEL ARCHIVO COMPLETO (v4) <<<
-- SISTEMA DE SEGUIMIENTO · SEGURIDAD PATRIMONIAL
-- Script único para pegar en Supabase SQL Editor.
-- Solo datos de demostración (NO datos reales). Plan gratuito.
-- Si la primera línea que ves en el editor NO es esta, copiaste solo un fragmento.
-- Usa el botón "Raw"/"Descargar" del archivo, no seleccionar texto con el ratón.
-- ============================================================================

-- ---------- 0. REINICIO SEGURO (permite volver a pegar el script) ----------
-- Solo elimina objetos creados por este script. No toca auth.users ni otros esquemas.
-- IF EXISTS solo cubre el trigger: la tabla debe existir. Por eso se comprueba to_regclass.
drop trigger if exists on_auth_user_created on auth.users;
do $$
begin
  if to_regclass('public.incidencias') is not null then
    drop trigger if exists trg_auditoria_incidencias on public.incidencias;
  end if;
  if to_regclass('public.seguimientos') is not null then
    drop trigger if exists trg_auditoria_seguimientos on public.seguimientos;
  end if;
end $$;

drop view if exists public.v_calificacion_proveedor;
drop view if exists public.v_scorecard_90;
drop view if exists public.v_incidencias_por_tipo;

drop table if exists public.auditoria cascade;
drop table if exists public.evaluacion_proveedor cascade;
drop table if exists public.cat_parametros cascade;
drop table if exists public.cat_corredores cascade;
drop table if exists public.cat_tipos_incidencia cascade;
drop table if exists public.prestamos_material cascade;
drop table if exists public.material cascade;
drop table if exists public.alertas_proveedor cascade;
drop table if exists public.seguimientos cascade;
drop table if exists public.incidencias cascade;
drop table if exists public.eventos_velocidad cascade;
drop table if exists public.camaras cascade;
drop table if exists public.unidades cascade;
drop table if exists public.operadores cascade;
drop table if exists public.perfiles cascade;

drop policy if exists "fotos leen activos" on storage.objects;
drop policy if exists "fotos sube supervisor" on storage.objects;
drop policy if exists "fotos actualiza supervisor" on storage.objects;
delete from storage.objects where bucket_id = 'fotos-unidades';
delete from storage.buckets where id = 'fotos-unidades';

-- ---------- 1. TABLAS ----------
create table public.perfiles (
  id uuid primary key references auth.users(id) on delete cascade,
  nombre text not null,
  rol text not null check (rol in ('coordinador','supervisor','gerencia')),
  region text not null default 'Todas',
  activo boolean not null default true,
  creado_en timestamptz not null default now()
);

-- ---------- 1b. FUNCIONES DE SEGURIDAD (security definer, evitan recursión RLS) ----------
create or replace function public.es_activo()
returns boolean language sql stable security definer set search_path = public as $$
  select exists (
    select 1 from public.perfiles p
    where p.id = auth.uid() and p.activo = true
  );
$$;

create or replace function public.es_rol(p_rol text)
returns boolean language sql stable security definer set search_path = public as $$
  select exists (
    select 1 from public.perfiles p
    where p.id = auth.uid() and p.activo = true and p.rol = p_rol
  );
$$;

grant execute on function public.es_activo() to authenticated;
grant execute on function public.es_rol(text) to authenticated;

create table public.operadores (
  id text primary key,
  nombre text not null,
  unidad text,
  semaforo text not null default 'verde' check (semaforo in ('verde','amarillo','rojo')),
  puntaje integer not null default 100,
  incidencias_mes integer not null default 0,
  ultima_incidencia date,
  abiertas integer not null default 0,
  material text not null default 'Al corriente',
  telefono text,
  contacto text,
  parentesco text,
  base text,
  creado_en timestamptz not null default now(),
  creado_por uuid default auth.uid()
);

create table public.unidades (
  id_eco text primary key,
  proveedor text,
  marca text,
  modelo text,
  n_serie text,
  n_motor text,
  placas text,
  poliza text,
  vigencia date,
  ae text,
  servidor_gps text,
  estatus text not null default 'Activa',
  foto text,
  creado_en timestamptz not null default now(),
  creado_por uuid default auth.uid()
);

create table public.camaras (
  id uuid primary key default gen_random_uuid(),
  id_eco text not null unique references public.unidades(id_eco),
  operador text,
  region text not null default 'Todas',
  visibilidad_s40 text,
  visibilidad_s41 text,
  visibilidad_s42 text,
  visibilidad_s43 text,
  visibilidad_s44 text,
  visibilidad_s45 text,
  visibilidad_s46 text,
  porcentaje numeric not null default 0,
  creado_en timestamptz not null default now(),
  creado_por uuid default auth.uid()
);

create table public.eventos_velocidad (
  id uuid primary key default gen_random_uuid(),
  id_externo text unique,
  id_operador text references public.operadores(id),
  operador text,
  unidad text,
  region text not null default 'Todas',
  fecha timestamptz not null default now(),
  tipo text,
  velocidad_max numeric,
  lat double precision,
  lng double precision,
  creado_en timestamptz not null default now(),
  creado_por uuid default auth.uid()
);

create table public.incidencias (
  id uuid primary key default gen_random_uuid(),
  id_externo text unique,
  id_operador text references public.operadores(id),
  operador text,
  unidad text,
  fecha timestamptz not null default now(),
  tipo text not null,
  corredor text,
  region text,
  lat double precision,
  lng double precision,
  estatus text not null default 'abierta' check (estatus in ('abierta','cerrada','cancelada')),
  causa_raiz text not null default '',
  accion_correctiva text not null default '',
  validacion_supervisor text not null default '',
  motivo_cancelacion text not null default '',
  creado_en timestamptz not null default now(),
  creado_por uuid default auth.uid(),
  actualizado_en timestamptz,
  actualizado_por uuid
);

create table public.seguimientos (
  id uuid primary key default gen_random_uuid(),
  id_incidencia uuid not null references public.incidencias(id),
  fecha_hora timestamptz not null default now(),
  coordinador text,
  canal text,
  contesto boolean not null default false,
  version_operador text not null default '',
  paso_protocolo text,
  cumple boolean not null default false,
  validacion text not null check (validacion in ('coincide','no_coincide','no_verificable')),
  siguiente_paso text,
  responsable text,
  fecha_limite timestamptz,
  creado_en timestamptz not null default now(),
  creado_por uuid default auth.uid()
);

create table public.alertas_proveedor (
  id uuid primary key default gen_random_uuid(),
  id_externo text unique,
  id_incidencia uuid references public.incidencias(id),
  fecha timestamptz not null default now(),
  tipo text,
  descripcion text,
  precision_txt text,
  creado_en timestamptz not null default now(),
  creado_por uuid default auth.uid()
);

create table public.material (
  id text primary key,
  descripcion text not null,
  estatus text not null default 'Disponible',
  creado_en timestamptz not null default now(),
  creado_por uuid default auth.uid()
);

create table public.prestamos_material (
  id uuid primary key default gen_random_uuid(),
  id_operador text references public.operadores(id),
  id_material text references public.material(id),
  entrega date,
  compromiso date,
  devolucion date,
  estatus text not null default 'Pendiente',
  creado_en timestamptz not null default now(),
  creado_por uuid default auth.uid()
);

create table public.cat_tipos_incidencia (
  codigo text primary key,
  descripcion text not null,
  critica boolean not null default false
);

create table public.cat_corredores (
  codigo text primary key,
  descripcion text not null,
  region text
);

create table public.cat_parametros (
  codigo text primary key,
  descripcion text not null,
  formula text not null,
  fuente text not null,
  meta numeric not null,
  peso numeric not null
);

create table public.evaluacion_proveedor (
  id uuid primary key default gen_random_uuid(),
  mes date not null,
  region text not null default 'Todas',
  parametro_codigo text not null references public.cat_parametros(codigo),
  resultado numeric not null,
  creado_en timestamptz not null default now(),
  creado_por uuid default auth.uid(),
  unique (mes, region, parametro_codigo)
);

create table public.auditoria (
  id bigint generated always as identity primary key,
  tabla text not null,
  accion text not null,
  registro_id text not null,
  actor uuid,
  detalle jsonb,
  creado_en timestamptz not null default now()
);

-- ---------- 2. ÍNDICES ----------
create index idx_camaras_eco on public.camaras(id_eco);
create index idx_camaras_region on public.camaras(region);
create index idx_velocidad_fecha on public.eventos_velocidad(fecha desc);
create index idx_velocidad_operador on public.eventos_velocidad(id_operador);
create index idx_velocidad_region on public.eventos_velocidad(region);
create index idx_evaluacion_region on public.evaluacion_proveedor(region);
create index idx_incidencias_fecha on public.incidencias(fecha desc);
create index idx_incidencias_operador on public.incidencias(id_operador);
create index idx_incidencias_tipo on public.incidencias(tipo);
create index idx_incidencias_estatus on public.incidencias(estatus);
create index idx_incidencias_externo on public.incidencias(id_externo);
create index idx_seguimientos_incidencia on public.seguimientos(id_incidencia);
create index idx_seguimientos_fecha on public.seguimientos(fecha_hora desc);
create index idx_perfiles_activo on public.perfiles(activo);
create index idx_evaluacion_mes on public.evaluacion_proveedor(mes);

-- ---------- 3. AUDITORÍA (solo agregar) ----------
create or replace function public.auditar_cambio()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  insert into public.auditoria(tabla, accion, registro_id, actor, detalle)
  values (
    tg_table_name,
    tg_op,
    coalesce(new.id::text, old.id::text),
    auth.uid(),
    jsonb_build_object('nuevo', to_jsonb(new), 'anterior', case when tg_op = 'UPDATE' then to_jsonb(old) else null end)
  );
  return new;
end;
$$;

create trigger trg_auditoria_incidencias
after insert or update on public.incidencias
for each row execute function public.auditar_cambio();

create trigger trg_auditoria_seguimientos
after insert on public.seguimientos
for each row execute function public.auditar_cambio();

-- ---------- 4. PERFIL AUTOMÁTICO AL CREAR USUARIO EN AUTH ----------
create or replace function public.handle_new_user()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  insert into public.perfiles(id, nombre, rol, region, activo)
  values (
    new.id,
    coalesce(new.raw_user_meta_data->>'nombre', split_part(coalesce(new.email,'usuario'), '@', 1)),
    'coordinador',
    'Todas',
    true
  )
  on conflict (id) do nothing;
  return new;
end;
$$;

create trigger on_auth_user_created
after insert on auth.users
for each row execute function public.handle_new_user();

-- ---------- 5. RLS: activar en TODAS las tablas ----------
alter table public.perfiles enable row level security;
alter table public.operadores enable row level security;
alter table public.unidades enable row level security;
alter table public.camaras enable row level security;
alter table public.eventos_velocidad enable row level security;
alter table public.incidencias enable row level security;
alter table public.seguimientos enable row level security;
alter table public.alertas_proveedor enable row level security;
alter table public.material enable row level security;
alter table public.prestamos_material enable row level security;
alter table public.cat_tipos_incidencia enable row level security;
alter table public.cat_corredores enable row level security;
alter table public.cat_parametros enable row level security;
alter table public.evaluacion_proveedor enable row level security;
alter table public.auditoria enable row level security;

-- Sin políticas para anon: cualquier acceso anónimo queda denegado.

-- perfiles
create policy "perfil propio" on public.perfiles for select to authenticated
  using (id = auth.uid());
create policy "perfiles supervisor" on public.perfiles for select to authenticated
  using (public.es_rol('supervisor'));
create policy "perfiles actualiza supervisor" on public.perfiles for update to authenticated
  using (public.es_rol('supervisor')) with check (public.es_rol('supervisor'));

-- lectura general para usuarios activos
create policy "operadores leen" on public.operadores for select to authenticated using (public.es_activo());
create policy "unidades leen" on public.unidades for select to authenticated using (public.es_activo());
create policy "camaras leen" on public.camaras for select to authenticated using (public.es_activo());
create policy "velocidad leen" on public.eventos_velocidad for select to authenticated using (public.es_activo());
create policy "incidencias leen" on public.incidencias for select to authenticated using (public.es_activo());
create policy "seguimientos leen" on public.seguimientos for select to authenticated using (public.es_activo());
create policy "alertas leen" on public.alertas_proveedor for select to authenticated using (public.es_activo());
create policy "material leen" on public.material for select to authenticated using (public.es_activo());
create policy "prestamos leen" on public.prestamos_material for select to authenticated using (public.es_activo());
create policy "cat tipos leen" on public.cat_tipos_incidencia for select to authenticated using (public.es_activo());
create policy "cat corredores leen" on public.cat_corredores for select to authenticated using (public.es_activo());
create policy "cat parametros leen" on public.cat_parametros for select to authenticated using (public.es_activo());
create policy "evaluacion leen" on public.evaluacion_proveedor for select to authenticated using (public.es_activo());
create policy "auditoria leen" on public.auditoria for select to authenticated
  using (public.es_rol('supervisor') or public.es_rol('gerencia'));

-- escritura: solo supervisor en operadores y unidades
create policy "operadores escribe supervisor" on public.operadores for insert to authenticated
  with check (public.es_rol('supervisor') and creado_por = auth.uid());
create policy "operadores actualiza supervisor" on public.operadores for update to authenticated
  using (public.es_rol('supervisor')) with check (public.es_rol('supervisor'));
create policy "unidades escribe supervisor" on public.unidades for insert to authenticated
  with check (public.es_rol('supervisor') and creado_por = auth.uid());
create policy "unidades actualiza supervisor" on public.unidades for update to authenticated
  using (public.es_rol('supervisor')) with check (public.es_rol('supervisor'));
create policy "camaras escribe supervisor" on public.camaras for insert to authenticated
  with check (public.es_rol('supervisor') and creado_por = auth.uid());
create policy "camaras actualiza supervisor" on public.camaras for update to authenticated
  using (public.es_rol('supervisor')) with check (public.es_rol('supervisor'));
create policy "velocidad escribe supervisor" on public.eventos_velocidad for insert to authenticated
  with check (public.es_rol('supervisor') and creado_por = auth.uid());
create policy "velocidad actualiza supervisor" on public.eventos_velocidad for update to authenticated
  using (public.es_rol('supervisor')) with check (public.es_rol('supervisor'));

-- incidencias: capturan coordinador y supervisor; cierra/reclasifica solo supervisor
create policy "incidencias inserta equipo" on public.incidencias for insert to authenticated
  with check (
    (public.es_rol('coordinador') or public.es_rol('supervisor'))
    and creado_por = auth.uid()
    and (estatus <> 'cerrada' or public.es_rol('supervisor'))
  );
create policy "incidencias cierra supervisor" on public.incidencias for update to authenticated
  using (public.es_rol('supervisor'))
  with check (
    public.es_rol('supervisor')
    and (
      estatus <> 'cerrada'
      or (
        length(btrim(causa_raiz)) > 0
        and length(btrim(accion_correctiva)) > 0
        and length(btrim(validacion_supervisor)) > 0
      )
    )
  );

-- seguimientos: SOLO insertar (sin UPDATE ni DELETE)
create policy "seguimientos inserta equipo" on public.seguimientos for insert to authenticated
  with check (
    (public.es_rol('coordinador') or public.es_rol('supervisor'))
    and creado_por = auth.uid()
  );

-- alertas: SOLO insertar
create policy "alertas inserta supervisor" on public.alertas_proveedor for insert to authenticated
  with check (public.es_rol('supervisor') and creado_por = auth.uid());

-- material y préstamos: supervisor
create policy "material escribe supervisor" on public.material for insert to authenticated
  with check (public.es_rol('supervisor') and creado_por = auth.uid());
create policy "material actualiza supervisor" on public.material for update to authenticated
  using (public.es_rol('supervisor')) with check (public.es_rol('supervisor'));
create policy "prestamos escribe supervisor" on public.prestamos_material for insert to authenticated
  with check (public.es_rol('supervisor') and creado_por = auth.uid());
create policy "prestamos actualiza supervisor" on public.prestamos_material for update to authenticated
  using (public.es_rol('supervisor')) with check (public.es_rol('supervisor'));

-- catálogos y evaluación: supervisor
create policy "cat tipos escribe supervisor" on public.cat_tipos_incidencia for insert to authenticated
  with check (public.es_rol('supervisor'));
create policy "cat tipos actualiza supervisor" on public.cat_tipos_incidencia for update to authenticated
  using (public.es_rol('supervisor')) with check (public.es_rol('supervisor'));
create policy "cat corredores escribe supervisor" on public.cat_corredores for insert to authenticated
  with check (public.es_rol('supervisor'));
create policy "cat corredores actualiza supervisor" on public.cat_corredores for update to authenticated
  using (public.es_rol('supervisor')) with check (public.es_rol('supervisor'));
create policy "cat parametros escribe supervisor" on public.cat_parametros for insert to authenticated
  with check (public.es_rol('supervisor'));
create policy "cat parametros actualiza supervisor" on public.cat_parametros for update to authenticated
  using (public.es_rol('supervisor')) with check (public.es_rol('supervisor'));
create policy "evaluacion escribe supervisor" on public.evaluacion_proveedor for insert to authenticated
  with check (public.es_rol('supervisor') and creado_por = auth.uid());
create policy "evaluacion actualiza supervisor" on public.evaluacion_proveedor for update to authenticated
  using (public.es_rol('supervisor')) with check (public.es_rol('supervisor'));

-- auditoría: SOLO insertar (lo hace el trigger)
-- Nadie inserta directamente: solo el trigger security definer.
create policy "auditoria solo trigger" on public.auditoria for insert to authenticated
  with check (false);

-- ---------- 6. VISTAS (security_invoker = true respeta RLS) ----------
create view public.v_incidencias_por_tipo
with (security_invoker = true) as
select tipo, count(*)::int as total,
       count(*) filter (where estatus = 'abierta')::int as abiertas
from public.incidencias
group by tipo;

create view public.v_scorecard_90
with (security_invoker = true) as
select
  o.id as id_operador,
  o.nombre,
  count(i.id) filter (where i.fecha >= now() - interval '90 days')::int as total_90,
  count(i.id) filter (where i.fecha >= now() - interval '90 days' and i.tipo = 'Cám. tapada')::int as camara_tapada,
  count(i.id) filter (where i.fecha >= now() - interval '90 days' and i.tipo = 'Parada no autorizada')::int as paradas_no_aut,
  count(i.id) filter (where i.fecha >= now() - interval '90 days' and i.tipo = 'Desvío')::int as desvios,
  count(i.id) filter (where i.fecha >= now() - interval '90 days' and i.tipo = 'Percance')::int as percance,
  count(i.id) filter (where i.fecha >= now() - interval '90 days' and i.tipo = 'Robo consumado')::int as robo_consumado,
  count(i.id) filter (where i.fecha >= now() - interval '90 days' and i.tipo = 'Robo parcial')::int as robo_parcial,
  count(i.id) filter (where i.fecha >= now() - interval '90 days' and i.tipo = 'Cristalazo')::int as cristalazo,
  count(i.id) filter (where i.fecha >= now() - interval '90 days' and i.tipo = 'Volcadura')::int as volcadura,
  count(i.id) filter (where i.fecha >= now() - interval '90 days' and i.tipo = 'Vandalismo')::int as vandalismo
from public.operadores o
left join public.incidencias i on i.id_operador = o.id
group by o.id, o.nombre;

create view public.v_calificacion_proveedor
with (security_invoker = true) as
select
  e.mes,
  e.region,
  round(sum(
    least(1::numeric, greatest(0::numeric, e.resultado / nullif(p.meta, 0))) * p.peso
  ), 1) as calificacion,
  80::numeric as meta
from public.evaluacion_proveedor e
join public.cat_parametros p on p.codigo = e.parametro_codigo
group by e.mes, e.region;

-- ---------- 7. STORAGE PRIVADO ----------
insert into storage.buckets (id, name, public)
values ('fotos-unidades', 'fotos-unidades', false)
on conflict (id) do nothing;

create policy "fotos leen activos" on storage.objects for select to authenticated
  using (bucket_id = 'fotos-unidades' and public.es_activo());
create policy "fotos sube supervisor" on storage.objects for insert to authenticated
  with check (bucket_id = 'fotos-unidades' and public.es_rol('supervisor'));
create policy "fotos actualiza supervisor" on storage.objects for update to authenticated
  using (bucket_id = 'fotos-unidades' and public.es_rol('supervisor'))
  with check (bucket_id = 'fotos-unidades' and public.es_rol('supervisor'));

-- ---------- 8. DATOS DE DEMOSTRACIÓN ----------
insert into public.cat_tipos_incidencia (codigo, descripcion, critica) values
 ('percance','Percance',true),
 ('robo_consumado','Robo consumado',true),
 ('robo_parcial','Robo parcial',true),
 ('cristalazo','Cristalazo',false),
 ('volcadura','Volcadura',true),
 ('vandalismo','Vandalismo',false),
 ('siniestro_costo','Siniestro con costo',false),
 ('camara_tapada','Cám. tapada',false),
 ('parada_no_aut','Parada no autorizada',false),
 ('desvio','Desvío',false),
 ('robo','Robo',true)
on conflict (codigo) do nothing;

insert into public.cat_corredores (codigo, descripcion, region) values
 ('puebla_orizaba','Puebla–Orizaba','Centro'),
 ('bajio','Bajío','Bajío'),
 ('acceso_edomex','Acceso Edomex','Centro'),
 ('norte','Norte','Norte'),
 ('pacífico','Pacífico','Pacífico'),
 ('sur','Sur','Sur')
on conflict (codigo) do nothing;

insert into public.cat_parametros (codigo, descripcion, formula, fuente, meta, peso) values
 ('aviso_oportuno','Oportunidad de aviso en críticas','avisos en tiempo / críticas','Alertas proveedor',80,20),
 ('precision','Precisión de alertas','alertas válidas / alertas','Alertas proveedor',90,20),
 ('no_detectados','Eventos no detectados','1 - no detectados / total','Bitácora interna',95,20),
 ('calidad_reporte','Calidad del reporte','reportes completos / reportes','Reportes diarios',90,10),
 ('contacto_critical','Contacto al operador en críticas','contactos / críticas','Seguimientos',95,10),
 ('cobertura','Cobertura de cámaras y GPS','unidades cubiertas / unidades','Cámaras y GPS',90,10),
 ('reportes_tiempo','Reportes periódicos a tiempo','reportes a tiempo / reportes','Reportes diarios',95,5),
 ('recuperacion','Recuperación de unidades','recuperadas / robadas','Incidencias',80,5)
on conflict (codigo) do nothing;

insert into public.operadores
 (id, nombre, unidad, semaforo, puntaje, incidencias_mes, ultima_incidencia, abiertas, material, telefono, contacto, parentesco, base)
select
  to_char(199 + n, 'FM0000'),
  (array[
   'Ricardo Mendoza','Javier Cortés','Alberto Salgado','Luis Hernández','Carlos Peña',
   'Miguel Ángel Ruiz','Fernando Díaz','Roberto Vega','Alejandro Cruz','Gerardo Ortega',
   'Enrique Soto','Francisco Javier Rojas','Martín Carrillo','Oscar Villanueva','Ramón Beltrán',
   'Sergio Navarro','Pablo Gdaray','Héctor Valdés','Israel Gutiérrez','Felipe Durán',
   'Daniel Ávila','Emilio Herrera','Gustavo Medina','Joel Ramírez','Julio Farfán',
   'Manuel Sandoval','Néstor Toledo','Raúl Pacheco','Salvador Espinoza','Tomás Arroyo'
  ])[n],
  'T-' || (1000 + ((n - 1) % 20 + 1)),
  case when n % 5 = 0 then 'rojo' when n % 3 = 0 then 'amarillo' else 'verde' end,
  60 + (n % 40),
  n % 9,
  (date '2026-11-01' - (n % 20) * interval '1 day')::date,
  case when n % 5 = 0 then 2 when n % 3 = 0 then 1 else 0 end,
  case when n % 5 = 0 then '1 vencido' else 'Al corriente' end,
  '55' || to_char(10000000 + n * 13579, 'FM00000000'),
  'Familiar ' || chr(65 + (n % 26)),
  (array['Esposa','Hermano','Padre','Madre','Primo'])[n % 5 + 1],
  (array['Tlalnepantla','Puebla','Querétaro','Monterrey','Guadalajara','Mérida'])[n % 6 + 1]
from generate_series(1, 30) AS n
on conflict (id) do nothing;

insert into public.unidades
 (id_eco, proveedor, marca, modelo, n_serie, n_motor, placas, poliza, vigencia, ae, servidor_gps, estatus)
select
  'T-' || (1000 + n),
  (array['TIP','General','DINA','Freightliner','International'])[n % 5 + 1],
  (array['Operbus','Kenworth','Volvo','Scania','Freightliner'])[n % 5 + 1],
  (2014 + n % 11)::text,
  '3PBA2W' || (627000 + n * 13)::text,
  'M' || (400000 + n * 37)::text,
  '029YG' || (2 + n)::text,
  'POL-' || (8000 + n)::text,
  (date '2026-06-01' + (n % 8) * interval '1 month' + (n % 27) * interval '1 day')::date,
  case when n % 5 = 0 then 'Por vencer' else 'Vigente' end,
  case when n % 3 = 0 then 'GPS-A' else 'GPS-B' end,
  case when n % 7 = 0 then 'En taller' else 'Activa' end
from generate_series(1, 20) AS n
on conflict (id_eco) do nothing;

insert into public.incidencias
 (id_externo, id_operador, operador, unidad, fecha, tipo, corredor, region, lat, lng, estatus,
  causa_raiz, accion_correctiva, validacion_supervisor)
select
  'EXT-' || to_char(n, 'FM0000'),
  to_char(199 + ((n - 1) % 30 + 1), 'FM0000'),
  (select nombre from public.operadores o where o.id = to_char(199 + ((n - 1) % 30 + 1), 'FM0000')),
  'T-' || (1000 + ((n - 1) % 20 + 1)),
  timestamp '2025-12-01 08:00:00' + (((n - 1) * 2.4)::text || ' days')::interval,
  (array['Percance','Robo consumado','Robo parcial','Cristalazo','Volcadura','Vandalismo','Siniestro con costo','Cám. tapada','Parada no autorizada','Desvío'])[n % 10 + 1],
  (array['Puebla–Orizaba','Bajío','Acceso Edomex','Norte','Pacífico','Sur'])[n % 6 + 1],
  (array['Centro','Bajío','Norte','Pacífico','Sur'])[n % 5 + 1],
  19.2 + ((n * 7) % 90)::double precision / 100,
  -99.1 - ((n * 11) % 120)::double precision / 100,
  case when n % 4 = 0 then 'abierta' else 'cerrada' end,
  case when n % 4 = 0 then 'Parada no autorizada en zona de alto riesgo' else '' end,
  case when n % 4 = 0 then 'Reencuadre y seguimiento telefónico' else '' end,
  case when n % 4 = 0 then 'Coincide con el reporte recibido' else '' end
from generate_series(1, 150) AS n
on conflict (id_externo) do nothing;

insert into public.seguimientos
 (id_incidencia, fecha_hora, coordinador, canal, contesto, version_operador, paso_protocolo,
  cumple, validacion, siguiente_paso, responsable, fecha_limite)
select
  i.id,
  i.fecha,
  'Carlos Ruiz',
  case when n % 2 = 0 then 'Llamada' else 'Whatsapp' end,
  n % 5 <> 0,
  'El operador reportó detención y confirmó la unidad en ' || coalesce(i.corredor, 'su ruta') || '.',
  '1. Contacto inicial',
  n % 4 <> 0,
  (array['coincide','no_coincide','no_verificable'])[n % 3 + 1],
  'Confirmar ubicación con el proveedor y llamar al contacto de emergencia.',
  'Carlos Ruiz',
  i.fecha + interval '2 days'
from (
  select id, fecha, corredor, row_number() over (order by fecha) as n
  from public.incidencias where estatus = 'abierta' order by fecha limit 24
) i
where not exists (select 1 from public.seguimientos);

insert into public.camaras
 (id_eco, operador, region, visibilidad_s40, visibilidad_s41, visibilidad_s42, visibilidad_s43,
  visibilidad_s44, visibilidad_s45, visibilidad_s46, porcentaje)
select
  'T-' || (1000 + n),
  (select nombre from public.operadores o where o.id = to_char(199 + ((n - 1) % 30 + 1), 'FM0000')),
  case (select base from public.operadores o where o.id = to_char(199 + ((n - 1) % 30 + 1), 'FM0000'))
    when 'Querétaro' then 'Bajío' when 'Monterrey' then 'Norte'
    when 'Guadalajara' then 'Pacífico' when 'Mérida' then 'Sur' else 'Centro' end,
  case when n % 3 = 0 then 'Obstruida' when n % 5 = 0 then 'Parcial' else 'Cubierta' end,
  case when n % 4 = 0 then 'Obstruida' when n % 5 = 0 then 'Parcial' else 'Cubierta' end,
  case when n % 2 = 0 then 'Obstruida' else 'Cubierta' end,
  case when n % 3 = 1 then 'Obstruida' else 'Cubierta' end,
  case when n % 5 = 0 then 'Parcial' else 'Cubierta' end,
  case when n % 4 = 1 then 'Obstruida' else 'Cubierta' end,
  case when n % 7 = 0 then 'Parcial' else 'Cubierta' end,
  (case when n % 3 = 0 then 0 when n % 5 = 0 then 43 when n % 4 = 0 then 57 else 100 end)::numeric
from generate_series(1, 20) AS n
on conflict do nothing;

insert into public.eventos_velocidad
 (id_externo, id_operador, operador, unidad, region, fecha, tipo, velocidad_max, lat, lng)
select
  'VEL-' || to_char(n, 'FM0000'),
  to_char(199 + ((n - 1) % 30 + 1), 'FM0000'),
  (select nombre from public.operadores o where o.id = to_char(199 + ((n - 1) % 30 + 1), 'FM0000')),
  'T-' || (1000 + ((n - 1) % 20 + 1)),
  case (select base from public.operadores o where o.id = to_char(199 + ((n - 1) % 30 + 1), 'FM0000'))
    when 'Querétaro' then 'Bajío' when 'Monterrey' then 'Norte'
    when 'Guadalajara' then 'Pacífico' when 'Mérida' then 'Sur' else 'Centro' end,
  timestamp '2025-12-01 06:00:00' + (((n - 1) * 3.1)::text || ' days')::interval,
  (array['Exceso 10-15 km/h','Exceso 15-25 km/h','Exceso >25 km/h','Aceleración brusca','Frenado brusco'])[n % 5 + 1],
  (95 + (n * 13) % 60)::numeric,
  19.2 + ((n * 5) % 90)::double precision / 100,
  -99.1 - ((n * 9) % 120)::double precision / 100
from generate_series(1, 120) AS n
on conflict (id_externo) do nothing;

insert into public.material (id, descripcion) values
 ('MAN-01','Manivela'), ('REF-01','Refacción'), ('EXT-01','Extintor')
on conflict (id) do nothing;

insert into public.evaluacion_proveedor (mes, region, parametro_codigo, resultado)
select
  date '2026-11-01',
  r.region,
  p.codigo,
  p.meta * case r.region when 'Norte' then 0.97 when 'Pacífico' then 0.88 else 0.94 end
from public.cat_parametros p
cross join (values ('Todas'), ('Centro'), ('Bajío'), ('Norte'), ('Pacífico'), ('Sur')) as r(region)
on conflict (mes, region, parametro_codigo) do nothing;

-- ============================================================================
-- FIN DEL SCRIPT
-- <<< FIN DEL ARCHIVO COMPLETO (v4) >>>
-- ============================================================================
