-- PASO 15 de 15 - Quitar datos de demostracion (opcional)
-- Ejecutar SOLO antes de cargar datos reales. No toca perfiles ni catalogos.
reset role;

delete from public.seguimientos
where id_incidencia in (select id from public.incidencias where id_externo between 'EXT-0001' and 'EXT-0150');

delete from public.alertas_proveedor
where id_incidencia in (select id from public.incidencias where id_externo between 'EXT-0001' and 'EXT-0150');

delete from public.prestamos_material where id_operador between '0200' and '0229';

delete from public.camaras where id_eco between 'T-1001' and 'T-1020';

delete from public.incidencias where id_externo between 'EXT-0001' and 'EXT-0150';

delete from public.eventos_velocidad where id_externo between 'VEL-0001' and 'VEL-0120';

delete from public.operadores where id between '0200' and '0229';

delete from public.unidades where id_eco between 'T-1001' and 'T-1020';
