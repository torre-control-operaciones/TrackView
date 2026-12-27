import assert from 'node:assert/strict';
import { readFileSync, writeFileSync } from 'node:fs';
import { registerHooks } from 'node:module';
import { test } from 'node:test';
import ExcelJS from 'exceljs';

registerHooks({
  resolve: (nombre, ctx, sigue) => sigue(/^\.\/[\w-]+$/.test(nombre) && !ctx.parentURL.includes('node_modules') ? `${nombre}.ts` : nombre, ctx)
});
const { crearExcelEvento } = await import('./excel-evento.ts');
const { mesesCumplidos } = await import('../utils/fechas.ts');

const logo = (n) => readFileSync(new URL(`../../public/reportes/${n}.png`, import.meta.url));
const equipo = (eco) => ({ eco, placas: 'AAA000', serie: 'SERIE0', color: null, marca: 'MARCA', tipo: '40"', modelo: '2022', motor: 'N/A', poliza: '000-00' });

test('crearExcelEvento: archivo editable con datos, N/A en lo que no lleva y vacío en lo que falta', async () => {
  const datos = {
    folio: 'INC-1',
    operador: {
      noEmpleado: '00001', nombre: 'NOMBRE DEL OPERADOR', nacimiento: '14/09/1984', edad: '42', licencia: 'LIC000', vigencia: '25/04/2026',
      licenciaVigente: false, nss: '01234567890', ingreso: '08/04/2026', anios: '0', meses: '7'
    },
    tracto: equipo('T-0001'), remolque1: equipo('R-001'), remolque2: null,
    fecha: 'JUEVES 03 DE DICIEMBRE 2026', tipo: 'DETENCION POR AUTORIDADES', origen: 'ORIGEN', destino: 'DESTINO', configuracion: 'Sencillo 40"',
    descripcion: '=1+1 DESCRIPCIÓN DEL EVENTO', acciones: Array.from({ length: 10 }, (_, i) => `ACCIÓN ${i}`).join('\n'), situacion: 'EN SEGUIMIENTO',
    ubicacion: 'CALLE EJEMPLO', coordenadas: '19.6, -99.3', noSiniestro: null, ajustador: null
  };
  const archivo = await crearExcelEvento(datos, { sodisa: logo('sodisa'), kimberly: logo('kimberly-clark') });
  if (process.env.SALIDA_EXCEL) writeFileSync(process.env.SALIDA_EXCEL, Buffer.from(archivo));
  const libro = new ExcelJS.Workbook();
  await libro.xlsx.load(archivo);
  const [h] = libro.worksheets;
  const v = (c) => h.getCell(c).value;
  assert.deepEqual([v('C2'), v('A4'), v('C8'), v('C9')], ['NOMBRE DEL OPERADOR', '00001', 'VENCIDA', '01234567890']);
  assert.deepEqual([v('B15'), v('C15'), v('D15'), v('E15'), v('B18')], ['T-0001', 'R-001', 'N/A', 'N/A', null]);
  assert.equal(v('B34'), '=1+1 DESCRIPCIÓN DEL EVENTO'); // texto, no fórmula
  assert.ok(h.getRow(35).height > 150);
  assert.equal(h.getImages().length, 2);
  assert.ok(!h.sheetProtection);
});

test('mesesCumplidos: no cuenta el mes incompleto', () => {
  assert.equal(mesesCumplidos('14/09/1984', '2026-12-03'), 42 * 12 + 2);
  assert.equal(mesesCumplidos('2026-04-08', '2026-12-07'), 7);
  assert.equal(mesesCumplidos(null, '2026-12-03'), null);
});
