import assert from 'node:assert/strict';
import { registerHooks } from 'node:module';
import { mock, test } from 'node:test';

const inc = (id, INCIDENCIA, creado_en, estatus = 'cerrada') => ({ id, INCIDENCIA, creado_en, estatus });
globalThis.filasAnalisis = {
  INCIDENCIAS: [
    inc('a', 'Falla mecánica', '2026-12-22T15:00:00Z', 'abierta'),
    inc('b', 'CAMARA OBSTRUIDA', '2026-12-22T02:21:00Z'), // 21/12 en México
    inc('c', 'robo_consumado', '2026-12-22T18:00:00Z'),
    inc('d', 'Tipo eliminado', '2026-12-22T18:00:00Z'), // ya no está en el catálogo
    inc('e', 'Falla mecánica', '2026-12-01T18:00:00Z') // fuera de los 14 días
  ],
  SEGUIMIENTOS: [{ id_incidencia: 'a', fecha_hora: '2026-12-22T16:00:00Z', coordinador: 'Ana', fecha_limite: null }]
};

// Se sustituyen la sesión, la base y los índices; el cálculo es el real.
const vecinos = `data:text/javascript,${encodeURIComponent(`
  const consulta = (filas) => new Proxy({}, { get: (_, k) => (k === 'filas' ? filas : () => consulta(filas)) });
  export const requerirContexto = async () => ({ sesion: { usuarioId: 'u', areasIncidencias: globalThis.areasUsuario }, op: { from: (t) => consulta(globalThis.filasAnalisis[t]) } });
  export const leerTodo = async (pagina) => pagina(0, 999).filas;
  export const TABLAS = { incidencias: 'INCIDENCIAS', seguimientos: 'SEGUIMIENTOS' }, col = (c) => c;
  export const listarTiposIncidencia = async () => [
    { codigo: 'falla', descripcion: 'Falla mecánica', tiempoSeguimientoMinutos: 60 },
    { codigo: 'camara_tapada', descripcion: 'Cámara obstruida', tiempoSeguimientoMinutos: 0 },
    { codigo: 'robo_consumado', descripcion: 'Robo consumado', tiempoSeguimientoMinutos: 0 }
  ];
  export const listarSituaciones = async () => [{ valor: 'Con regla', tiempoSeguimientoMinutos: 30 }];
  export const listarOpciones = async () => [], CACHE = {}, TTL_CORTO_MS = 0;
  export const leerTablaAnalisis = async (t) => globalThis.filasAnalisis[t];
  export const enCache = (_, calcular) => calcular(), medir = enCache;
  export const ubicarVarios = async () => new Map(), cargarIndiceOperadores = async () => globalThis.indiceOperadores ?? null;
`)}`;
const SUSTITUIDOS = /^(server-only|\.\/(base|contexto|cache|catalogos\.service|flota\.service|geocodificacion\.service|operadores\.service))$/;
const raiz = new URL('../../', import.meta.url);
registerHooks({
  resolve: (nombre, ctx, sigue) => {
    if (SUSTITUIDOS.test(nombre)) return { url: vecinos, shortCircuit: true };
    if (nombre === '@/components/ficha-360/comunes') nombre = '@/lib/utils/fechas';
    if (nombre.startsWith('@/')) return sigue(new URL(`${nombre.slice(2)}.ts`, raiz).href, ctx);
    return sigue(/^\.\.?\/.*(?<!\.ts)$/.test(nombre) ? `${nombre}.ts` : nombre, ctx);
  }
});
const { analisisEstadias, analisisIncidencias, analisisSeguimiento, normalizarFiltrosOperativos } = await import('./analisis-operativo.service.ts');

test('la tendencia cuenta cada incidencia capturada una vez, sin sus seguimientos ni alterar los demás indicadores', async () => {
  mock.timers.enable({ apis: ['Date'], now: Date.parse('2026-12-23T18:00:00Z') });
  const d = await analisisSeguimiento();
  const porDia = Object.fromEntries(d.tendencia.dias.map((dia, i) => [dia, d.tendencia.valores[i]]));
  assert.equal(porDia['21/12'], 1);
  assert.equal(porDia['22/12'], 3);
  assert.equal(d.tendencia.valores.reduce((a, b) => a + b), 4);
  assert.deepEqual(d.coordinadores.map((c) => c.mes), [1]);
  assert.equal(d.kpis.activas, 1);
});

