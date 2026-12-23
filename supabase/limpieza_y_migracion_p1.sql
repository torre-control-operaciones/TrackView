-- =============================================================================
-- SEGURIDAD PATRIMONIAL · Fase 1 · Parte 1 de 2
-- Proyecto Supabase: supabaseOperacion
--   (NEXT_PUBLIC_SUPABASE_URL / NEXT_PUBLIC_SUPABASE_ANON_KEY / SUPABASE_SERVICE_ROLE_KEY)
--
-- Qué hace:
--   1. INCIDENCIAS : renombra "CARGO A CUENTA DE" -> "GENERO COSTO", elimina las
--                    columnas técnicas sobrantes y agrega id/folio/prioridad/
--                    viaje_codigo/proximo_seguimiento/ultimo_seguimiento_*.
--   2. SEGUIMIENTOS: elimina las columnas técnicas sobrantes.
--   3. MATERIAL    : agrega id, material, fecha_prevista_devolucion, usuario_registra.
--   4. OPERADORES  : agrega contacto_verificado y estatus.
--   5. PERFILES, cat_opciones y cat_tipos_incidencia: NO se modifican.
--   6. Crea viajes, bitacora_eventos, entregas_turno y auditoria_eventos.
--   7. Folio automático, sincronización del último seguimiento y auditoría.
--
-- Cómo ejecutarlo: Supabase -> proyecto de Operación -> SQL Editor -> pegar todo
-- -> Run. Se ejecuta en UNA transacción: si algo falla, no se aplica nada.
-- Es idempotente: se puede volver a ejecutar sin duplicar cambios.
--
-- Si falla con "cannot drop column ... because other objects depend on it",
-- el mensaje indica la vista o política que usa esa columna obsoleta: elimínala
-- o ajústala y vuelve a ejecutar el script.
-- =============================================================================

begin;

-- -----------------------------------------------------------------------------
-- 0. Verificación previa: las tablas deben existir con estos nombres exactos.
-- -----------------------------------------------------------------------------
do $$
declare
  t text;
  faltan text[] := '{}';
begin
  foreach t in array array[
    'INCIDENCIAS', 'SEGUIMIENTOS', 'MATERIAL', 'OPERADORES',
    'PERFILES', 'cat_opciones', 'cat_tipos_incidencia'
  ] loop
    if to_regclass(format('public.%I', t)) is null then
      faltan := faltan || t;
    end if;
  end loop;

  if coalesce(array_length(faltan, 1), 0) > 0 then
    raise exception
      'Faltan tablas en el esquema public: %. Verifica mayúsculas/minúsculas antes de continuar (no se aplicó ningún cambio).',
      array_to_string(faltan, ', ');
  end if;
end $$;

-- Utilidad temporal (solo vive durante esta sesión): garantiza una columna "id"
-- con valores únicos. Si no existe se crea como serial PRIMARY KEY (o UNIQUE
-- cuando la tabla ya tiene otra llave primaria). Si ya existe, se conserva su
-- tipo y solo se asegura un índice único.
create or replace function pg_temp.asegurar_id(p_tabla text)
returns void
language plpgsql
as $$
declare
  v_rel regclass := to_regclass(format('public.%I', p_tabla));
  v_attnum smallint;
begin
  select a.attnum into v_attnum
  from pg_attribute a
  where a.attrelid = v_rel and a.attname = 'id' and not a.attisdropped;

  if v_attnum is null then
    if exists (select 1 from pg_constraint where conrelid = v_rel and contype = 'p') then
      execute format('alter table public.%I add column id bigserial not null unique', p_tabla);
    else
      execute format('alter table public.%I add column id bigserial primary key', p_tabla);
    end if;
    raise notice '%: se agregó la columna id (bigserial).', p_tabla;
  elsif not exists (
    select 1
    from pg_index i
    where i.indrelid = v_rel
      and i.indisunique
      and i.indnatts = 1
      and i.indkey[0] = v_attnum
  ) then
    execute format('create unique index if not exists %I on public.%I (id)',
                   lower(p_tabla) || '_id_uidx', p_tabla);
    raise notice '%: la columna id ya existía; se agregó índice único.', p_tabla;
  end if;
end;
$$;

-- Utilidad temporal: agrega un CHECK solo si todavía no existe.
create or replace function pg_temp.agregar_check(p_tabla text, p_nombre text, p_expr text)
returns void
language plpgsql
as $$
begin
  if not exists (
    select 1 from pg_constraint
    where conrelid = to_regclass(format('public.%I', p_tabla)) and conname = p_nombre
  ) then
    execute format('alter table public.%I add constraint %I check (%s)', p_tabla, p_nombre, p_expr);
  end if;
