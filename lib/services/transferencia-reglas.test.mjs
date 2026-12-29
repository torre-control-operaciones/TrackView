import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  accionesArea, cumplimientoArea, indicadoresPorArea, textoMeta, textoReloj, tiemposArea
} from './transferencia-reglas.ts';

const h = (hora) => `2026-12-28T${hora}:00Z`;
const base = { areaEscalamiento: 'Seguridad', estatus: 'abierta', transferidaEn: h('08:00'), metaRespuestaAreaMin: 10, metaResolucionAreaMin: 120 };

test('ejemplo de la solicitud: respuesta 12 min (fuera por 2) y resolución 1 h 20 min (dentro)', () => {
  const t = tiemposArea({ ...base, atendidaAreaEn: h('08:12'), resueltaAreaEn: h('09:20') }, new Date(h('15:00')));
  assert.equal(textoMeta(t.respuesta), 'Fuera de meta por 2 min');
  assert.equal(textoReloj(t.resolucion.minutos), '01 h 20 min');
  assert.equal(textoMeta(t.resolucion), 'Dentro de meta');
  assert.equal(cumplimientoArea(t), 'excedida');
});

test('en proceso la resolución sigue corriendo; amarillo desde el 80 % y rojo al exceder', () => {
  const nivel = (hora) => tiemposArea({ ...base, atendidaAreaEn: h('08:05') }, new Date(h(hora))).resolucion;
  assert.deepEqual([nivel('09:35').nivel, nivel('09:36').nivel, nivel('10:00').nivel, nivel('10:01').nivel], ['dentro', 'por_vencer', 'por_vencer', 'excedida']);
  assert.equal(nivel('10:01').terminado, false);
  assert.equal(textoMeta({ minutos: 90.7, meta: 10, terminado: true, nivel: 'excedida' }), 'Fuera de meta por 1 h 20 min');
  assert.equal(textoMeta({ minutos: 10.3, meta: 10, terminado: true, nivel: 'excedida' }), 'Fuera de meta por menos de 1 min');
});

test('rechazada: sin hora de resolución vuelve a contar desde la asignación original', () => {
  assert.equal(tiemposArea({ ...base, atendidaAreaEn: h('08:05'), resueltaAreaEn: null }, new Date(h('11:00'))).resolucion.minutos, 180);
});

test('sin meta se mide igual; cerrada sin registro no sigue corriendo; sin área no hay tiempos', () => {
  const t = tiemposArea({ ...base, metaRespuestaAreaMin: null, metaResolucionAreaMin: null }, new Date(h('09:00')));
  assert.equal(t.resolucion.minutos, 60);
  assert.equal(textoMeta(t.resolucion), 'Sin meta definida');
  assert.equal(tiemposArea({ ...base, estatus: 'cerrada', atendidaAreaEn: h('08:05') }, new Date(h('09:00'))).resolucion, null);
  assert.equal(tiemposArea({ ...base, areaEscalamiento: null }), null);
});

test('un avance por clic; solo quien valida cierra o rechaza', () => {
  assert.deepEqual(accionesArea('Por atender', true, false), ['En proceso']);
  assert.deepEqual(accionesArea('En proceso', true, false), ['Resuelta']);
  assert.deepEqual(accionesArea('Resuelta', true, false), []);
  assert.deepEqual(accionesArea('Resuelta', true, true), ['Cerrada', 'En proceso']);
  assert.deepEqual(accionesArea('Cerrada', true, true), []);
});

test('indicadores: las pendientes no alteran promedios pero sí cuentan como excedidas', () => {
  const ahora = new Date(h('20:00'));
  const fila = (estado, d) => ({ estado, tiempos: tiemposArea({ ...base, ...d }, ahora) });
  const [a] = indicadoresPorArea([
    fila('Cerrada', { estatus: 'cerrada', atendidaAreaEn: h('08:10'), resueltaAreaEn: h('09:00') }),
    fila('Resuelta', { areaEscalamiento: 'SEGURIDAD', atendidaAreaEn: h('08:20'), resueltaAreaEn: h('11:00') }),
    fila('Por atender', {})
  ]);
  assert.deepEqual(
    [a.total, a.porAtender, a.resueltas, a.cerradas, a.promedioRespuesta, a.promedioResolucion, a.cumplimientoRespuesta, a.cumplimientoResolucion, a.excedidas],
    [3, 1, 1, 1, 15, 120, 50, 50, 2]);
});
