-- =====================================================================
-- Nombre de quien reporta y fecha de cierre de las incidencias
-- Proyecto OPERACIÓN (supabaseOperacion). Idempotente. No modifica registros.
-- Requiere tiempos_area.sql.
-- Supabase -> SQL Editor -> pegar todo -> Run.
--
-- INCIDENCIAS
--   reporta_nombre : nombre de la persona que registró la incidencia. Lo pone la
--                    aplicación a partir de la sesión (REPORTA solo guarda el área).
--   cerrada_en     : momento en que la incidencia pasó a cerrada. Lo escribe la
--                    base con cualquier tipo de cierre (panel, botón, cierre
--                    masivo) y se borra si se reabre.
-- Los registros anteriores quedan en null: no se inventa ninguna fecha ni nombre.
-- =====================================================================
begin;

alter table public."INCIDENCIAS"
  add column if not exists reporta_nombre text,
  add column if not exists cerrada_en     timestamptz;

-- El nombre va después de trg_incidencia_cerrada_sin_seguimiento (orden alfabético),
-- que convierte el estado "Cerrada" en estatus.
create or replace function public.sp_incidencia_fecha_cierre()
returns trigger language plpgsql set search_path = public as $$
declare
  v_cerrada boolean := coalesce(new.estatus ilike 'cerrad%' or new.estatus ilike 'atendid%', false);
  v_antes   boolean := coalesce(old.estatus ilike 'cerrad%' or old.estatus ilike 'atendid%', false);
begin
  if v_cerrada and not v_antes then
    new.cerrada_en := now();
  elsif v_cerrada then
    new.cerrada_en := old.cerrada_en; -- sigue cerrada: la fecha no se puede cambiar
  else
    new.cerrada_en := null;
  end if;
  return new;
end;
$$;

-- Solo UPDATE: un alta que ya nace cerrada (solo registro, carga de históricos) no tiene momento de cierre.
drop trigger if exists trg_incidencia_fecha_cierre on public."INCIDENCIAS";
create trigger trg_incidencia_fecha_cierre
  before update on public."INCIDENCIAS"
  for each row execute function public.sp_incidencia_fecha_cierre();

commit;

-- PostgREST: recargar el esquema para que la API vea las columnas nuevas.
notify pgrst, 'reload schema';
