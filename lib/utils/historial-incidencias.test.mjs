import assert from 'node:assert/strict';
import { registerHooks } from 'node:module';
import { test } from 'node:test';
import ExcelJS from 'exceljs';

registerHooks({
  resolve: (nombre, ctx, sigue) => sigue(
    nombre.startsWith('@/') ? new URL(`../../${nombre.slice(2)}.ts`, import.meta.url).href
      : /^\.\/[\w-]+$/.test(nombre) && !ctx.parentURL.includes('node_modules') ? `${nombre}.ts` : nombre, ctx)
});
const {
  COLUMNAS_HISTORIAL, FILTROS_VACIOS, contarHistorial, cronologiaHistorial, enHistorial, fechaCierre, fechaHoraHistorial, filaHistorial, filtrarHistorial, ordenarHistorial
} = await import('./historial-incidencias.ts');
const { crearExcelHistorial } = await import('../reportes/excel-historial.ts');

const base = {
  id: '1', folio: 'INC-0001', tipo: 'Descanso', situacion: 'WC', fecha: '2026-12-05', hora: '06:58', unidad: 'T-490', remolque1: 'R-1', remolque2: null,
  ubicacion: 'Tepotzotlán', coordenadas: '19.7161,-99.2236', reporta: 'OPERADOR', comentarios: 'uno\ndos', estatus: 'abierta', estadoVisual: 'Por atender',
  creadoEn: '2026-12-05T13:00:00Z', viajeCodigo: 'V-1', prioridad: 'Media', operador: 'JUAN'
};
const viaje = { codigo: 'V-1', origen: 'Puebla', destino: 'Mérida', remolque1: 'r 1', remolque2: 'R-2' };
const fila = (cambios = {}, v = viaje) => filaHistorial({ ...base, ...cambios }, v);
const filtrar = (lista, f) => filtrarHistorial(lista, { ...FILTROS_VACIOS, ...f }).map((i) => i.folio);

test('corte: desde el 1 de diciembre de 2026 (hora de México), por fecha del evento', () => {
  const en = (fecha, hora, creadoEn = '2026-12-20T00:00:00Z') => enHistorial({ fecha, hora, creadoEn });
  assert.deepEqual([en('2026-12-01', '00:00'), en('2026-11-30', '23:59'), en('16/01/2026', '10:00'), en('02/12/2026', null)], [true, false, false, true]);
  assert.deepEqual([en(null, null, '2026-12-01T06:00:00Z'), en(null, null, '2026-12-01T05:59:00Z'), en(null, null, null)], [true, false, false]);
});

test('fila: remolques del viaje sin repetir, mapa, y nada inventado', () => {
  const i = fila();
  assert.deepEqual(COLUMNAS_HISTORIAL.map((c) => c.valor(i)), [
    'INC-0001', 'Descanso · WC', '05/12/2026 06:58', 'T-490', 'R-1, R-2', 'Tepotzotlán', '19.7161, -99.2236', 'Puebla', 'Mérida', 'OPERADOR · JUAN', 'uno\ndos'
  ]);
  assert.match(i.urlMapa, /query=19\.7161%2C%20-99\.2236$/);
  const vacia = fila({ hora: null, coordenadas: null, unidad: null, remolque1: null, comentarios: null }, null);
  assert.equal(fechaHoraHistorial(vacia), '05/12/2026');
  assert.deepEqual([vacia.tracto, vacia.remolques, vacia.urlMapa, vacia.origen, vacia.comentarios], [null, [], null, null, null]);
});

