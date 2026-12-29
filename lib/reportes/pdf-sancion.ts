/** Solicitud de sanción laboral en PDF (jsPDF + autoTable, en el navegador). Se carga con import() al generarla. */
import type { jsPDF } from 'jspdf';
import { autoTable } from 'jspdf-autotable';
import { AZUL, BLANCO, GRIS, LINEA, MARGEN, MARINO, SUAVE, crearDocumento, encabezado, finTabla, firmas, pies, valor } from './pdf-base';
import { FIRMANTES_SANCION, textoPdf, type DatosSancion, type PlantillaReporte } from './plantillas';

const ALTO_RENGLON_FIRMAS = 30;

/** `logo`: PNG de Sodisa (135 x 42), va en el recuadro blanco del encabezado. */
export function crearPdfSancion(datos: DatosSancion, plantilla: PlantillaReporte, logo: Uint8Array): jsPDF {
  // La nota va en el cuerpo, como en el formato de la empresa; no se repite en el pie.
  const sinPie = { textoPie: '' };
  const { doc, ancho, alto, util, margen } = crearDocumento(`${plantilla.titulo} ${datos.trabajador}`, sinPie);
  let y = encabezado(doc, plantilla, { etiqueta: '', texto: '' }, [
    [datos.trabajador, `Folio: ${datos.folio}`],
    [`No. de empleado: ${datos.noEmpleado}`, `Emitido: ${datos.emitido}`]
  ]);
  doc.addImage(logo, 'PNG', ancho - MARGEN - 43.3, 7, 38.6, 12);

  autoTable(doc, {
    startY: y, margin: margen, theme: 'grid', rowPageBreak: 'avoid',
    head: [[{ content: 'DATOS DE LA SANCIÓN', colSpan: 2 }]],
    body: [...datos.campos, ['Nombre del jefe', plantilla.firmantes.jefe] as const].map(([nombre, v]) => [nombre, valor(v)]),
    styles: { font: 'helvetica', fontSize: 9.5, cellPadding: 1.9, textColor: MARINO, lineColor: LINEA, lineWidth: 0.2, valign: 'middle' },
    headStyles: { fillColor: AZUL, textColor: BLANCO, fontStyle: 'bold', fontSize: 8.5, lineWidth: 0 },
    columnStyles: { 0: { cellWidth: 52, fillColor: SUAVE, textColor: GRIS }, 1: { cellWidth: util - 52, fontStyle: 'bold' } }
  });
  y = finTabla(doc);

  doc.setFont('helvetica', 'normal').setFontSize(9);
  const nota: string[] = plantilla.textoPie ? doc.splitTextToSize(`Nota: ${textoPdf(plantilla.textoPie)}`, util) : [];
  const textos = [
    `${datos.trabajador}\nTrabajador`,
    ...FIRMANTES_SANCION.map((f) => `${plantilla.firmantes[f.clave]}\n${f.puesto}`)
  ].map(textoPdf); // sin nombre capturado queda solo el puesto
  // Las firmas y la nota no se separan entre páginas.
  if (y + 3 * ALTO_RENGLON_FIRMAS + 12 + nota.length * 4 > alto - margen.bottom) { doc.addPage(); y = MARGEN; }
  for (let i = 0; i < textos.length; i += 2) {
    firmas(doc, y, 0, textos.slice(i, i + 2));
    y += ALTO_RENGLON_FIRMAS;
  }
  doc.setFont('helvetica', 'normal').setFontSize(9).setTextColor(...MARINO).text(nota, MARGEN, y + 12);
  pies(doc, sinPie, `${datos.folio} · Documento generado por TrackView`);
  return doc;
}
