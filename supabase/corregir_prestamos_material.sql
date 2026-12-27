-- =============================================================================
-- Préstamos de equipo: permisos de "MATERIAL" para la sesión del usuario
-- Proyecto OPERACIÓN (NEXT_PUBLIC_SUPABASE_URL). Idempotente, en una transacción.
-- Supabase -> SQL Editor -> pegar todo -> Run.
--
-- La app guarda los préstamos con la sesión del usuario (rol authenticated).
-- limpieza_y_migracion_p1.sql agregó "id" (bigserial) a "MATERIAL", pero solo
-- seguridad_p1.sql daba a ese rol las políticas y la secuencia para insertar.
--
-- Mismas reglas que seguridad_p1.sql, solo en esta tabla: lee un perfil activo,
-- escribe quien puede editar. No cambia registros ni retira otras políticas.
-- Requiere sp_puede_editar() (correcciones_auditoria.sql); si falta, no aplica nada.
-- =============================================================================
begin;

create function pg_temp.estado_material() returns table (revision text, valor text)
language sql as $$
  select 'authenticated: INSERT en la tabla',
         has_table_privilege('authenticated', 'public."MATERIAL"', 'insert')::text
  union all
  select 'authenticated: uso de la secuencia de id',
         coalesce(has_sequence_privilege('authenticated', pg_get_serial_sequence('public."MATERIAL"', 'id'), 'usage')::text, 'sin secuencia')
  union all
  select 'políticas RLS',
         coalesce((select string_agg(policyname || ' (' || cmd || ')', ', ' order by policyname)
                   from pg_policies where schemaname = 'public' and tablename = 'MATERIAL'), 'ninguna')
$$;
create temp table antes_material on commit preserve rows as select * from pg_temp.estado_material();

alter table public."MATERIAL" enable row level security;
grant select, insert, update on public."MATERIAL" to authenticated;

do $$
declare
  s text := pg_get_serial_sequence('public."MATERIAL"', 'id');
begin
  if s is not null then
    execute format('grant usage, select on sequence %s to authenticated', s);
  end if;
end $$;

drop policy if exists sp_lectura on public."MATERIAL";
drop policy if exists sp_alta    on public."MATERIAL";
drop policy if exists sp_edicion on public."MATERIAL";
create policy sp_lectura on public."MATERIAL" for select to authenticated using (public.sp_usuario_activo());
create policy sp_alta    on public."MATERIAL" for insert to authenticated with check (public.sp_puede_editar());
create policy sp_edicion on public."MATERIAL" for update to authenticated
  using (public.sp_puede_editar()) with check (public.sp_puede_editar());

commit;

-- Resultado: la columna "antes" muestra qué faltaba; "despues" debe tener los tres permisos.
select d.revision, a.valor as antes, d.valor as despues
from pg_temp.estado_material() d join antes_material a using (revision);