end;
$$;


-- =============================================================================
-- 1. INCIDENCIAS
-- =============================================================================

-- 1.1 Renombrar "CARGO A CUENTA DE" -> "GENERO COSTO"
do $$
declare
  v_origen  boolean;
  v_destino boolean;
begin
  select exists (select 1 from information_schema.columns
                 where table_schema = 'public' and table_name = 'INCIDENCIAS'
                   and column_name = 'CARGO A CUENTA DE'),
         exists (select 1 from information_schema.columns
                 where table_schema = 'public' and table_name = 'INCIDENCIAS'
                   and column_name = 'GENERO COSTO')
    into v_origen, v_destino;

  if v_origen and not v_destino then
    alter table public."INCIDENCIAS" rename column "CARGO A CUENTA DE" to "GENERO COSTO";
  elsif v_origen and v_destino then
    raise exception 'INCIDENCIAS tiene "CARGO A CUENTA DE" y "GENERO COSTO" a la vez. Unifícalas manualmente antes de continuar.';
  elsif not v_origen and not v_destino then
    alter table public."INCIDENCIAS" add column "GENERO COSTO" text;
    raise notice 'INCIDENCIAS: no existía "CARGO A CUENTA DE"; se creó "GENERO COSTO" vacía.';
  end if;
end $$;

-- 1.2 Eliminar únicamente las columnas técnicas sobrantes
alter table public."INCIDENCIAS"
  drop column if exists causa_raiz,
  drop column if exists accion_correctiva,
  drop column if exists validacion_supervisor,
  drop column if exists id_operador,
  drop column if exists id_externo,
  drop column if exists actualizado_en,
  drop column if exists actualizado_por,
  drop column if exists "TIPO DE CONTACTO",
  drop column if exists escalada_en,
  drop column if exists atendida_en,
  drop column if exists estatus_final,
  drop column if exists tiempo_atencion_ms;

-- 1.3 id (si no existe: serial primary key; si existe se conserva su tipo)
select pg_temp.asegurar_id('INCIDENCIAS');

-- 1.4 Campos nuevos para la interfaz
create temp table if not exists fase1_estado on commit drop as
select not exists (
  select 1 from information_schema.columns
  where table_schema = 'public' and table_name = 'INCIDENCIAS' and column_name = 'prioridad'
) as prioridad_nueva;

alter table public."INCIDENCIAS"
  add column if not exists folio                    text,
  add column if not exists prioridad                text default 'Media',
  add column if not exists viaje_codigo             text,
  add column if not exists proximo_seguimiento      timestamptz,
  add column if not exists ultimo_seguimiento_fecha timestamptz,
  add column if not exists ultimo_seguimiento_texto text;

select pg_temp.agregar_check(
  'INCIDENCIAS', 'incidencias_prioridad_check',
  $c$prioridad is null or prioridad in ('Crítica', 'Alta', 'Media', 'Baja')$c$
);

-- Prioridad inicial de los registros existentes (solo la primera vez que se
-- crea la columna): 'Crítica' cuando el tipo está marcado como crítico en
-- cat_tipos_incidencia; el resto queda en 'Media'.
do $$
begin
  if (select prioridad_nueva from pg_temp.fase1_estado)
     and exists (select 1 from information_schema.columns
                 where table_schema = 'public' and table_name = 'cat_tipos_incidencia'
                   and column_name = 'critica') then
    update public."INCIDENCIAS" i
       set prioridad = 'Crítica'
      from public.cat_tipos_incidencia c
     where c.critica is true
       and upper(btrim(i."INCIDENCIA"::text)) in (upper(btrim(c.descripcion)), upper(btrim(c.codigo)));
  end if;
end $$;

-- 1.5 Folio consecutivo INC-0001, INC-0002, ...
create sequence if not exists public.incidencias_folio_seq as bigint start 1;

-- Folios para registros existentes que no tengan uno (en orden de creación).
with base as (
  select coalesce(max(nullif(regexp_replace(folio, '\D', '', 'g'), '')::bigint), 0) as ultimo
  from public."INCIDENCIAS"
  where folio ~ '^INC-\d+$'
),
pendientes as (
  select ctid as fila,
         row_number() over (order by creado_en nulls first, ctid) as n
  from public."INCIDENCIAS"
  where folio is null or btrim(folio) = ''
)
update public."INCIDENCIAS" i
   set folio = 'INC-' || lpad((b.ultimo + p.n)::text, 4, '0')
  from pendientes p, base b
 where i.ctid = p.fila;

