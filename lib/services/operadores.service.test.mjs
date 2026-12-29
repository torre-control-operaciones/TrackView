import assert from 'node:assert/strict';
import { registerHooks } from 'node:module';
import { beforeEach, test } from 'node:test';

// Se sustituyen la sesión y la base; las validaciones y el armado del cambio son los reales.
const vecinos = `data:text/javascript,${encodeURIComponent(`
  const db = globalThis.dbOperadores = { filas: [], cambio: null, error: null };
  const tabla = () => ({
    select: () => ({ in: () => ({ limit: async () => ({ data: db.filas.slice(0, 1) }) }), range: () => ({ returns: () => db.filas }) }),
    update: (fila) => { db.cambio = fila; return { in: () => ({ select: async () => ({ data: [{ ...db.filas[0], ...fila }], error: db.error }) }) }; }
  });
  export class ErrorServicio extends Error { constructor(codigo, mensaje) { super(mensaje); this.codigo = codigo; } }
  export const requerirContexto = async () => ({ op: { from: tabla } }), obtenerSesion = async () => null, crearClienteOperacion = async () => null;
  export const leerTodo = async (pagina) => pagina(0, 999), verificar = (r) => r.data, col = (c) => c;
  export const sinIndefinidos = (o) => Object.fromEntries(Object.entries(o).filter(([, v]) => v !== undefined));
  export const texto = (v) => (v === null || v === undefined || String(v).trim() === '' ? null : String(v).trim());
  export const TABLAS = { operadores: 'OPERADORES' }, CACHE = {}, TTL_LARGO_MS = 0;
  export const enCache = (_, f) => f(), invalidarCache = () => {}, registrarCambio = async () => {};
`)}`;
const SUSTITUIDOS = /^(server-only|@\/lib\/supabase\/operacion|\.\/(base|contexto|cache|auditoria\.service))$/;
const raiz = new URL('../../', import.meta.url);
registerHooks({
  resolve: (nombre, ctx, sigue) => {
    if (SUSTITUIDOS.test(nombre)) return { url: vecinos, shortCircuit: true };
    if (nombre === 'react') return { url: 'data:text/javascript,export const cache = (f) => f;', shortCircuit: true };
    if (nombre.startsWith('@/')) return sigue(new URL(`${nombre.slice(2)}.ts`, raiz).href, ctx);
    return sigue(/^\.\.?\/.*(?<!\.ts)$/.test(nombre) ? `${nombre}.ts` : nombre, ctx);
  }
});
const { actualizarContactoOperador: actualizar } = await import('./operadores.service.ts');
const db = globalThis.dbOperadores;

beforeEach(() => {
  db.cambio = db.error = null;
  db.filas = [
    { OPERADOR: 'LOPEZ,PENA,ANA', 'NO. EMPLEADO': 24, 'EXP. MED': null },
    { OPERADOR: 'RUIZ MORA LUIS', 'NO. EMPLEADO': 25, 'EXP. MED': null }
  ];
});

test('corrige el nombre (también solo un acento) y guarda el expediente médico', async () => {
  const o = await actualizar('24', { nombre: 'López  Peña Ana', expedienteMedico: 'EM-1' });
  assert.deepEqual(db.cambio, { OPERADOR: 'LÓPEZ PEÑA ANA', 'EXP. MED': 'EM-1' });
  assert.deepEqual([o.nombre, o.expedienteMedico], ['LÓPEZ PEÑA ANA', 'EM-1']);
});

test('no reescribe el nombre si no cambió', async () => {
  await actualizar('24', { nombre: 'LOPEZ PENA ANA', telefono: '5512345678' });
  assert.deepEqual(db.cambio, { TEL: '5512345678' });
});

test('rechaza el nombre vacío y el de otro operador', async () => {
  await assert.rejects(actualizar('24', { nombre: ' , ' }), /obligatorio/);
  await assert.rejects(actualizar('24', { nombre: 'Ruiz Mora Luís' }), /Ya existe un operador/);
  assert.equal(db.cambio, null);
  db.error = { code: '23505' };
  await assert.rejects(actualizar('24', { nombre: 'OTRO NOMBRE' }), /Ya existe un operador/);
});

test('sin la columna EXP. MED los demás datos se siguen guardando', async () => {
  delete db.filas[0]['EXP. MED'];
  await actualizar('24', { telefono: '5512345678', expedienteMedico: null });
  assert.deepEqual(db.cambio, { TEL: '5512345678' });
  await assert.rejects(actualizar('24', { expedienteMedico: 'EM-1' }), /expediente_medico\.sql/);
});