test('filtros individuales y combinados, contadores y orden', () => {
  const lista = [
    fila(),
    fila({ id: '2', folio: 'INC-0010', fecha: '2026-12-10', estadoVisual: 'En seguimiento', tipo: 'Robo', situacion: null }, null),
    fila({ id: '3', folio: 'INC-0009', fecha: '2026-12-08', estatus: 'cerrada', estadoVisual: 'Cerrada', reporta: 'GPS', reportaNombre: 'Ana López', unidad: 'T-523' })
  ];
  const casos = [
    [{}, 3], [{ desde: '2026-12-08' }, 2], [{ desde: '2026-12-08', hasta: '2026-12-08' }, 1], [{ folio: 'inc0010' }, 1], [{ tipo: 'Robo' }, 1],
    [{ tracto: 't523' }, 1], [{ remolque: 'R-2' }, 2], [{ ubicacion: 'tepotzotlan' }, 3], [{ origen: 'puebla' }, 2], [{ destino: 'merida' }, 2],
    [{ reporta: 'GPS' }, 1], [{ estado: 'En seguimiento' }, 1], [{ reportaNombre: 'lopez' }, 1], [{ reportaNombre: 'juan' }, 2], [{ busqueda: 'ana lopez' }, 1], [{ busqueda: 'mérida' }, 2], [{ destino: 'merida', reporta: 'GPS' }, 1], [{ tipo: 'Robo', reporta: 'GPS' }, 0]
  ];
  for (const [f, n] of casos) assert.equal(filtrar(lista, f).length, n, JSON.stringify(f));
  assert.deepEqual(contarHistorial(lista), { Abierta: 1, 'En seguimiento': 1, Cerrada: 1, Cancelada: 0 });
  const orden = (c, asc) => ordenarHistorial(lista, c, asc).map((i) => i.id);
  assert.deepEqual([orden('fecha', false), orden('folio', true)], [['2', '3', '1'], ['1', '3', '2']]);
  // Sin origen: al final en ambos sentidos.
  assert.deepEqual([orden('origen', true).at(-1), orden('origen', false).at(-1)], ['2', '2']);
});

test('estado: seguimiento o avance del área cuentan como En seguimiento', () => {
  const estado = (cambios) => fila(cambios).estado;
  assert.deepEqual(
    [estado({}), estado({ estadoVisual: 'En proceso' }), estado({ estadoVisual: 'Resuelta' }), estado({ ultimoSeguimientoFecha: '2026-12-06T10:00:00Z' }), estado({ estatus: 'cancelada', estadoVisual: 'Cancelada' })],
    ['Abierta', 'En seguimiento', 'En seguimiento', 'En seguimiento', 'Cancelada']);
});

test('cronología y fecha de cierre: por seguimiento o por el botón de estado; si no consta, null', () => {
  const nota = (id, fechaHora, siguientePaso) => ({ id, fechaHora, siguientePaso, coordinador: 'ANA' });
  const notas = [nota('2', '2026-12-08T10:00:00Z', 'nota'), nota('1', '2026-12-06T10:00:00Z', '[Cerrada] a')];
  const avance = { id: 9, area: 'Seguridad', usuario_nombre: 'LUIS', estado_anterior: 'Resuelta', estado_nuevo: 'Cerrada', cambiado_en: '2026-12-09T10:00:00+00:00' };
  const eventos = cronologiaHistorial(notas, [avance]);
  assert.deepEqual(eventos.map((e) => [e.id, e.persona, e.estado, e.detalle]), [
    ['s1', 'ANA', 'Cerrada', 'a'], ['s2', 'ANA', null, 'nota'], ['a9', 'LUIS', 'Cerrada', 'Resuelta → Cerrada · área Seguridad']
  ]);
  const cerrada = { estado: 'Cerrada', cerradaEn: null };
  assert.equal(fechaCierre({ ...cerrada, cerradaEn: '2026-12-09T10:00:01Z' }, eventos), '2026-12-09T10:00:01Z');
  assert.equal(fechaCierre(cerrada, eventos), avance.cambiado_en);
  assert.equal(fechaCierre(cerrada, cronologiaHistorial(notas, [])), '2026-12-06T10:00:00Z');
  assert.equal(fechaCierre({ estado: 'En seguimiento', cerradaEn: null }, eventos), null);
  assert.equal(fechaCierre(cerrada, cronologiaHistorial(notas.slice(0, 1), [])), null);
});

test('Excel: 500 registros, 11 columnas en orden, comentarios completos y "Sin registro"', async () => {
  const largo = `=1+1 ${'x'.repeat(5000)}`;
  const lista = Array.from({ length: 500 }, (_, n) => fila({ id: String(n), folio: `INC-${n}`, comentarios: n ? 'c' : largo }, n ? viaje : null));
  const libro = new ExcelJS.Workbook();
  await libro.xlsx.load(await crearExcelHistorial(lista));
  const [h] = libro.worksheets;
  assert.equal(h.rowCount, 501);
  assert.deepEqual(h.getRow(1).values.slice(1), COLUMNAS_HISTORIAL.map((c) => c.titulo));
  assert.equal(h.getCell('K2').value, largo);
  assert.equal(h.getCell('H2').value, 'Sin registro');
  assert.equal(h.getCell('C2').value.toISOString(), '2026-12-05T06:58:00.000Z');
  assert.equal(h.getCell('G2').value.text, '19.7161, -99.2236');
  assert.equal(h.getCell('A501').value, 'INC-499');
});