-- La secuencia continúa después del folio más alto.
select setval(
  'public.incidencias_folio_seq',
  greatest(
    (select coalesce(max(nullif(regexp_replace(folio, '\D', '', 'g'), '')::bigint), 0)
       from public."INCIDENCIAS" where folio ~ '^INC-\d+$'),
    1
  ),
  (select count(*) > 0 from public."INCIDENCIAS" where folio ~ '^INC-\d+$')
);

create or replace function public.sp_asignar_folio_incidencia()
returns trigger
language plpgsql
set search_path = public
as $$
begin
  if new.folio is null or btrim(new.folio) = '' then
    new.folio := 'INC-' || lpad(nextval('public.incidencias_folio_seq')::text, 4, '0');
  end if;
  return new;
end;
$$;

drop trigger if exists trg_incidencias_folio on public."INCIDENCIAS";
create trigger trg_incidencias_folio
  before insert on public."INCIDENCIAS"
  for each row execute function public.sp_asignar_folio_incidencia();

-- 1.6 Índices para los cruces de la capa de servicios
create unique index if not exists incidencias_folio_uidx       on public."INCIDENCIAS" (folio);
create index        if not exists incidencias_no_empleado_idx  on public."INCIDENCIAS" ("NO. EMPLEADO");
create index        if not exists incidencias_unidad_idx       on public."INCIDENCIAS" ("UNIDAD");
create index        if not exists incidencias_remolque1_idx    on public."INCIDENCIAS" ("REMOLQUE 1");
create index        if not exists incidencias_remolque2_idx    on public."INCIDENCIAS" ("REMOLQUE 2");
create index        if not exists incidencias_estatus_idx      on public."INCIDENCIAS" (estatus);
create index        if not exists incidencias_viaje_idx        on public."INCIDENCIAS" (viaje_codigo);
create index        if not exists incidencias_proximo_seg_idx  on public."INCIDENCIAS" (proximo_seguimiento);
create index        if not exists incidencias_creado_en_idx    on public."INCIDENCIAS" (creado_en desc);


-- =============================================================================
-- 2. SEGUIMIENTOS
-- =============================================================================
alter table public."SEGUIMIENTOS"
  drop column if exists canal,
  drop column if exists contesto,
  drop column if exists version_operador,
  drop column if exists paso_protocolo,
  drop column if exists cumple,
  drop column if exists validacion,
  drop column if exists responsable,
  drop column if exists tipo,
  drop column if exists causa_raiz,
  drop column if exists accion_correctiva,
  drop column if exists validacion_supervisor,
  drop column if exists creado_en,
  drop column if exists area_escalamiento,
  drop column if exists estatus_final;

create index if not exists seguimientos_incidencia_idx on public."SEGUIMIENTOS" (id_incidencia);
create index if not exists seguimientos_fecha_idx      on public."SEGUIMIENTOS" (fecha_hora desc);

-- 2.1 Al registrar/editar un seguimiento se actualiza la incidencia:
--     ultimo_seguimiento_fecha/texto y proximo_seguimiento (= fecha_limite).
create or replace function public.sp_sincronizar_ultimo_seguimiento()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  update public."INCIDENCIAS" i
     set ultimo_seguimiento_fecha = new.fecha_hora,
         ultimo_seguimiento_texto = new.siguiente_paso,
         proximo_seguimiento      = new.fecha_limite
   where i.id::text = new.id_incidencia::text
     and (i.ultimo_seguimiento_fecha is null or i.ultimo_seguimiento_fecha <= new.fecha_hora);
  return new;
end;
$$;

drop trigger if exists trg_seguimientos_sincroniza on public."SEGUIMIENTOS";
create trigger trg_seguimientos_sincroniza
  after insert or update of fecha_hora, siguiente_paso, fecha_limite
  on public."SEGUIMIENTOS"
  for each row execute function public.sp_sincronizar_ultimo_seguimiento();

