import assert from 'node:assert/strict';
import { registerHooks } from 'node:module';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';

registerHooks({
  resolve: (nombre, ctx, sigue) => sigue(
    nombre.startsWith('@/') ? new URL(`../../${nombre.slice(2)}.ts`, import.meta.url).href
      : /^\.\/[\w-]+$/.test(nombre) && !ctx.parentURL.includes('node_modules') ? `${nombre}.ts` : nombre, ctx)
});
const {
  MAX_DIAS_SANCION, PLANTILLA_ESTANDAR, PLANTILLA_OPERADOR, PLANTILLA_SANCION, diasEnLetra, fechaSancion, fechaTermino, plantillasSancion, bloquesActivos, bloquesTabla, filasCronologia, nombreArchivo, nombreArchivoOperador, normalizarCampos, plantillasAplicables, plantillasOperador, separarEstado, textoPdf
} = await import('./plantillas.ts');
const { crearPdfIncidencia } = await import('./pdf-incidencia.ts');
const { crearPdfOperador } = await import('./pdf-operador.ts');
const { crearPdfSancion } = await import('./pdf-sancion.ts');
const { esSancion, evaluarOperador } = await import('../utils/evaluacion-operador.ts');

const p = (id, tipoCodigo, activa = true) => ({ ...PLANTILLA_ESTANDAR, id, tipoCodigo, activa });
const ids = (lista) => lista.map((x) => x.id);

test('plantillasAplicables: la del tipo, luego las generales y al final la estándar', () => {
  const todas = [p('g', null), p('per', 'percance'), p('per2', 'percance'), p('falla', 'falla', false)];
  assert.deepEqual(ids(plantillasAplicables(todas, 'percance')), ['per', 'per2']);
  assert.deepEqual(ids(plantillasAplicables(todas, 'falla')), ['g']);
  assert.deepEqual(ids(plantillasAplicables(todas, null)), ['g']);
  assert.deepEqual(ids(plantillasAplicables([p('g', null, false)], null)), ['estandar']);
});

test('campos, estado del seguimiento, nombre de archivo y caracteres del PDF', () => {
  assert.deepEqual(normalizarCampos(['tracto', 'inventado', 'tipo', 'tipo']), ['tipo', 'tracto']);
  assert.deepEqual(bloquesActivos(['ajustador']).map((b) => b.titulo), ['Aseguradora / siniestro']);
  assert.deepEqual(separarEstado('[Cerrada] N/A'), { estado: 'Cerrada', detalle: 'N/A' });
  assert.deepEqual(separarEstado('sin estado'), { estado: null, detalle: 'sin estado' });
  assert.equal(nombreArchivo('INC-0579', 'MUÑOZ PÉREZ JOSÉ'), 'Reporte_INC-0579_MUNOZ_PEREZ_JOSE.pdf');
  assert.equal(textoPdf('Grúa en sitio 🚛✅ — “ok”\u200b'), 'Grúa en sitio  — “ok”');
});

test('crearPdfIncidencia: todos los seguimientos, varias páginas y solo los bloques activos', () => {
  const datos = {
    folio: 'INC-0579', estado: 'Cerrada', emitido: '8 dic 2026, 12:00', operador: 'JORGE PEREZ',
    valores: Object.fromEntries(PLANTILLA_ESTANDAR.campos.map((c) => [c, `valor ${c}`])),
    seguimientos: Array.from({ length: 80 }, (_, i) => ({ fecha: '8 dic 2026, 03:30', estado: null, usuario: 'C', detalle: `paso-${i + 1}.` }))
  };
  const doc = crearPdfIncidencia(datos, { ...PLANTILLA_ESTANDAR, campos: ['tipo'], incluirFirma: true });
  const pdf = doc.output();
  assert.ok(doc.getNumberOfPages() > 1);
  for (const t of ['paso-1.', 'paso-80.', 'valor tipo', 'Nombre y firma']) assert.ok(pdf.includes(t), t);
  assert.ok(!pdf.includes('valor ajustador'));
});

test('el comentario inicial es el primer registro de la cronología', () => {
  const datos = {
    folio: 'INC-1', estado: 'Abierta', emitido: 'hoy', operador: null,
    valores: { fecha_hora: 'f0', comentarios: ' texto-inicial ' }, seguimientos: [{ fecha: 'f1', estado: null, usuario: 'C', detalle: 'paso-1' }]
  };
  const detalles = (d, p) => filasCronologia(d, { ...PLANTILLA_ESTANDAR, ...p }).map((f) => f.detalle);
  assert.deepEqual(detalles(datos), ['texto-inicial', 'paso-1']);
  assert.deepEqual(detalles(datos, { campos: ['tipo'] }), ['paso-1']);
  assert.deepEqual(detalles(datos, { mostrarSeguimientos: false }), ['texto-inicial']);
  assert.deepEqual(detalles({ ...datos, valores: { comentarios: ' ' } }), ['paso-1']);
  assert.ok(!bloquesTabla(PLANTILLA_ESTANDAR.campos).some((b) => b.titulo === 'Comentario inicial'));
  const pdf = crearPdfIncidencia(datos, PLANTILLA_ESTANDAR).output();
  assert.ok(pdf.includes('texto-inicial') && pdf.includes('2 registros') && !pdf.includes('COMENTARIO INICIAL'));
});

