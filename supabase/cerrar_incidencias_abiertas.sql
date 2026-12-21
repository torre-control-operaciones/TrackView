-- =====================================================================
-- Cierre único (masivo inicial) de las incidencias abiertas
-- Proyecto OPERACIÓN (supabaseOperacion). Idempotente: si ya no hay
-- incidencias abiertas, no cambia nada ni deja auditoría.
-- Supabase -> SQL Editor -> pegar todo -> Run.
--
-- Solo en las filas de "INCIDENCIAS" cuyo estatus no sea 'Cerrada' (sin
-- importar mayúsculas ni espacios; incluye null y vacío):
--   - estatus = 'cerrada' (valor que admite incidencias_estatus_check; la app lo lee sin importar mayúsculas)
--   - proximo_seguimiento = null (sin reloj de seguimiento)
--   - atendida_area_en = now() si tenía transferida_en sin atención
--     (no quedan cronómetros del área abiertos)
-- No borra filas ni toca NO. DE SINIESTRO, AJUSTADOR, RESPONSABILIDAD,
-- GENERO COSTO, UBICACION, COORDENADAS, FECHA, HORA ni creado_en.
-- Las canceladas conservan su estatus (no estaban abiertas).
-- Deja un registro resumen en auditoria_eventos.
-- =====================================================================
begin;

create temp table _cierre_unico on commit drop as
select id
  from public."INCIDENCIAS"
 where lower(trim(coalesce(estatus, ''))) <> 'cerrada'
   and lower(trim(coalesce(estatus, ''))) not like 'cancelad%';

-- Cronómetro del área (columnas de supabase/reglas_transferencia.sql).
do $$
begin
  if exists (select 1 from information_schema.columns
              where table_schema = 'public' and table_name = 'INCIDENCIAS' and column_name = 'atendida_area_en') then
    update public."INCIDENCIAS" i
       set atendida_area_en = now()
      from _cierre_unico c
     where i.id = c.id and i.transferida_en is not null and i.atendida_area_en is null;
  end if;
end $$;

update public."INCIDENCIAS" i
   set estatus = 'cerrada', proximo_seguimiento = null
  from _cierre_unico c
 where i.id = c.id;

insert into public.auditoria_eventos (tabla, accion, descripcion, datos_nuevos)
select 'INCIDENCIAS', 'UPDATE',
       format('Cierre masivo inicial de incidencias abiertas: %s incidencias pasan a Cerrada (sin reloj de seguimiento ni cronómetro de área)', count(*)),
       jsonb_build_object('cierre_masivo_inicial', true, 'total', count(*), 'ids', jsonb_agg(id))
  from _cierre_unico
having count(*) > 0;

commit;
