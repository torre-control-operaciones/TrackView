-- =====================================================================
-- Tiempos de respuesta y resolución por área
-- Proyecto OPERACIÓN (supabaseOperacion). Idempotente.
-- Requiere reglas_transferencia.sql y cerrar_seguimiento_incidencias.sql.
-- Supabase -> SQL Editor -> pegar todo -> Run.
-- No cambia folios, estatus, áreas, reglas ni seguimientos existentes.
--
-- cat_tipos_incidencia
--   meta_resolucion_area_minutos : tiempo objetivo del área destino para resolver.
-- INCIDENCIAS
--   transferida_en    (ya existía) : asignación al área; inicia ambos tiempos.
--   atendida_area_en  (ya existía) : el área empezó a atender (En proceso).
--   resuelta_area_en               : el área la resolvió (Resuelta). Se borra si
--                                    se rechaza; el historial conserva la anterior.
--   meta_*_aplicada_min            : metas vigentes al asignarla (null = sin meta).
--                                    No cambian aunque después se edite la regla.
-- incidencia_avances : historial automático, una fila por cambio de estado.
-- =====================================================================
begin;

alter table public.cat_tipos_incidencia
  add column if not exists meta_resolucion_area_minutos integer;
alter table public.cat_tipos_incidencia
  drop constraint if exists cat_tipos_incidencia_meta_resolucion_check;
alter table public.cat_tipos_incidencia
  add constraint cat_tipos_incidencia_meta_resolucion_check
  check (meta_resolucion_area_minutos is null or meta_resolucion_area_minutos between 1 and 43200);

create or replace function public.sp_clave_texto(t text)
returns text language sql immutable as $$
  select lower(btrim(translate(coalesce(t, ''), 'ÁÉÍÓÚÜÑáéíóúüñ', 'AEIOUUNaeiouun')))
$$;

-- Las incidencias ya transferidas conservan la meta de respuesta vigente hoy.
-- Solo la primera vez: después, una meta vacía significa "sin meta definida".
do $$
begin
  if not exists (select 1 from information_schema.columns
                  where table_schema = 'public' and table_name = 'INCIDENCIAS' and column_name = 'meta_respuesta_aplicada_min') then
    alter table public."INCIDENCIAS" add column meta_respuesta_aplicada_min integer;
    update public."INCIDENCIAS" i
       set meta_respuesta_aplicada_min = c.meta_respuesta_area_minutos
      from public.cat_tipos_incidencia c
     where i.transferida_en is not null
       and c.meta_respuesta_area_minutos is not null
       and public.sp_clave_texto(i."INCIDENCIA") in (public.sp_clave_texto(c.descripcion), public.sp_clave_texto(c.codigo))
       and (nullif(btrim(c.area_transferencia_auto), '') is null
            or public.sp_clave_texto(c.area_transferencia_auto) = public.sp_clave_texto(i.area_escalamiento));
  end if;
end $$;

alter table public."INCIDENCIAS"
  add column if not exists meta_resolucion_aplicada_min integer,
  add column if not exists resuelta_area_en timestamptz;

alter table public."INCIDENCIAS"
  drop constraint if exists incidencias_resolucion_area_check;
alter table public."INCIDENCIAS"
  add constraint incidencias_resolucion_area_check
  check (resuelta_area_en is null or (atendida_area_en is not null and resuelta_area_en >= atendida_area_en));

create or replace function public.sp_estado_area(p_estatus text, p_transferida timestamptz, p_atendida timestamptz, p_resuelta timestamptz)
returns text language sql immutable as $$
  select case
    when p_estatus ilike 'cerrad%' or p_estatus ilike 'atendid%' then 'Cerrada'
    when p_estatus ilike 'cancelad%' then 'Cancelada'
    when p_transferida is null then null
    when p_resuelta is not null then 'Resuelta'
    when p_atendida is not null then 'En proceso'
    else 'Por atender'
  end
$$;

-- El nombre va después de trg_incidencia_cerrada_sin_seguimiento (orden alfabético),
-- que convierte el estado "Cerrada" en estatus.
create or replace function public.sp_incidencia_tiempos_area()
returns trigger language plpgsql set search_path = public as $$
declare
  v_cerrada boolean := coalesce(sp_estado_area(new.estatus, null, null, null) = 'Cerrada', false);
  v_antes   boolean := false;