test('las plantillas de operador y de incidencia no se mezclan', () => {
  const op = { ...PLANTILLA_OPERADOR, id: 'op' };
  assert.deepEqual(ids(plantillasAplicables([op, p('g', null)], null)), ['g']);
  assert.deepEqual(ids(plantillasOperador([op, p('g', null)])), ['op']);
  assert.deepEqual(ids(plantillasOperador([{ ...op, activa: false }, p('g', null)])), ['estandar-operador']);
  assert.equal(nombreArchivoOperador('OP-74355', 'MUÑOZ PÉREZ JOSÉ'), 'Reporte_Operador_OP-74355_MUNOZ_PEREZ_JOSE.pdf');
});

test('crearPdfOperador: filtra solo el historial y respeta los bloques', () => {
  const fila = (folio, tipo) => ({ folio, tipo, fecha: 'f', equipo: null, ubicacion: null, prioridad: 'Alta', estado: 'Cerrada', siniestro: null });
  const datos = {
    noEmpleado: 'OP-024', nombre: 'JOSE PEREZ', estatus: 'Activo', emitido: 'hoy',
    generales: [['Edad', '45 cumplidos']], licencia: [['NSS', '12345678901']], emergencia: [],
    sanciones: [{ folio: 'INC-9', fecha: 'f', motivo: 'motivo-sancion' }],
    evaluacion: { periodo: 'periodo-90', generales: [['Incidencias', '77']], kpis: [{ titulo: 'kpi-uno', valor: '88', detalle: 'det' }] },
    incidencias: [fila('INC-1', 'Percance'), fila('INC-2', 'Robo')]
  };
  const todas = crearPdfOperador(datos, PLANTILLA_OPERADOR, null).output();
  for (const t of ['INC-1', 'INC-2', '45 cumplidos', 'motivo-sancion', 'kpi-uno', 'firma del coordinador', 'generado por TrackView']) assert.ok(todas.includes(t), t);
  const percance = crearPdfOperador(datos, { ...PLANTILLA_OPERADOR, bloques: ['evaluacion', 'sanciones', 'incidencias'], incluirFirma: false }, ['Percance']).output();
  for (const t of ['INC-1', 'INC-9', '77', '88']) assert.ok(percance.includes(t), t);
  for (const t of ['INC-2', '12345678901', 'firma del']) assert.ok(!percance.includes(t), t);
});

test('evaluarOperador: solo cuenta el período', () => {
  const ahora = Date.UTC(2026, 11, 24);
  const t = ahora - 86_400_000;
  const inc = (fecha, contesto) => ({ fecha, creadoEn: null, prioridad: 'Alta', tipo: 'Percance', contesto });
  const r = evaluarOperador({
    incidencias: [inc('2026-12-20', 'Sí'), inc('2026-12-21', 'NO'), inc('2026-01-01', 'Sí')],
    seguimientos: [{ fechaHora: '2026-12-20T10:00:00Z' }], viajes: [],
    telemetria: {
      camaras: [], velocidades: [{ t, kmh: 134.6 }, { t: 0, kmh: 200 }], noDisponibles: [],
      estadias: [{ t, minutos: 135, noAutorizada: true, distanciaM: 100, zonaRiesgo: false }, { t, minutos: null, noAutorizada: false, distanciaM: null, zonaRiesgo: true }]
    }
  }, 90, ahora);
  assert.deepEqual([r.incidencias, r.seguimientos, r.viajes], [2, 1, 0]);
  assert.deepEqual(r.kpis.map((k) => k.valor), ['2', 'Sin registros', '1', '50%', '50%', '2h 15m', '1', '1']);
  assert.equal(r.kpis[2].destacado, '135 km/h');
  assert.ok(esSancion({ tipo: 'Sanción laboral' }) && !esSancion({ tipo: 'Percance' }));
});

test('sanción laboral: fecha de término, firmantes de la plantilla y una sola página', () => {
  assert.equal(fechaTermino('2026-08-06', 3), '2026-08-09');
  assert.equal(fechaTermino('2026-12-30', 3), '2027-01-02');
  for (const [inicio, dias] of [['', 3], ['2026-08-06', 0], ['2026-08-06', 1.5], ['2026-08-06', NaN], ['2026-08-06', MAX_DIAS_SANCION + 1]]) assert.equal(fechaTermino(inicio, dias), '');
  assert.equal(fechaSancion('2026-08-06'), 'Agosto 06 2026');
  assert.deepEqual([diasEnLetra(3), diasEnLetra(MAX_DIAS_SANCION)], ['Tres', 'Treinta']);
  const propia = { ...PLANTILLA_SANCION, id: 'san', firmantes: { jefe: 'JEFE-UNO', seguridad: 'SEG-DOS', relaciones: '', gerencia: 'GER-TRES' } };
  assert.deepEqual(ids(plantillasSancion([p('g', null), propia])), ['san']);
  assert.deepEqual(ids(plantillasAplicables([propia], null)), ['estandar']);
  const datos = {
    folio: 'INC-9', emitido: 'hoy', noEmpleado: '74545', trabajador: 'TRABAJADOR-X',
    campos: Array.from({ length: 11 }, (_, i) => [`campo-${i}`, `dato-${i}`])
  };
  const doc = crearPdfSancion(datos, propia, readFileSync(new URL('../../public/reportes/sodisa.png', import.meta.url)));
  const pdf = doc.output();
  assert.equal(doc.getNumberOfPages(), 1);
  for (const t of ['JEFE-UNO', 'SEG-DOS', 'GER-TRES', 'Relaciones industriales', 'TRABAJADOR-X', 'dato-10', 'Nota: Al vencimiento']) assert.ok(pdf.includes(t), t);
});
