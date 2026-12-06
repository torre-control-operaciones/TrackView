-- PASO 16 de 16 - Soporte de la semana S47 en camaras
-- Ejecutar una vez. No borra ni modifica datos existentes.
reset role;

alter table public.camaras add column if not exists visibilidad_s47 text;

comment on column public.camaras.visibilidad_s47 is 'Visibilidad de la semana 47: Cubierta, Parcial u Obstruida. El porcentaje se calcula en la app.';