begin
  if tg_op = 'UPDATE' then
    v_antes := coalesce(sp_estado_area(old.estatus, null, null, null) = 'Cerrada', false);
  end if;

  -- Asignación nueva (alta o cambio de área): metas vigentes y tiempo de resolución en cero.
  if new.transferida_en is not null and (tg_op = 'INSERT' or new.transferida_en is distinct from old.transferida_en) then
    new.resuelta_area_en := null;
    new.meta_respuesta_aplicada_min := null;
    new.meta_resolucion_aplicada_min := null;
    select c.meta_respuesta_area_minutos, c.meta_resolucion_area_minutos
      into new.meta_respuesta_aplicada_min, new.meta_resolucion_aplicada_min
      from cat_tipos_incidencia c
     where sp_clave_texto(new."INCIDENCIA") in (sp_clave_texto(c.descripcion), sp_clave_texto(c.codigo))
       and (nullif(btrim(c.area_transferencia_auto), '') is null
            or sp_clave_texto(c.area_transferencia_auto) = sp_clave_texto(new.area_escalamiento))
     limit 1;
  end if;

  if new.transferida_en is not null then
    if v_cerrada and not v_antes then
      -- Cierre directo: también es la resolución. Si ya estaba resuelta, conserva su hora.
      new.atendida_area_en := coalesce(new.atendida_area_en, greatest(now(), new.transferida_en));
      new.resuelta_area_en := coalesce(new.resuelta_area_en, greatest(now(), new.atendida_area_en));
    elsif v_antes and not v_cerrada then
      -- Reabierta: vuelve a En proceso y sigue contando desde la asignación original.
      new.resuelta_area_en := null;
    end if;
  end if;
  return new;
end;
$$;

drop trigger if exists trg_incidencia_tiempos_area on public."INCIDENCIAS";
create trigger trg_incidencia_tiempos_area
  before insert or update on public."INCIDENCIAS"
  for each row execute function public.sp_incidencia_tiempos_area();

create table if not exists public.incidencia_avances (
  id                    bigint generated always as identity primary key,
  incidencia_id         text not null,
  folio                 text,
  tipo                  text,
  area                  text,
  usuario_id            uuid,
  usuario_nombre        text,
  estado_anterior       text,
  estado_nuevo          text not null,
  cambiado_en           timestamptz not null default now(),
  asignada_en           timestamptz not null,
  atencion_en           timestamptz,
  resuelta_en           timestamptz,
  minutos_respuesta     numeric,
  minutos_resolucion    numeric,
  meta_respuesta_min    integer,
  meta_resolucion_min   integer,
  cumplio_respuesta     boolean,
  cumplio_resolucion    boolean
);
create index if not exists incidencia_avances_incidencia_idx on public.incidencia_avances (incidencia_id, id desc);

create or replace function public.sp_registrar_avance()
returns trigger language plpgsql security definer set search_path = public as $$
declare
  v_nuevo text := sp_estado_area(new.estatus, new.transferida_en, new.atendida_area_en, new.resuelta_area_en);
  v_antes text;
  v_resp  numeric := extract(epoch from new.atendida_area_en - new.transferida_en) / 60;
  v_resol numeric := extract(epoch from new.resuelta_area_en - new.transferida_en) / 60;
begin
  if new.transferida_en is null then return null; end if;
  if tg_op = 'UPDATE' then
    v_antes := sp_estado_area(old.estatus, old.transferida_en, old.atendida_area_en, old.resuelta_area_en);
    if v_antes is not distinct from v_nuevo and old.transferida_en is not distinct from new.transferida_en then
      return null;
    end if;
  end if;
  insert into incidencia_avances (
    incidencia_id, folio, tipo, area, usuario_id, usuario_nombre, estado_anterior, estado_nuevo,
    asignada_en, atencion_en, resuelta_en, minutos_respuesta, minutos_resolucion,
    meta_respuesta_min, meta_resolucion_min, cumplio_respuesta, cumplio_resolucion)
  values (
    new.id::text, new.folio, new."INCIDENCIA", new.area_escalamiento, auth.uid(),
    -- to_jsonb: tolera que "PERFILES" no tenga alguna de estas columnas.
    (select coalesce(to_jsonb(p) ->> 'nombre', to_jsonb(p) ->> 'usuario') from "PERFILES" p where p.id = auth.uid()),
    v_antes, v_nuevo,
    new.transferida_en, new.atendida_area_en, new.resuelta_area_en, round(v_resp, 2), round(v_resol, 2),
    new.meta_respuesta_aplicada_min, new.meta_resolucion_aplicada_min,
    v_resp <= new.meta_respuesta_aplicada_min, v_resol <= new.meta_resolucion_aplicada_min);
  return null;
end;
$$;

drop trigger if exists trg_incidencia_avances on public."INCIDENCIAS";
create trigger trg_incidencia_avances
  after insert or update on public."INCIDENCIAS"
  for each row execute function public.sp_registrar_avance();

-- Solo lectura: las filas las escribe el trigger y nadie las modifica.
alter table public.incidencia_avances enable row level security;
drop policy if exists sp_lectura on public.incidencia_avances;
create policy sp_lectura on public.incidencia_avances
  for select to authenticated using (public.sp_usuario_activo());
revoke all on public.incidencia_avances from anon, authenticated, service_role;
grant select on public.incidencia_avances to authenticated, service_role;

commit;

-- PostgREST: recargar el esquema para que la API vea las columnas nuevas.
notify pgrst, 'reload schema';
