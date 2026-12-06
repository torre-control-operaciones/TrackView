-- PASO 13 de 13 - Seguridad Patrimonial
-- Pegar en un New query vacio y dar Run. Sin DROP.
reset role;

insert into public.camaras (id_eco, operador, visibilidad_s40, visibilidad_s41, visibilidad_s42, visibilidad_s43, visibilidad_s44, visibilidad_s45, visibilidad_s46, porcentaje) select 'T-' || (1000 + n), (select nombre from public.operadores o where o.id = to_char(199 + ((n - 1) % 30 + 1), 'FM0000')), case when n % 3 = 0 then 'Obstruida' when n % 5 = 0 then 'Parcial' else 'Cubierta' end, case when n % 4 = 0 then 'Obstruida' when n % 5 = 0 then 'Parcial' else 'Cubierta' end, case when n % 2 = 0 then 'Obstruida' else 'Cubierta' end, case when n % 3 = 1 then 'Obstruida' else 'Cubierta' end, case when n % 5 = 0 then 'Parcial' else 'Cubierta' end, case when n % 4 = 1 then 'Obstruida' else 'Cubierta' end, case when n % 7 = 0 then 'Parcial' else 'Cubierta' end, (case when n % 3 = 0 then 0 when n % 5 = 0 then 43 when n % 4 = 0 then 57 else 100 end)::numeric from generate_series(1, 20) AS n on conflict do nothing;

insert into public.eventos_velocidad (id_externo, id_operador, operador, unidad, region, fecha, tipo, velocidad_max, lat, lng) select 'VEL-' || to_char(n, 'FM0000'), to_char(199 + ((n - 1) % 30 + 1), 'FM0000'), (select nombre from public.operadores o where o.id = to_char(199 + ((n - 1) % 30 + 1), 'FM0000')), 'T-' || (1000 + ((n - 1) % 20 + 1)), case (select base from public.operadores o where o.id = to_char(199 + ((n - 1) % 30 + 1), 'FM0000')) when 'Querétaro' then 'Bajío' when 'Monterrey' then 'Norte' when 'Guadalajara' then 'Pacífico' when 'Mérida' then 'Sur' else 'Centro' end, timestamp '2025-12-01 06:00:00' + (((n - 1) * 3.1)::text || ' days')::interval, (array['Exceso 10-15 km/h','Exceso 15-25 km/h','Exceso >25 km/h','Aceleración brusca','Frenado brusco'])[n % 5 + 1], (95 + (n * 13) % 60)::numeric, 19.2 + ((n * 5) % 90)::double precision / 100, -99.1 - ((n * 9) % 120)::double precision / 100 from generate_series(1, 120) AS n on conflict (id_externo) do nothing;

insert into public.material (id, descripcion) values ('MAN-01','Manivela'), ('REF-01','Refacción'), ('EXT-01','Extintor') on conflict (id) do nothing;

insert into public.evaluacion_proveedor (mes, region, parametro_codigo, resultado) select date '2026-11-01', r.region, p.codigo, p.meta * case r.region when 'Norte' then 0.97 when 'Pacífico' then 0.88 else 0.94 end from public.cat_parametros p cross join (values ('Todas'), ('Centro'), ('Bajío'), ('Norte'), ('Pacífico'), ('Sur')) as r(region) on conflict (mes, region, parametro_codigo) do nothing;