-- 2.2 Carga inicial desde el historial existente.
with ultimo as (
  select distinct on (s.id_incidencia::text)
         s.id_incidencia::text as id_incidencia,
         s.fecha_hora,
         s.siguiente_paso,
         s.fecha_limite
  from public."SEGUIMIENTOS" s
  where s.id_incidencia is not null
  order by s.id_incidencia::text, s.fecha_hora desc nulls last
)
update public."INCIDENCIAS" i
   set ultimo_seguimiento_fecha = u.fecha_hora,
       ultimo_seguimiento_texto = u.siguiente_paso,
       proximo_seguimiento      = coalesce(i.proximo_seguimiento, u.fecha_limite)
  from ultimo u
 where i.id::text = u.id_incidencia
   and i.ultimo_seguimiento_fecha is null;


-- =============================================================================
-- 3. MATERIAL
-- =============================================================================
select pg_temp.asegurar_id('MATERIAL');

alter table public."MATERIAL"
  add column if not exists material                  text,
  add column if not exists fecha_prevista_devolucion date,
  add column if not exists usuario_registra          text;

create index if not exists material_no_empleado_idx on public."MATERIAL" ("NO. EMPLEADO");
create index if not exists material_estatus_idx     on public."MATERIAL" ("ESTATUS");


-- =============================================================================
-- 4. OPERADORES
-- =============================================================================
alter table public."OPERADORES"
  add column if not exists contacto_verificado boolean not null default false,
  add column if not exists estatus             text    not null default 'Activo';

create index if not exists operadores_no_empleado_idx on public."OPERADORES" ("NO. EMPLEADO");
create index if not exists operadores_estatus_idx     on public."OPERADORES" (estatus);


-- =============================================================================
-- 5. Tablas nuevas
-- =============================================================================

-- 5.1 viajes: viaje actual e historial (Ficha 360 · Viajes, Unidades).
create table if not exists public.viajes (
  id             bigint generated by default as identity primary key,
  codigo         text        not null,
  no_empleado    text,                         -- OPERADORES."NO. EMPLEADO"
  unidad_eco     text,                         -- UNIDADES."ECO"  (proyecto Flota)
  remolque_1     text,                         -- REMOLQUES."ECO" (proyecto Flota)
  remolque_2     text,
  origen         text,
  destino        text,
  cliente        text,
  ruta           text,
  fecha_salida   timestamptz,
  eta            timestamptz,
  fecha_llegada  timestamptz,
  avance_pct     numeric(5,2) not null default 0,
  estatus        text        not null default 'Programado',
  comentarios    text,
  creado_en      timestamptz not null default now(),
  creado_por     uuid        default auth.uid(),
  actualizado_en timestamptz not null default now(),
  constraint viajes_codigo_uk     unique (codigo),
  constraint viajes_avance_check  check (avance_pct between 0 and 100),
  constraint viajes_estatus_check check (estatus in ('Programado', 'En curso', 'Detenido', 'Finalizado', 'Cancelado'))
);

create index if not exists viajes_no_empleado_idx on public.viajes (no_empleado);
create index if not exists viajes_unidad_idx      on public.viajes (unidad_eco);
create index if not exists viajes_estatus_idx     on public.viajes (estatus);
create index if not exists viajes_salida_idx      on public.viajes (fecha_salida desc);

-- 5.2 bitacora_eventos: línea de tiempo del operador (Ficha 360 · Bitácora).
create table if not exists public.bitacora_eventos (
  id             bigint generated by default as identity primary key,
  fecha_hora     timestamptz not null default now(),
  no_empleado    text,
  unidad_eco     text,
  viaje_codigo   text,
  incidencia_id  text,                         -- INCIDENCIAS.id (texto: admite uuid o serial)
  tipo           text        not null default 'nota',
  titulo         text        not null,
  detalle        text,
  duracion_min   integer,
  ubicacion      text,
  coordenadas    text,
  registrado_por text,
  creado_en      timestamptz not null default now(),
  creado_por     uuid        default auth.uid(),
  constraint bitacora_tipo_check check (tipo in (
    'viaje', 'parada', 'incidencia', 'seguimiento', 'material', 'contacto', 'nota'
  )),
  constraint bitacora_duracion_check check (duracion_min is null or duracion_min >= 0)
);

create index if not exists bitacora_no_empleado_idx on public.bitacora_eventos (no_empleado, fecha_hora desc);
create index if not exists bitacora_viaje_idx       on public.bitacora_eventos (viaje_codigo);
create index if not exists bitacora_incidencia_idx  on public.bitacora_eventos (incidencia_id);

