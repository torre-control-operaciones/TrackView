-- PASO 19 de 19 - Eliminar region de camaras
-- Ejecutar una vez. No toca otras tablas ni borra filas.
reset role;

alter table public.camaras drop column if exists region;
