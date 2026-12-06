-- PASO 34 - Mapa imp_incidencias -> incidencias (inserta y actualiza)
-- Ejecutar despues de los pasos 31, 32 y 33. Se puede repetir.
reset role;

with base as (select to_jsonb(s) as j from public.imp_incidencias s),
filas as (select
  btrim(public.imp_valor(j,'operador')) operador,
  btrim(public.imp_valor(j,'no. empleado')) no_empleado,
  btrim(public.imp_valor(j,'fecha')) fecha_txt,
  btrim(public.imp_valor(j,'hora')) hora,
  coalesce(nullif(btrim(public.imp_valor(j,'incidencia')),''),'No especificado') tipo,
  btrim(public.imp_valor(j,'unidad')) unidad,
  btrim(public.imp_valor(j,'remolque 1')) remolque_1,
  btrim(public.imp_valor(j,'remolque 2')) remolque_2,
  btrim(public.imp_valor(j,'ubicacion')) ubicacion,
  btrim(public.imp_valor(j,'coordenadas')) coordenadas,
  btrim(public.imp_valor(j,'tipo de contacto')) tipo_contacto,
  coalesce(nullif(btrim(public.imp_valor(j,'¿op contesto?')),''),
           btrim(public.imp_valor(j,'¿contesto?'))) contesto,
  coalesce(nullif(btrim(public.imp_valor(j,'reportante')),''),
           btrim(public.imp_valor(j,'quien detecta'))) quien_detecta,
  btrim(public.imp_valor(j,'comentarios')) comentarios,
  btrim(public.imp_valor(j,'no. de siniestro')) no_siniestro,
  btrim(public.imp_valor(j,'ajustador')) ajustador,
  btrim(public.imp_valor(j,'responsabilidad')) responsabilidad,
  coalesce(nullif(btrim(public.imp_valor(j,'cargo a cuenta de')),''),
           btrim(public.imp_valor(j,'genera costo'))) genera_costo
from base),
calc as (select f.*,
  'INC-' || md5(concat_ws('|',operador,fecha_txt,hora,tipo,unidad,no_siniestro)) id_externo,
  case when public.coord_lat(coordenadas) between 14 and 33
        and public.coord_lng(coordenadas) between -118 and -86
       then public.coord_lat(coordenadas) end lat,
  case when public.coord_lat(coordenadas) between 14 and 33
        and public.coord_lng(coordenadas) between -118 and -86
       then public.coord_lng(coordenadas) end lng
from filas f)
insert into public.incidencias
 (id_externo,id_operador,operador,no_empleado,fecha,hora,tipo,unidad,remolque_1,remolque_2,
  ubicacion,coordenadas,lat,lng,tipo_contacto,contesto,quien_detecta,comentarios,no_siniestro,
  ajustador,responsabilidad,genera_costo,corredor,region,estatus,causa_raiz,accion_correctiva,validacion_supervisor,
  motivo_cancelacion)
select c.id_externo,
 (select o.id from public.operadores o
   where upper(btrim(o.nombre))=upper(c.operador) limit 1),
 c.operador,c.no_empleado,public.ts_incidencia(c.fecha_txt,c.hora),c.hora,c.tipo,c.unidad,
 c.remolque_1,c.remolque_2,c.ubicacion,c.coordenadas,c.lat,c.lng,c.tipo_contacto,c.contesto,
 c.quien_detecta,c.comentarios,c.no_siniestro,c.ajustador,c.responsabilidad,c.genera_costo,
 '','Todas','abierta','','','',''
from calc c
where c.operador<>'' or c.unidad<>'' or c.no_siniestro<>''
on conflict (id_externo) do update set
 id_operador=excluded.id_operador, operador=excluded.operador, no_empleado=excluded.no_empleado,
 fecha=excluded.fecha, hora=excluded.hora, tipo=excluded.tipo, unidad=excluded.unidad,
 remolque_1=excluded.remolque_1, remolque_2=excluded.remolque_2, ubicacion=excluded.ubicacion,
 coordenadas=excluded.coordenadas, lat=excluded.lat, lng=excluded.lng,
 tipo_contacto=excluded.tipo_contacto, contesto=excluded.contesto,
 quien_detecta=excluded.quien_detecta, comentarios=excluded.comentarios,
 no_siniestro=excluded.no_siniestro, ajustador=excluded.ajustador,
 responsabilidad=excluded.responsabilidad, genera_costo=excluded.genera_costo;

select count(*) as total_incidencias from public.incidencias;
