-- PASO 20 - Recalcular % de visibilidad guardado en camaras
-- Formula: (destapadas - obstruidas) / (destapadas + obstruidas)
-- Ignora Parcial, En Taller / Corralon, Necesita Revision, Sin dato y vacios.
-- Permite resultados negativos (-100 a 100). Se puede repetir.
reset role;

with filas as (
  select c.id,
    array_remove(array[
      c.visibilidad_s40, c.visibilidad_s41, c.visibilidad_s42, c.visibilidad_s43,
      c.visibilidad_s44, c.visibilidad_s45, c.visibilidad_s46, c.visibilidad_s47
    ], '') as semanas
  from public.camaras c
), calculo as (
  select f.id,
    (select count(*) from unnest(f.semanas) x
      where lower(x) in ('destapada','cubierta')) as dest,
    (select count(*) from unnest(f.semanas) x where lower(x) = 'obstruida') as obs
  from filas f
)
update public.camaras c
set porcentaje = least(100, greatest(-100,
  round(100::numeric * (cal.dest - cal.obs) / (cal.dest + cal.obs))))
from calculo cal
where cal.id = c.id and (cal.dest + cal.obs) > 0;
