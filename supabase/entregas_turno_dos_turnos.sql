-- =====================================================================
-- Entrega de turno · proyecto OPERACIÓN (supabaseOperacion)
-- Esquema de DOS turnos de 12 horas (hora de America/Mexico_City):
--   Diurno   07:00 – 18:59
--   Nocturno 19:00 – 06:59
-- * Las entregas NUEVAS solo aceptan 'Diurno' / 'Nocturno' (se valida al
--   insertar).
-- * Las entregas ya registradas con 'Matutino'/'Vespertino' NO se modifican
--   (el historial es inmutable); el CHECK las sigue aceptando para que se
--   puedan leer y, si alguna quedó pendiente, confirmar su recepción.
-- Idempotente. Requiere limpieza_y_migracion_p1.sql y
-- entregas_turno_proteccion_p1.sql.
-- =====================================================================
begin;

alter table public.entregas_turno drop constraint if exists entregas_turno_saliente_check;
alter table public.entregas_turno drop constraint if exists entregas_turno_entrante_check;

alter table public.entregas_turno
  add constraint entregas_turno_saliente_check
  check (turno_saliente in ('Diurno', 'Nocturno', 'Matutino', 'Vespertino'));
alter table public.entregas_turno
  add constraint entregas_turno_entrante_check
  check (turno_entrante in ('Diurno', 'Nocturno', 'Matutino', 'Vespertino'));

-- Solo los dos turnos vigentes en registros nuevos.
create or replace function public.sp_entregas_turno_validar_turnos()
returns trigger
language plpgsql
set search_path = public
as $$
begin
  if new.turno_saliente not in ('Diurno', 'Nocturno')
     or new.turno_entrante not in ('Diurno', 'Nocturno')
     or new.turno_saliente = new.turno_entrante then
    raise exception 'Turno no válido: solo Diurno -> Nocturno o Nocturno -> Diurno.';
  end if;
  return new;
end;
$$;

drop trigger if exists trg_entregas_turno_validar_turnos on public.entregas_turno;
create trigger trg_entregas_turno_validar_turnos
  before insert on public.entregas_turno
  for each row execute function public.sp_entregas_turno_validar_turnos();

commit;
