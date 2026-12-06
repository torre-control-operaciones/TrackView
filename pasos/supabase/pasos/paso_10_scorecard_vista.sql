-- PASO 10 - Vista v_scorecard_90 sobre las tablas reales
-- Una sola fuente: imp_incidencias + operadores. Se puede repetir.
reset role;

drop view if exists public.v_scorecard_90;
create view public.v_scorecard_90
with (security_invoker = true) as
with base as (
  select
    i.id,
    btrim(coalesce(i."NO. EMPLEADO"::text,'')) as no_empleado,
    btrim(coalesce(i."OPERADOR"::text,'')) as operador,
    public.imp_fecha(i."FECHA"::text, i."HORA"::text) as fecha,
    translate(lower(coalesce(i."INCIDENCIA"::text,'')), 'áéíóúüñ', 'aeiouun') as tipo
  from public.imp_incidencias i
)
select
  o.id as id_operador,
  o.nombre,
  count(b.id) filter (where b.fecha >= now() - interval '90 days')::int as total_90,
  count(b.id) filter (where b.fecha >= now() - interval '90 days' and b.tipo like '%cam%tapada%')::int as camara_tapada,
  count(b.id) filter (where b.fecha >= now() - interval '90 days' and b.tipo like '%parada no autorizada%')::int as paradas_no_aut,
  count(b.id) filter (where b.fecha >= now() - interval '90 days' and b.tipo like '%desvio%')::int as desvios,
  count(b.id) filter (where b.fecha >= now() - interval '90 days' and b.tipo like '%percance%')::int as percance,
  count(b.id) filter (where b.fecha >= now() - interval '90 days' and b.tipo like '%robo consumado%')::int as robo_consumado,
  count(b.id) filter (where b.fecha >= now() - interval '90 days' and b.tipo like '%robo parcial%')::int as robo_parcial,
  count(b.id) filter (where b.fecha >= now() - interval '90 days' and b.tipo like '%cristalazo%')::int as cristalazo,
  count(b.id) filter (where b.fecha >= now() - interval '90 days' and b.tipo like '%volcadura%')::int as volcadura,
  count(b.id) filter (where b.fecha >= now() - interval '90 days' and b.tipo like '%vandalismo%')::int as vandalismo
from public.operadores o
left join base b on (
  (b.no_empleado <> '' and public.clave_operador(b.no_empleado) = public.clave_operador(o.id::text))
  or (b.no_empleado = '' and upper(btrim(b.operador)) = upper(btrim(o.nombre)))
)
group by o.id, o.nombre;

grant select on public.v_scorecard_90 to authenticated;
select count(*) as operadores_scorecard from public.v_scorecard_90;
