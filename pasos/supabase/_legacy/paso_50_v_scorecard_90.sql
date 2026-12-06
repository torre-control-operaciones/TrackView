-- PASO 50 - Scorecard de 90 dias sobre imp_incidencias y operadores
-- Reemplaza la vista v_scorecard_90. No borra datos. Se puede repetir.
reset role;

create or replace function public.imp_fecha(p_fecha text, p_hora text default '')
returns timestamptz language plpgsql stable as $$
declare
  s text := btrim(coalesce(p_fecha,''));
  h text := btrim(coalesce(p_hora,''));
  d timestamptz;
begin
  if s = '' then return null; end if;
  if s ~ '^\d{5}(\.\d+)?$' then
    d := timestamptz '1899-12-30' + (floor(s::numeric) * interval '1 day');
  elsif s ~ '^\d{1,2}/\d{1,2}/\d{4}$' then
    d := to_timestamp(s, 'DD/MM/YYYY');
  else
    begin d := s::timestamptz; exception when others then d := null; end;
  end if;
  if d is null then return null; end if;
  if h ~ '^\d{1,2}:\d{2}' then
    d := date_trunc('day', d) + h::time;
  elsif h ~ '^\d+(\.\d+)?$' then
    if h::numeric > 0 and h::numeric < 1 then
      d := d + (h::numeric * interval '1 day');
    elsif length(regexp_replace(h,'\D','','g')) <= 4 then
      d := d + (floor(h::numeric/100) * interval '1 hour')
             + ((h::numeric::int % 100) * interval '1 minute');
    end if;
  end if;
  return d;
end $$;

drop view if exists public.v_scorecard_90;
create view public.v_scorecard_90
with (security_invoker = true) as
with base as (
  select
    i.id,
    btrim(coalesce(i."NO. EMPLEADO"::text,'')) as no_empleado,
    btrim(coalesce(i."OPERADOR"::text,'')) as operador,
    public.imp_fecha(i."FECHA"::text, i."HORA"::text) as fecha,
    coalesce(nullif(btrim(coalesce(i."INCIDENCIA"::text,'')),''),'No especificado') as tipo
  from public.imp_incidencias i
)
select
  o.id as id_operador,
  o.nombre,
  count(b.id) filter (where b.fecha >= now() - interval '90 days')::int as total_90,
  count(b.id) filter (where b.fecha >= now() - interval '90 days' and b.tipo = 'Cám. tapada')::int as camara_tapada,
  count(b.id) filter (where b.fecha >= now() - interval '90 days' and b.tipo = 'Parada no autorizada')::int as paradas_no_aut,
  count(b.id) filter (where b.fecha >= now() - interval '90 days' and b.tipo = 'Desvío')::int as desvios,
  count(b.id) filter (where b.fecha >= now() - interval '90 days' and b.tipo = 'Percance')::int as percance,
  count(b.id) filter (where b.fecha >= now() - interval '90 days' and b.tipo = 'Robo consumado')::int as robo_consumado,
  count(b.id) filter (where b.fecha >= now() - interval '90 days' and b.tipo = 'Robo parcial')::int as robo_parcial,
  count(b.id) filter (where b.fecha >= now() - interval '90 days' and b.tipo = 'Cristalazo')::int as cristalazo,
  count(b.id) filter (where b.fecha >= now() - interval '90 days' and b.tipo = 'Volcadura')::int as volcadura,
  count(b.id) filter (where b.fecha >= now() - interval '90 days' and b.tipo = 'Vandalismo')::int as vandalismo
from public.operadores o
left join base b on (
  (b.no_empleado <> '' and b.no_empleado = o.id::text)
  or (b.no_empleado = '' and upper(btrim(b.operador)) = upper(btrim(o.nombre)))
)
group by o.id, o.nombre;

grant select on public.v_scorecard_90 to authenticated;
select count(*) as operadores_scorecard from public.v_scorecard_90;
