-- PASO 09 - Funciones para la vista del scorecard
-- imp_fecha acepta serial de Excel, dd/mm/aaaa, ISO y hora HH:MM, fraccion o HHMM.
-- clave_operador normaliza el numero de empleado sin ceros a la izquierda.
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

create or replace function public.clave_operador(p text)
returns text language sql immutable as $$
  select case
    when s = '' then ''
    when s ~ '^[0-9]+$' then
      case when s ~ '^0+$' then '0' else ltrim(s, '0') end
    else lower(s)
  end
  from (select replace(btrim(coalesce(p, '')), ' ', '') as s) v;
$$;

grant execute on function public.clave_operador(text) to authenticated;

select public.imp_fecha('2026-12-01','08:30') as prueba_fecha,
       public.clave_operador('00412') as prueba_clave;
