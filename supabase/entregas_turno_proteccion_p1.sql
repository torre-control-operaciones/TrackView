-- =====================================================================
-- Entrega de turno · proyecto OPERACIÓN (supabaseOperacion)
-- Conserva intacto el registro original de cada entrega:
--   * Al registrar: queda 'Pendiente de recepción', sin datos de receptor,
--     a nombre del usuario autenticado y con la hora del servidor.
--   * Al recibir: SOLO se agregan recibe_usuario_id, recibe_nombre,
--     recibido_en (hora del servidor) y estatus 'Recibida'. El receptor debe
--     ser el usuario autenticado y distinto del que entregó.
--   * Una entrega recibida ya no se modifica y ninguna se elimina.
--   * Solo puede existir una entrega pendiente de recepción a la vez.
-- Idempotente: se puede ejecutar varias veces. Requiere haber ejecutado
-- limpieza_y_migracion_p1.sql.
-- =====================================================================
begin;

create or replace function public.sp_entregas_turno_proteger()
returns trigger
language plpgsql
set search_path = public
as $$
begin
  if tg_op = 'DELETE' then
    raise exception 'Las entregas de turno no se eliminan (id %).', old.id;
  end if;

  if tg_op = 'INSERT' then
    new.estatus           := 'Pendiente de recepción';
    new.recibe_usuario_id := null;
    new.recibe_nombre     := null;
    new.recibido_en       := null;
    new.entregado_en      := now();
    new.creado_en         := now();
    if auth.uid() is not null then
      new.entrega_usuario_id := auth.uid();
    end if;
    return new;
  end if;

  -- UPDATE
  if old.estatus = 'Recibida' then
    raise exception 'La entrega % ya fue recibida y no se puede modificar.', old.id;
  end if;

  if (new.id, new.fecha, new.turno_saliente, new.turno_entrante, new.entrega_usuario_id,
      new.entrega_nombre, new.abiertas, new.criticas, new.pendientes_por_area,
      new.observaciones, new.entregado_en, new.creado_en)
     is distinct from
     (old.id, old.fecha, old.turno_saliente, old.turno_entrante, old.entrega_usuario_id,
      old.entrega_nombre, old.abiertas, old.criticas, old.pendientes_por_area,
      old.observaciones, old.entregado_en, old.creado_en) then
    raise exception 'El registro original de la entrega % no se puede modificar.', old.id;
  end if;

  if new.estatus is distinct from 'Recibida' then
    raise exception 'Solo se permite confirmar la recepción de la entrega %.', old.id;
  end if;

  if auth.uid() is not null then
    if new.recibe_usuario_id is distinct from auth.uid() then
      raise exception 'El receptor debe ser el usuario que confirma la recepción.';
    end if;
    if old.entrega_usuario_id = auth.uid() then
      raise exception 'La recepción debe confirmarla un usuario distinto al que entregó.';
    end if;
  end if;

  new.recibido_en := now();
  return new;
end $$;

drop trigger if exists trg_entregas_turno_proteger on public.entregas_turno;
create trigger trg_entregas_turno_proteger
  before insert or update or delete on public.entregas_turno
  for each row execute function public.sp_entregas_turno_proteger();

-- Una sola entrega pendiente de recepción a la vez.
do $$
begin
  if (select count(*) from public.entregas_turno where estatus = 'Pendiente de recepción') > 1 then
    raise notice 'Hay más de una entrega pendiente de recepción: confirma las anteriores y vuelve a ejecutar este script para crear el índice único.';
  else
    create unique index if not exists entregas_una_pendiente_idx
      on public.entregas_turno ((true)) where estatus = 'Pendiente de recepción';
  end if;
end $$;

commit;
