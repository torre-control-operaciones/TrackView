-- PASO 32 - Columnas nuevas en incidencias (no renombra las existentes)
-- Mantiene funcionando dashboard, ficha 360, cierres e importacion.
reset role;

alter table public.incidencias
  add column if not exists operador text,
  add column if not exists unidad text,
  add column if not exists no_empleado text,
  add column if not exists hora text,
  add column if not exists remolque_1 text,
  add column if not exists remolque_2 text,
  add column if not exists ubicacion text,
  add column if not exists coordenadas text,
  add column if not exists tipo_contacto text,
  add column if not exists contesto text,
  add column if not exists quien_detecta text,
  add column if not exists comentarios text,
  add column if not exists no_siniestro text,
  add column if not exists ajustador text,
  add column if not exists responsabilidad text,
  add column if not exists genera_costo text;

select column_name
from information_schema.columns
where table_schema = 'public' and table_name = 'incidencias'
order by ordinal_position;
