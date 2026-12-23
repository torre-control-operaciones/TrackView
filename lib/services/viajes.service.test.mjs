import assert from 'node:assert/strict';
import { registerHooks } from 'node:module';
import { test } from 'node:test';

const viajes = [
  { id: 1, codigo: 'V-1', no_empleado: '0024', estatus: 'En curso' },
  { id: 2, codigo: 'V-2', no_empleado: '24', estatus: 'Programado' },
  { id: 3, codigo: 'V-3', no_empleado: '99', estatus: 'En curso' },
  { id: 4, codigo: 'V-4', no_empleado: '24', estatus: 'En curso' }, // el nuevo
  { id: 5, codigo: 'V-5', no_empleado: '24', estatus: 'En curso' }  // alta simultánea, posterior
];

/** Imita la consulta de Supabase: aplica los filtros reales del servicio sobre `viajes`. */
function consulta(cambios, filas = viajes) {
  return {
    in: (c, v) => consulta(cambios, filas.filter((f) => v.includes(f[c]))),
    neq: (c, v) => consulta(cambios, filas.filter((f) => f[c] !== v)),
    lt: (c, v) => consulta(cambios, filas.filter((f) => f[c] < v)),
    select: async () => ({ data: filas.map((f) => Object.assign(f, cambios)), error: null })
  };
}
globalThis.opPrueba = { from: () => ({ update: (cambios) => consulta(cambios) }) };

// Los módulos vecinos del servicio (sesión, auditoría, caché...) se sustituyen; el servicio es el real.
const vecinos = `data:text/javascript,${encodeURIComponent(`
  export const requerirContexto = async () => ({ op: globalThis.opPrueba });
  export const variantesEmpleado = (n) => [n, n.padStart(4, '0')];
  export const verificar = (r) => r.data;
  export const TABLAS = { viajes: 'viajes' }, CACHE = {};
  export const registrarCambio = async () => {}, invalidarCache = () => {};
  export const ErrorServicio = Error, sinIndefinidos = 0, cargarIndiceFlota = 0, aViaje = 0;
  export const claveEco = 0, normalizarNumeroEmpleado = 0;
`)}`;
registerHooks({
  resolve: (nombre, ctx, sigue) =>
    ctx.parentURL?.endsWith('/viajes.service.ts') ? { url: vecinos, shortCircuit: true } : sigue(nombre, ctx)
});
const { finalizarViajesAnteriores } = await import('./viajes.service.ts');

test('solo se finaliza el viaje anterior abierto del operador', async () => {
  await finalizarViajesAnteriores('24', { id: 4, codigo: 'V-4' });
  assert.deepEqual(viajes.filter((v) => v.estatus === 'Finalizado').map((v) => v.codigo), ['V-1']);
});
