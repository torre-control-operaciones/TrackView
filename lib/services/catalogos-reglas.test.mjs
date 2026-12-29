import assert from 'node:assert/strict';
import { test } from 'node:test';
import { minutosDeSituacion, situacionesDeTipo, tipoConSituacion } from './catalogos-reglas.ts';

test('situacionesDeTipo: solo las activas vinculadas al tipo; sin tipo no hay campo', () => {
  const s = (valor, tiposCodigos, activo = true) => ({ id: valor, valor, tiposCodigos, activo, orden: 0 });
  const lista = [s('WC', ['parada', 'desvio']), s('Descanso', ['parada']), s('Vieja', ['parada'], false), s('Suelta', [])];
  assert.deepEqual(situacionesDeTipo(lista, 'parada'), ['WC', 'Descanso']);
  assert.deepEqual(situacionesDeTipo(lista, 'desvio'), ['WC']);
  assert.deepEqual(situacionesDeTipo(lista, 'robo'), []);
  assert.deepEqual(situacionesDeTipo(lista, undefined), []);
});

test('tipoConSituacion: agrega la situación solo si existe', () => {
  assert.equal(tipoConSituacion({ tipo: 'Parada', situacion: 'WC' }), 'Parada · WC');
  assert.equal(tipoConSituacion({ tipo: 'Parada', situacion: null }), 'Parada');
  assert.equal(tipoConSituacion({ tipo: null }), null);
});

test('minutosDeSituacion: regla propia (también inactiva); null si no tiene o no hay situación', () => {
  const s = (valor, tiempoSeguimientoMinutos, activo = true) => ({ id: valor, valor, tiposCodigos: [], activo, orden: 0, tiempoSeguimientoMinutos });
  const lista = [s('Descanso', 480), s('WC', null), s('Vieja', 15, false)];
  assert.equal(minutosDeSituacion(lista, 'Descanso'), 480);
  assert.equal(minutosDeSituacion(lista, 'Vieja'), 15);
  for (const v of ['WC', 'Eliminada', null, undefined]) assert.equal(minutosDeSituacion(lista, v), null);
});
