import assert from 'node:assert/strict';
import { registerHooks } from 'node:module';
import { test } from 'node:test';

registerHooks({
  resolve: (nombre, ctx, sigue) => sigue(nombre === './plantillas' ? './plantillas.ts' : nombre, ctx)
});
const { PLANTILLA_ESTANDAR, bloquesActivos, nombreArchivo, normalizarCampos, plantillasAplicables, separarEstado, textoPdf } = await import('./plantillas.ts');
const { crearPdfIncidencia } = await import('./pdf-incidencia.ts');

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