test('los tiempos por área salen de los registros reales y cuentan aparte las abiertas fuera de meta', async () => {
  mock.timers.reset();
  mock.timers.enable({ apis: ['Date'], now: Date.parse('2026-12-23T18:00:00Z') });
  const previas = globalThis.filasAnalisis.INCIDENCIAS;
  const asignada = (id, estatus, extra) => ({
    ...inc(id, 'falla mecanica', '2026-12-23T10:00:00Z', estatus), area_escalamiento: 'Mantenimiento', transferida_en: '2026-12-23T10:00:00Z',
    meta_respuesta_aplicada_min: 30, meta_resolucion_aplicada_min: 240, ...extra
  });
  const enProceso = { atendida_area_en: '2026-12-23T10:20:00Z' };
  globalThis.filasAnalisis.INCIDENCIAS = [
    asignada('1', 'cerrada', { ...enProceso, resuelta_area_en: '2026-12-23T12:00:00Z' }),
    asignada('2', 'abierta'),
    asignada('3', 'abierta', { ...enProceso, area_escalamiento: 'MANTENIMIENTO' }),
    asignada('4', 'abierta', { ...enProceso, resuelta_area_en: '2026-12-23T17:00:00Z' }), // resuelta tarde: ya no corre
    asignada('5', 'abierta', { area_escalamiento: 'Seguridad', meta_respuesta_aplicada_min: null, meta_resolucion_aplicada_min: null }),
    asignada('6', 'cancelada'),
    asignada('7', 'abierta', { INCIDENCIA: 'Robo consumado' }), // solo registro: no la atiende un área
    asignada('8', 'cerrada', { INCIDENCIA: 'Robo consumado', situacion: 'Con regla' }) // la situación sí tiene regla
  ];
  const d = await analisisSeguimiento();
  globalThis.areasUsuario = ['Seguridad'];
  const restringido = await analisisSeguimiento();
  globalThis.areasUsuario = undefined;
  globalThis.filasAnalisis.INCIDENCIAS = previas;
  assert.deepEqual(d.tiemposArea.mediciones.map((m) => [m.areaEscalamiento, m.tipo, m.estado]), [
    ['Mantenimiento', 'Falla mecánica', 'Cerrada'],
    ['Mantenimiento', 'Falla mecánica', 'Por atender'],
    ['Mantenimiento', 'Falla mecánica', 'En proceso'],
    ['Mantenimiento', 'Falla mecánica', 'Resuelta'],
    ['Seguridad', 'Falla mecánica', 'Por atender'],
    ['Mantenimiento', 'Robo consumado', 'Cerrada']
  ]);
  // Los promedios son globales, pero solo viajan los folios de las áreas del usuario.
  assert.deepEqual(d.tiemposArea.mediciones.map((m) => m.visible?.id), ['1', '2', '3', '4', '5', '8']);
  assert.deepEqual(restringido.tiemposArea.mediciones.map((m) => m.visible?.id), [undefined, undefined, undefined, undefined, '5', undefined]);
  assert.equal(restringido.fueraDeMeta.total, 0);
  assert.deepEqual(d.fueraDeMeta, { total: 2, sinAtender: 1, sinResolver: 1 });
});

test('el comparativo anual suma los tipos elegidos y solo ignora el rango de fechas', async () => {
  mock.timers.reset();
  mock.timers.enable({ apis: ['Date'], now: Date.parse('2026-12-23T18:00:00Z') });
  const contar = async (tipo) => {
    const d = await analisisIncidencias(normalizarFiltrosOperativos({ desde: '2026-12-20', hasta: '2026-12-23', tipo }));
    return [d.fiscal.actual.total, d.tendencia.total, d.kpis.total];
  };
  assert.deepEqual(await contar(undefined), [5, 5, 4]);
  assert.deepEqual(await contar('Falla mecánica'), [2, 2, 1]); // el del 1/12 queda fuera del rango
  assert.deepEqual(await contar(['Falla mecánica', 'Tipo eliminado']), [3, 3, 2]);
});

