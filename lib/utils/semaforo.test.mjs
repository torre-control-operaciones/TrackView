import assert from 'node:assert/strict';
import { test } from 'node:test';
import { avisosNuevos, semaforo } from './semaforo.ts';

const T = Date.parse('2026-12-23T12:00:00Z');
const en = (ms) => new Date(T + ms).toISOString();
const item = (id, ms) => ({ id, proximoSeguimiento: en(ms), color: semaforo(en(ms), T).color });

test('límites del semáforo: 0 min es rojo y 5 min exactos es amarillo', () => {
  assert.equal(semaforo(en(-1), T).color, 'rojo');
  assert.equal(semaforo(en(0), T).color, 'rojo');
  assert.equal(semaforo(en(1), T).color, 'amarillo');
  assert.equal(semaforo(en(300_000), T).color, 'amarillo');
  assert.equal(semaforo(en(300_001), T).color, 'verde');
  assert.deepEqual(semaforo(null, T), { color: 'verde', ms: null });
});

test('avisa una sola vez por estado y otra al pasar de amarillo a rojo', () => {
  const vistos = new Set();
  const a = item('a', 60_000);
  assert.equal(avisosNuevos([a, item('v', -60_000), item('ok', 600_000)], vistos, true).length, 1);
  assert.equal(avisosNuevos([a], vistos, false).length, 0);
  assert.equal(avisosNuevos([{ ...a, color: 'rojo' }], vistos, false).length, 1);
  assert.equal(avisosNuevos([{ ...a, color: 'rojo' }], vistos, false).length, 0);
  assert.equal(avisosNuevos([item('v', -60_000)], vistos, false).length, 0);
  assert.equal(avisosNuevos([item('v', 120_000)], vistos, false).length, 1);
});
