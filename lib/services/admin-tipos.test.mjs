import assert from 'node:assert/strict';
import { registerHooks } from 'node:module';
import { beforeEach, test } from 'node:test';

// Base en memoria: solo lo que usa Administrar › Tipos de incidencia y reglas.
let tablas;
let escrituras;
globalThis.baseTipos = {
  from: (tabla) => {
    const consulta = (accion, valor) => {
      const filtros = [];
      const q = {
        select: () => q,
        eq: (c, v) => { filtros.push((f) => f[c] === v); return q; },
        then: (ok) => {
          const filas = tablas[tabla].filter((f) => filtros.every((x) => x(f)));
          if (accion !== 'select') escrituras.push({ tabla, accion, valor });
          if (accion === 'insert') tablas[tabla].push({ id: `n${tablas[tabla].length}`, ...valor });
          if (accion === 'update') filas.forEach((f) => Object.assign(f, valor));
          return Promise.resolve({ data: filas, error: null }).then(ok);
        }
      };
      return q;
    };
    return { select: () => consulta('select'), insert: (v) => consulta('insert', v), update: (v) => consulta('update', v) };
  }
};

const falso = (codigo) => ({ url: `data:text/javascript,${encodeURIComponent(codigo)}`, shortCircuit: true });
const FALSOS = {
  'server-only': '',
  '@/lib/supabase/operacion': 'export const crearAdminOperacion = () => globalThis.baseTipos;',
  '@/lib/auth/perfil': 'export const normalizarPerfil = (p) => p;',
  '@/lib/auth/modulos': `export const CLAVE_ADMINISTRAR = '', MODULOS_APP = [], esCuentaPanelesPropios = 0, esDesarrollador = 0, esRolTotal = 0,
    modulosPermitidos = 0, puedeAdministrar = 0;`,
  '@/lib/auth/areas': `export const AREA_SIN_ASIGNAR = '', TODAS_LAS_AREAS = '', areasIncidenciasPermitidas = 0, normalizarAreasGuardar = 0;`,
  './base': `export class ErrorServicio extends Error { constructor(codigo, mensaje) { super(mensaje); this.codigo = codigo; } }
    export const TABLAS = { catTiposIncidencia: 'tipos', catOpciones: 'opciones', incidencias: 'incidencias' }, verificar = (r) => r.data;`,
  './contexto': 'export const requerirContexto = async () => ({});',
  './cache': 'export const CACHE = {}, TTL_LARGO_MS = 0, invalidarCache = () => {}, enCache = 0;',
  './auditoria.service': 'export const registrarCambio = async () => {};',
  './admin-reglas': 'export const NOMBRE_ROL = {}, ROLES_USUARIO = [];'
};
registerHooks({
  resolve(nombre, ctx, sigue) {
    if (nombre in FALSOS && ctx.parentURL?.endsWith('.service.ts')) return falso(FALSOS[nombre]);
    return sigue(nombre.startsWith('./') && !/\.\w+$/.test(nombre.replace('.service', '')) ? `${nombre}.ts` : nombre, ctx);
  }
});
const { cambiarSituacionesTipo, crearTipoIncidencia, editarTipoIncidencia, guardarAreaTipo } = await import('./admin.service.ts');

const REGLA = { transferenciaAutomatica: false, areaDestino: null, metaMinutos: null, metaResolucionMinutos: null };
const NADA = { agregar: [], quitar: [], nuevas: [] };
const TIPO = {
  codigo: 'robo', descripcion: 'Robo', critica: false, severidad: 'alto', tiempoSeguimientoMinutos: 20, area: null, transferencia: REGLA, situaciones: NADA
};

beforeEach(() => {
  escrituras = [];
  const s = (id, valor, tipos_codigos) => ({ id, catalogo: 'situaciones_incidencia', valor, tipos_codigos, activo: true, orden: 1, tiempo_seguimiento_minutos: 30 });
  tablas = {
    tipos: [{ codigo: 'parada', descripcion: 'Parada', critica: false, severidad: 'medio', tiempo_seguimiento_minutos: 30 }],
    opciones: [s('s1', 'WC', ['parada', 'otro']), s('s2', 'Descanso', ['otro'])]
  };
});

test('crear: tipo, área, transferencia y situaciones quedan guardados', async () => {
  await crearTipoIncidencia({
    ...TIPO, area: 'trafico', transferencia: { ...REGLA, transferenciaAutomatica: true, areaDestino: 'SIS', metaMinutos: 15 },
    situaciones: { agregar: ['s2'], quitar: [], nuevas: ['Toma de alimentos'] }
  });
  const t = tablas.tipos[1];
  assert.equal(t.area, 'Tráfico');
  assert.deepEqual([t.transferencia_automatica, t.area_transferencia_auto, t.meta_respuesta_area_minutos], [true, 'SIS', 15]);
  assert.deepEqual(tablas.opciones[1].tipos_codigos, ['otro', 'robo']);
  assert.deepEqual([tablas.opciones[2].valor, tablas.opciones[2].tipos_codigos], ['Toma de alimentos', ['robo']]);
});

test('datos no válidos: no se escribe nada', async () => {
  await assert.rejects(crearTipoIncidencia({ ...TIPO, transferencia: { ...REGLA, transferenciaAutomatica: true } }), /área destino/);
  await assert.rejects(crearTipoIncidencia({ ...TIPO, area: 'Inventada' }), /un área de la lista/);
  await assert.rejects(crearTipoIncidencia({ ...TIPO, situaciones: { ...NADA, nuevas: ['x'] } }), /Situación/);
  assert.deepEqual(escrituras, []);
});

test('sin área ni transferencia no se envían esas columnas (pueden faltar en la base)', async () => {
  await crearTipoIncidencia(TIPO);
  await editarTipoIncidencia('parada', { ...TIPO, descripcion: 'Parada larga' });
  for (const { valor } of escrituras) assert.ok(!('area' in valor) && !('transferencia_automatica' in valor));
});

test('quitar una situación conserva sus demás tipos y su regla de tiempo', async () => {
  await cambiarSituacionesTipo('parada', { ...NADA, quitar: ['s1'] });
  assert.deepEqual(escrituras, [{ tabla: 'opciones', accion: 'update', valor: { tipos_codigos: ['otro'] } }]);
});

test('guardarAreaTipo: cambia solo el área; sin cambio no escribe', async () => {
  await guardarAreaTipo('parada', 'SIS');
  await guardarAreaTipo('parada', 'SIS');
  assert.deepEqual(escrituras.map((e) => e.valor), [{ area: 'SIS' }]);
});
