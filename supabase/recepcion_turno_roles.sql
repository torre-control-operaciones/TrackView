-- =====================================================================
-- Entrega de turno: quién puede confirmar la recepción
-- Proyecto OPERACIÓN (supabaseOperacion). Idempotente. No modifica registros.
-- Supabase -> SQL Editor -> pegar todo -> Run.
--
-- Coordinador, supervisor y jefe confirman recepciones aunque no tengan
-- puede_editar. No les permite registrar entregas ni editar otras tablas.
-- Misma lista de roles que ROLES_RECEPCION en lib/auth/modulos.ts.
-- Repetir después de seguridad_p1.sql (ese script borra las políticas).
-- =====================================================================
begin;

-- El trigger impide cambiar el registro original; sin él esta política abriría toda la fila.
do $$
begin
  if not exists (select 1 from pg_trigger
                  where tgrelid = 'public.entregas_turno'::regclass
                    and tgname = 'trg_entregas_turno_proteger' and tgenabled in ('O', 'A')) then
    raise exception 'Ejecuta primero entregas_turno_proteccion_p1.sql.';
  end if;
end $$;

create or replace function public.sp_puede_recibir_turno()
returns boolean language sql stable security definer set search_path = public as $$
  select auth.uid() is not null and exists (
    select 1 from public."PERFILES" p
     where p.id = auth.uid() and p.activo is true
       and lower(trim(p.rol::text)) in ('coordinador', 'supervisor', 'jefe'))
$$;
revoke all on function public.sp_puede_recibir_turno() from public, anon;
grant execute on function public.sp_puede_recibir_turno() to authenticated, service_role;

-- Se suma a sp_edicion (quien puede editar conserva su acceso).
drop policy if exists sp_recepcion on public.entregas_turno;
create policy sp_recepcion on public.entregas_turno for update to authenticated
  using (estatus = 'Pendiente de recepción'
         and entrega_usuario_id is distinct from auth.uid()
         and public.sp_puede_recibir_turno())
  with check (estatus = 'Recibida'
              and recibe_usuario_id = auth.uid()
              and public.sp_puede_recibir_turno());

commit;

-- Verificación (solo lectura): roles existentes y si pueden confirmar recepciones.
select rol::text as rol, puede_editar, count(*) as usuarios,
       (puede_editar is true or puede_administrar is true
        or lower(trim(rol::text)) in ('coordinador', 'supervisor', 'jefe', 'desarrollador', 'admin', 'administrador')) as confirma_recepcion
  from public."PERFILES" where activo is true
 group by 1, 2, 4 order by 1;