test('cada estadía del mapa muestra inicio, término y duración, y conserva los minutos para destacar la mayor', async () => {
  const estadia = (Operador, min, horaFin) => ({
    Operador, 'Fecha Inicio': '9/12/2026', 'Hora Inicio': '0:07:53', 'Fecha Fin': '10/12/2026', 'Hora Fin': horaFin,
    'Duracion (min)': min, Lugar: 'No autorizado', 'Tipo de Zona': 'ZONA RIESGO', Estado: 'No autorizado', Latitud: 20.79, Longitud: -100.42
  });
  globalThis.filasAnalisis.ESTADIAS = [estadia('Ana Ruiz', 1498, '1:05:53'), estadia('Luis Mora', 2000, null)];
  const d = await analisisEstadias(normalizarFiltrosOperativos({ desde: '2026-12-01', hasta: '2026-12-23' }));
  const [mayor, menor] = d.riesgo.marcadores;
  assert.deepEqual([mayor.duracionMin, menor.duracionMin], [2000, 1498]);
  assert.ok(menor.lineas.includes('Inicio de la parada: 09/12/2026 00:07'));
  assert.ok(menor.lineas.includes('Término de la parada: 10/12/2026 01:05'));
  assert.ok(menor.lineas.includes('Duración: 24:58 h'));
  assert.ok(mayor.lineas.includes('Término de la parada: 10/12/2026')); // sin hora registrada no se inventa
});

test('los percances se comparan con las mismas fechas del año anterior', async () => {
  const p = (id, creado_en, costo, tipo = 'Percance') => ({ ...inc(id, tipo, creado_en), 'GENERO COSTO': costo });
  globalThis.filasAnalisis.INCIDENCIAS = [
    p('1', '2026-11-10T18:00:00Z', 'CON COSTO'),
    p('2', '2026-12-10T18:00:00Z', null),
    p('3', '2025-11-10T18:00:00Z', 'CON COSTO'),
    p('4', '2025-12-10T18:00:00Z', 'SIN COSTO'),
    p('5', '2025-12-28T18:00:00Z', 'CON COSTO'), // después del corte: no se compara contra un mes completo
    p('6', '2025-11-11T18:00:00Z', 'CON COSTO', 'Falla mecánica'),
    p('7', '2024-11-10T18:00:00Z', 'CON COSTO')
  ];
  const { percances: { actual, anterior }, kpis } = await analisisIncidencias(normalizarFiltrosOperativos({ desde: '2026-11-01', hasta: '2026-12-23' }));
  assert.deepEqual([actual.meses, anterior.meses], [['nov 2026', 'dic 2026'], ['nov 2025', 'dic 2025']]);
  assert.deepEqual([actual.conCosto, actual.sinCosto, actual.sinDato], [[1, 0], [0, 0], [0, 1]]);
  assert.deepEqual([anterior.conCosto, anterior.sinCosto, anterior.sinDato], [[1, 0], [0, 1], [0, 0]]);
  assert.deepEqual(anterior.total, { con: 1, sin: 1, sinDato: 0 });
  assert.equal(anterior.rango, '01/11/2025 – 23/12/2025');
  assert.equal(kpis.total, 2); // el año anterior no altera los demás indicadores
  const bisiesto = await analisisIncidencias(normalizarFiltrosOperativos({ desde: '2024-02-01', hasta: '2024-02-29' }));
  assert.equal(bisiesto.percances.anterior.rango, '01/02/2023 – 28/02/2023');
});

test('las incidencias guardadas con el nombre anterior se agrupan con el nombre corregido del catálogo', async (t) => {
  t.after(() => { globalThis.indiceOperadores = null; });
  const operador = { clave: '24', nombre: 'LOPEZ MAGAÑA VENANCIO' };
  globalThis.indiceOperadores = { operadores: [operador], porClave: new Map([['24', operador]]) };
  const de = (id, OPERADOR) => ({ ...inc(id, 'Falla mecánica', '2026-12-22T18:00:00Z'), OPERADOR, 'NO. EMPLEADO': 24 });
  globalThis.filasAnalisis.INCIDENCIAS = [de('1', 'LOPEZ MAGA A VENANCIO'), de('2', 'LOPEZ MAGAÑA VENANCIO')];
  const d = await analisisIncidencias(normalizarFiltrosOperativos({ desde: '2026-12-20', hasta: '2026-12-23', operador: operador.nombre }));
  assert.equal(d.kpis.total, 2);
});
