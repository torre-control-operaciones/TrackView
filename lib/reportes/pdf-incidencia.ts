/**
 * Reporte PDF de una incidencia (jsPDF + autoTable, en el navegador). Se carga
 * con import() al pulsar el botón para no pesar en el resto de la aplicación.
 */
import type { jsPDF } from 'jspdf';
import { autoTable, type CellInput, type RowInput } from 'jspdf-autotable';
import { AZUL, BLANCO, GRIS, LINEA, MARGEN, MARINO, SUAVE, crearDocumento, encabezado, finTabla, firmas, pies, valor } from './pdf-base';
import { bloquesTabla, filasCronologia, textoPdf, type CampoReporte, type DatosReporte, type PlantillaReporte } from './plantillas';

export function crearPdfIncidencia(datos: DatosReporte, plantilla: PlantillaReporte): jsPDF {
  const { doc, ancho, alto, util, margen } = crearDocumento(`${plantilla.titulo} ${datos.folio}`, plantilla);
  let y = encabezado(doc, plantilla, { etiqueta: 'FOLIO', texto: datos.folio }, [
    [`Estado actual: ${datos.estado}`, `Emitido: ${datos.emitido}`]
  ]);

  /* ── Parte 1: información inicial ── */
  for (const bloque of bloquesTabla(plantilla.campos)) {
    autoTable(doc, {
      startY: y, margin: margen, theme: 'grid', rowPageBreak: 'avoid',
      head: [[{ content: bloque.titulo.toUpperCase(), colSpan: 4 }]],
      body: filasDatos(bloque.campos, datos),
      styles: { font: 'helvetica', fontSize: 9, cellPadding: 1.9, textColor: MARINO, lineColor: LINEA, lineWidth: 0.2, valign: 'middle' },
      headStyles: { fillColor: AZUL, textColor: BLANCO, fontStyle: 'bold', fontSize: 8.5, lineWidth: 0 },
      columnStyles: { 0: { cellWidth: 33 }, 1: { cellWidth: util / 2 - 33 }, 2: { cellWidth: 33 }, 3: { cellWidth: util / 2 - 33 } }
    });
    y = finTabla(doc) + 3.5;
  }

  /* ── Parte 2: cronología de seguimientos ── */
  const cronologia = filasCronologia(datos, plantilla);
  if (plantilla.mostrarSeguimientos || cronologia.length) {
    // El título no se queda solo al final de la página.
    if (y + 28 > alto - margen.bottom) { doc.addPage(); y = MARGEN; }
    doc.setFont('helvetica', 'bold').setFontSize(11.5).setTextColor(...MARINO);
    doc.text('Cronología de seguimientos', MARGEN, y + 5);
    const n = cronologia.length;
    doc.setFont('helvetica', 'normal').setFontSize(8.5).setTextColor(...GRIS);
    doc.text(`${n} ${n === 1 ? 'registro' : 'registros'}`, ancho - MARGEN, y + 5, { align: 'right' });
    autoTable(doc, {
      startY: y + 8, margin: margen, theme: 'striped', rowPageBreak: 'avoid',
      head: [['#', 'Fecha y hora', 'Estado', 'Coordinador / Usuario', 'Detalle de la actualización']],
      body: n
        ? cronologia.map((s, i) => [i + 1, textoPdf(s.fecha), valor(s.estado), valor(s.usuario), valor(s.detalle)])
        : [[{ content: 'Sin seguimientos registrados.', colSpan: 5, styles: { halign: 'center', textColor: GRIS } }]],
      styles: { font: 'helvetica', fontSize: 8.5, cellPadding: 1.9, textColor: MARINO, lineColor: LINEA, lineWidth: 0.2 },
      headStyles: { fillColor: MARINO, textColor: BLANCO, fontStyle: 'bold' },
      alternateRowStyles: { fillColor: SUAVE },
      columnStyles: { 0: { cellWidth: 9, halign: 'center' }, 1: { cellWidth: 31 }, 2: { cellWidth: 27 }, 3: { cellWidth: 36 } }
    });
    y = finTabla(doc) + 3.5;
  }

  if (plantilla.incluirFirma) firmas(doc, y, margen.bottom, ['Nombre y firma']);
  pies(doc, plantilla, datos.folio);
  return doc;
}

/** Dos campos por renglón (etiqueta | valor); los anchos y el último suelto ocupan el renglón completo. */
function filasDatos(campos: CampoReporte[], datos: DatosReporte): RowInput[] {
  const filas: CellInput[][] = [];
  const etiqueta = (c: CampoReporte): CellInput => ({ content: c.nombre, styles: { fillColor: SUAVE, textColor: GRIS, fontSize: 8.5 } });
  const dato = (c: CampoReporte, colSpan = 1): CellInput => ({
    content: valor(datos.valores[c.clave]), colSpan, styles: { fontStyle: 'bold' }
  });
  for (let i = 0; i < campos.length; i++) {
    const [a, b] = [campos[i], campos[i + 1]];
    if (a.ancho || !b || b.ancho) { filas.push([etiqueta(a), dato(a, 3)]); continue; }
    filas.push([etiqueta(a), dato(a), etiqueta(b), dato(b)]);
    i++;
  }
  return filas;
}
