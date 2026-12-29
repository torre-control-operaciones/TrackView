import assert from 'node:assert/strict';
import { registerHooks } from 'node:module';
import { beforeEach, test } from 'node:test';

const original = {
  id: 'i1', folio: 'INC-1', INCIDENCIA: 'Falla', estatus: 'abierta', estado_operativo: 'En revisión', proximo_seguimiento: '2026-12-23T12:00:00Z'
};
let incidencia, notas, falla;
beforeEach(() => { incidencia = { ...original }; notas = []; falla = null; });

/** Base simulada: `falla` indica qué escritura devuelve error. */
const respuesta = (r) => Object.assign(Promise.resolve(r), {
  eq: () => respuesta(r), or: () => respuesta(r), is: () => respuesta(r), select: () => respuesta(r), single: () => respuesta(r), maybeSingle: () => respuesta(r)
});
const error = { data: null, error: { message: 'sin conexión' } };
globalThis.opSeguimiento = {
  from: (tabla) => ({
    select: () => respuesta({ data: { ...incidencia }, error: null }),
    update: (cambios) => {
      if (falla && falla in cambios) return respuesta(error);
      Object.assign(incidencia, cambios);
      return respuesta({ data: [{ id: 'i1' }], error: null });
    },
    insert: (fila) => {
      if (falla === tabla) return respuesta(error);
      notas.push(fila);
      return respuesta({ data: { ...fila, id: 1 }, error: null });
    }
  })
};

const vecinos = `data:text/javascript,${encodeURIComponent(`
  export const requerirContexto = async () => ({ op: globalThis.opSeguimiento, sesion: { nombre: 'Prueba' } });
  export const verificar = (r) => { if (r.error) throw new Error(r.error.message); return r.data; };
  export const TABLAS = { incidencias: 'INCIDENCIAS', seguimientos: 'SEGUIMIENTOS' }, CACHE = {};
  export class ErrorServicio extends Error { constructor(c, m) { super(m); } }
  export const estadosParaTipo = async () => ['En revisión', 'Cerrada'], calcularProximoSeguimiento = async () => '2026-12-23T13:00:00Z';
  export const esCerrada = (v) => /^cerrad/i.test(v ?? ''), opcionDe = (_, v) => v ?? null, faltantesCierreAseguradora = () => [];
  export const registrarEventoBitacora = async () => {}, registrarCambio = async () => {}, invalidarCache = () => {};
  export const aSeguimiento = (f) => f, valorLegible = (v) => v, textoDuracion = 0, leerTodo = 0, minutosSeguimientoDe = 0;
  export const puedeValidarCierre = () => true;
  export const OPCIONES_GENERO_COSTO = 0, OPCIONES_RESPONSABILIDAD = 0;
`)}`;
registerHooks({
  resolve: (nombre, ctx, sigue) =>
    ctx.parentURL?.endsWith('/seguimientos.service.ts') ? { url: vecinos, shortCircuit: true } : sigue(nombre, ctx)
});
const { registrarSeguimiento } = await import('./seguimientos.service.ts');
const cerrar = () => registrarSeguimiento({ idIncidencia: 'i1', siguientePaso: 'Atendido', estado: 'Cerrada', responsabilidad: 'Afectado' });

test('cerrar guarda el estado y la nota', async () => {
  await cerrar();
  assert.equal(incidencia.estatus, 'cerrada');
  assert.equal(incidencia.proximo_seguimiento, null);
  assert.equal(notas.length, 1);
  assert.equal(notas[0].fecha_limite, null);
});

test('si falla cualquier escritura, la incidencia sigue abierta', async () => {
  for (falla of ['RESPONSABILIDAD', 'estado_operativo', 'SEGUIMIENTOS']) {
    incidencia = { ...original };
    await assert.rejects(cerrar);
    for (const c of ['estatus', 'estado_operativo', 'proximo_seguimiento']) assert.equal(incidencia[c], original[c], `${falla}: ${c}`);
    assert.equal(notas.length, 0);
  }
});
