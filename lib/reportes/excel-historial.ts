/** Historial de incidencias en Excel (ExcelJS, en el navegador). Se carga con import() al pulsar el botón. */
import ExcelJS from 'exceljs';
import { COLUMNAS_HISTORIAL, SIN_REGISTRO, type IncidenciaHistorial } from '@/lib/utils/historial-incidencias';

const ANCHOS = [16, 32, 18, 12, 20, 40, 26, 26, 26, 20, 80];

export async function crearExcelHistorial(incidencias: IncidenciaHistorial[]): Promise<ArrayBuffer> {
  const libro = new ExcelJS.Workbook();
  const h = libro.addWorksheet('Historial de incidencias', { views: [{ state: 'frozen', ySplit: 1 }] });
  h.columns = COLUMNAS_HISTORIAL.map((c, n) => ({ header: c.titulo, width: ANCHOS[n] }));
  h.autoFilter = { from: { row: 1, column: 1 }, to: { row: 1, column: COLUMNAS_HISTORIAL.length } };
  h.getRow(1).eachCell((c) => {
    c.font = { bold: true, color: { argb: 'FFFFFFFF' } };
    c.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF0048F0' } };
    c.alignment = { vertical: 'middle', wrapText: true };
  });
  for (const i of incidencias) {
    const fila = h.addRow(COLUMNAS_HISTORIAL.map((c) => c.valor(i) ?? SIN_REGISTRO));
    fila.alignment = { vertical: 'top', wrapText: true };
    // Fecha real de Excel (se puede ordenar y filtrar), con la hora de México tal cual.
    const fecha = fila.getCell(3);
    fecha.value = new Date(`${i.dia}T${i.hora ?? '00:00'}:00Z`);
    fecha.numFmt = i.hora ? 'dd/mm/yyyy hh:mm' : 'dd/mm/yyyy';
    if (i.coordenadas && i.urlMapa) {
      const c = fila.getCell(7);
      c.value = { text: i.coordenadas, hyperlink: i.urlMapa };
      c.font = { color: { argb: 'FF0563C1' }, underline: true };
    }
  }
  return libro.xlsx.writeBuffer() as unknown as Promise<ArrayBuffer>;
}