-- 5.3 entregas_turno: traspaso de la operación entre turnos.
create table if not exists public.entregas_turno (
  id                   bigint generated by default as identity primary key,
  fecha                date        not null default current_date,
  turno_saliente       text        not null,
  turno_entrante       text        not null,
  entrega_usuario_id   uuid        default auth.uid(),
  entrega_nombre       text,
  recibe_usuario_id    uuid,
  recibe_nombre        text,
  abiertas             integer     not null default 0,
  criticas             integer     not null default 0,
  pendientes_por_area  jsonb       not null default '[]'::jsonb,  -- [{area, pendientes, folios[]}]
  observaciones        text,
  estatus              text        not null default 'Pendiente de recepción',
  entregado_en         timestamptz not null default now(),
  recibido_en          timestamptz,
  creado_en            timestamptz not null default now(),
  constraint entregas_turno_saliente_check check (turno_saliente in ('Matutino', 'Vespertino', 'Nocturno')),
  constraint entregas_turno_entrante_check check (turno_entrante in ('Matutino', 'Vespertino', 'Nocturno')),
  constraint entregas_estatus_check        check (estatus in ('Pendiente de recepción', 'Recibida')),
  constraint entregas_pendientes_check     check (jsonb_typeof(pendientes_por_area) = 'array'),
  constraint entregas_conteos_check        check (abiertas >= 0 and criticas >= 0)
);

create index if not exists entregas_fecha_idx   on public.entregas_turno (fecha desc, entregado_en desc);
create index if not exists entregas_estatus_idx on public.entregas_turno (estatus);

-- 5.4 auditoria_eventos: bitácora inmutable de cambios (solo se agrega).
create table if not exists public.auditoria_eventos (
  id               bigint generated by default as identity primary key,
  fecha_hora       timestamptz not null default now(),
  usuario_id       uuid        default auth.uid(),
  usuario_email    text,
  tabla            text        not null,
  registro_id      text,
  accion           text        not null,
  datos_anteriores jsonb,
  datos_nuevos     jsonb,
  descripcion      text,
  constraint auditoria_accion_check check (accion in ('INSERT', 'UPDATE', 'DELETE', 'LOGIN', 'EXPORT', 'OTRO'))
);

create index if not exists auditoria_fecha_idx    on public.auditoria_eventos (fecha_hora desc);
create index if not exists auditoria_registro_idx on public.auditoria_eventos (tabla, registro_id);
create index if not exists auditoria_usuario_idx  on public.auditoria_eventos (usuario_id);


-- =============================================================================
-- 6. Funciones y triggers comunes
-- =============================================================================

-- 6.1 actualizado_en automático en viajes
create or replace function public.sp_tocar_actualizado_en()
returns trigger
language plpgsql
as $$
begin
  new.actualizado_en := now();
  return new;
end;
$$;

drop trigger if exists trg_viajes_actualizado on public.viajes;
create trigger trg_viajes_actualizado
  before update on public.viajes
  for each row execute function public.sp_tocar_actualizado_en();

-- 6.2 Auditoría automática (solo guarda las columnas que cambiaron en UPDATE).
create or replace function public.sp_auditar()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_old jsonb := case when tg_op in ('UPDATE', 'DELETE') then to_jsonb(old) end;
  v_new jsonb := case when tg_op in ('INSERT', 'UPDATE') then to_jsonb(new) end;
  v_antes jsonb;
  v_despues jsonb;
begin
  if tg_op = 'UPDATE' then
    select jsonb_object_agg(k, v_old -> k), jsonb_object_agg(k, v_new -> k)
      into v_antes, v_despues
    from jsonb_object_keys(v_new) as k
    where (v_old -> k) is distinct from (v_new -> k);

    if v_despues is null then
      return new;  -- sin cambios reales
    end if;
  else
    v_antes := v_old;
    v_despues := v_new;
  end if;

  insert into public.auditoria_eventos (usuario_id, usuario_email, tabla, registro_id, accion, datos_anteriores, datos_nuevos)
  values (
    auth.uid(),
    nullif(current_setting('request.jwt.claims', true), '')::jsonb ->> 'email',
    tg_table_name,
    coalesce(v_new ->> 'id', v_old ->> 'id', v_new ->> 'NO. EMPLEADO', v_old ->> 'NO. EMPLEADO'),
    tg_op,
    v_antes,
    v_despues
  );

  return coalesce(new, old);
end;
$$;

do $$
declare
  t text;
