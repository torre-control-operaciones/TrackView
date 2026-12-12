-- =====================================================================
-- Incidencias "Cerrada": se detiene el tiempo de seguimiento
-- Proyecto OPERACIÓN (supabaseOperacion). Idempotente.
-- Supabase -> SQL Editor -> pegar todo -> Run.
--
-- 1. Al elegir el estado "Cerrada" en el panel SEGUIMIENTO
--    (INCIDENCIAS.estado_operativo), estatus pasa a 'cerrada'.
-- 2. Toda incidencia cerrada o cancelada (sin importar mayúsculas) queda
--    sin hora límite activa: proximo_seguimiento = null. Esto aplica también
--    cuando el trigger de SEGUIMIENTOS intenta poner una nueva fecha límite.
-- 3. Corrige los registros existentes (p. ej. estado "Cerrada" con estatus
--    'abierta'), para que no cuenten como abiertas, Por vencer ni Vencidas.
-- =====================================================================
begin;

alter table public."INCIDENCIAS" add column if not exists estado_operativo text;

create or replace function public.sp_incidencia_cerrada_sin_seguimiento()
returns trigger
language plpgsql
as $$
begin
  -- Estado "Cerrada" recién elegido -> estatus cerrada.
  if new.estado_operativo ilike 'cerrad%'
     and (tg_op = 'INSERT' or new.estado_operativo is distinct from old.estado_operativo)
     and coalesce(new.estatus, '') not ilike 'cerrad%' then
    new.estatus := 'cerrada';
  end if;
  -- Cerrada / cancelada: sin reloj de seguimiento.
  if new.estatus ilike 'cerrad%' or new.estatus ilike 'cancelad%' or new.estatus ilike 'atendid%' then
    new.proximo_seguimiento := null;
  end if;
  return new;
end;
$$;

drop trigger if exists trg_incidencia_cerrada_sin_seguimiento on public."INCIDENCIAS";
create trigger trg_incidencia_cerrada_sin_seguimiento
  before insert or update on public."INCIDENCIAS"
  for each row execute function public.sp_incidencia_cerrada_sin_seguimiento();

-- Registros existentes.
update public."INCIDENCIAS"
   set estatus = 'cerrada', proximo_seguimiento = null
 where estado_operativo ilike 'cerrad%'
   and coalesce(estatus, '') not ilike 'cerrad%';

update public."INCIDENCIAS"
   set proximo_seguimiento = null
 where proximo_seguimiento is not null
   and (estatus ilike 'cerrad%' or estatus ilike 'cancelad%' or estatus ilike 'atendid%');

commit;