begin
  foreach t in array array['INCIDENCIAS', 'SEGUIMIENTOS', 'MATERIAL', 'OPERADORES', 'viajes', 'entregas_turno'] loop
    execute format('drop trigger if exists trg_auditoria on public.%I', t);
    execute format(
      'create trigger trg_auditoria after insert or update or delete on public.%I
         for each row execute function public.sp_auditar()', t);
  end loop;
end $$;

-- 6.3 Funciones de permisos basadas en "PERFILES" (tabla intacta).
--     Se generan según las columnas que realmente tenga la tabla.
do $$
declare
  v_tiene_id     boolean;
  v_tiene_activo boolean;
  v_tiene_admin  boolean;
  v_cond_activo  text;
begin
  select bool_or(column_name = 'id'),
         bool_or(column_name = 'activo'),
         bool_or(column_name = 'puede_administrar')
    into v_tiene_id, v_tiene_activo, v_tiene_admin
  from information_schema.columns
  where table_schema = 'public' and table_name = 'PERFILES';

  if not coalesce(v_tiene_id, false) then
    raise exception '"PERFILES" no tiene la columna id (uuid del usuario de Auth); no se pueden crear las políticas de acceso.';
  end if;

  v_cond_activo := case when v_tiene_activo then ' and p.activo is true' else '' end;

  execute format($f$
    create or replace function public.sp_usuario_activo()
    returns boolean language sql stable security definer set search_path = public as
    'select exists (select 1 from public."PERFILES" p where p.id = auth.uid()%s)'
  $f$, v_cond_activo);

  execute format($f$
    create or replace function public.sp_es_admin()
    returns boolean language sql stable security definer set search_path = public as
    'select exists (select 1 from public."PERFILES" p where p.id = auth.uid()%s%s)'
  $f$, v_cond_activo,
       case when v_tiene_admin then ' and p.puede_administrar is true' else ' and false' end);
end $$;

revoke all on function public.sp_usuario_activo() from public, anon;
revoke all on function public.sp_es_admin()       from public, anon;
grant execute on function public.sp_usuario_activo() to authenticated, service_role;
grant execute on function public.sp_es_admin()       to authenticated, service_role;


-- =============================================================================
-- 7. Seguridad (RLS) de las tablas nuevas
--    Las tablas existentes conservan sus políticas actuales.
-- =============================================================================
alter table public.viajes            enable row level security;
alter table public.bitacora_eventos  enable row level security;
alter table public.entregas_turno    enable row level security;
alter table public.auditoria_eventos enable row level security;

revoke all on public.viajes, public.bitacora_eventos, public.entregas_turno, public.auditoria_eventos from anon;
grant select, insert, update on public.viajes, public.bitacora_eventos, public.entregas_turno to authenticated;
grant select on public.auditoria_eventos to authenticated;
grant usage, select on sequence public.incidencias_folio_seq to authenticated;

do $$
declare
  t text;
  -- Escribir exige permiso de edición (seguridad_p1.sql) si ya está instalado.
  f text := case when to_regprocedure('public.sp_puede_editar()') is null then 'public.sp_usuario_activo()' else 'public.sp_puede_editar()' end;
begin
  foreach t in array array['viajes', 'bitacora_eventos', 'entregas_turno'] loop
    execute format('drop policy if exists sp_lectura on public.%I', t);
    execute format('drop policy if exists sp_alta on public.%I', t);
    execute format('drop policy if exists sp_edicion on public.%I', t);
    execute format('create policy sp_lectura on public.%I for select to authenticated using (public.sp_usuario_activo())', t);
    execute format('create policy sp_alta on public.%I for insert to authenticated with check (%s)', t, f);
    execute format('create policy sp_edicion on public.%1$I for update to authenticated using (%2$s) with check (%2$s)', t, f);
  end loop;
end $$;

-- Auditoría: solo administradores la leen; nadie la edita ni la borra
-- (los registros los inserta el trigger con security definer).
drop policy if exists sp_lectura_admin on public.auditoria_eventos;
create policy sp_lectura_admin on public.auditoria_eventos
  for select to authenticated using (public.sp_es_admin());

commit;


-- =============================================================================
-- 8. Verificación (solo lectura). Revisa el resultado después de ejecutar.
-- =============================================================================
select table_name, string_agg(column_name, ', ' order by ordinal_position) as columnas
from information_schema.columns
where table_schema = 'public'
  and table_name in ('INCIDENCIAS', 'SEGUIMIENTOS', 'MATERIAL', 'OPERADORES',
                     'viajes', 'bitacora_eventos', 'entregas_turno', 'auditoria_eventos')
group by table_name
order by table_name;
