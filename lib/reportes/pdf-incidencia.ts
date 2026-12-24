/**
 * Reporte PDF de una incidencia (jsPDF + autoTable, en el navegador). Se carga
 * con import() al pulsar el botón para no pesar en el resto de la aplicación.
 */
import { jsPDF } from 'jspdf';
import { autoTable, type CellInput, type RowInput } from 'jspdf-autotable';
import { bloquesActivos, textoPdf, type CampoReporte, type DatosReporte, type PlantillaReporte } from './plantillas';

type Color = [number, number, number];
const MARINO: Color = [15, 23, 42]; // #0F172A
const AZUL: Color = [30, 58, 138]; // #1E3A8A
const BLANCO: Color = [255, 255, 255];
const CELESTE: Color = [191, 205, 235];
const GRIS: Color = [92, 100, 120];
const LINEA: Color = [215, 220, 228];
const SUAVE: Color = [244, 246, 250];

const MARGEN = 14;
/** Espacio (mm) que ocupa la línea de firma. */
const ALTO_FIRMA = 32;

export function crearPdfIncidencia(datos: DatosReporte, plantilla: PlantillaReporte): jsPDF {
  const doc = new jsPDF({ unit: 'mm', format: 'letter' });
  const ancho = doc.internal.pageSize.getWidth();
  const alto = doc.internal.pageSize.getHeight();
  const util = ancho - MARGEN * 2;
  doc.setProperties({ title: textoPdf(`${plantilla.titulo} ${datos.folio}`) });

  doc.setFontSize(7.5);
  const pie: string[] = plantilla.textoPie ? doc.splitTextToSize(textoPdf(plantilla.textoPie), util - 45) : [];
  const margen = { left: MARGEN, right: MARGEN, top: MARGEN, bottom: 14 + pie.length * 3.2 };

  let y = encabezado(doc, datos, plantilla, ancho, util);

  /* ── Parte 1: información inicial ── */
  for (const bloque of bloquesActivos(plantilla.campos)) {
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
  if (plantilla.mostrarSeguimientos) {
    // El título no se queda solo al final de la página.
    if (y + 28 > alto - margen.bottom) { doc.addPage(); y = MARGEN; }
    doc.setFont('helvetica', 'bold').setFontSize(11.5).setTextColor(...MARINO);
    doc.text('Cronología de seguimientos', MARGEN, y + 5);
    const n = datos.seguimientos.length;
    doc.setFont('helvetica', 'normal').setFontSize(8.5).setTextColor(...GRIS);
    doc.text(`${n} ${n === 1 ? 'registro' : 'registros'}`, ancho - MARGEN, y + 5, { align: 'right' });
    autoTable(doc, {
      startY: y + 8, margin: margen, theme: 'striped', rowPageBreak: 'avoid',
      head: [['#', 'Fecha y hora', 'Estado', 'Coordinador / Usuario', 'Detalle de la actualización']],
      body: n
        ? datos.seguimientos.map((s, i) => [i + 1, textoPdf(s.fecha), valor(s.estado), valor(s.usuario), valor(s.detalle)])
        : [[{ content: 'Sin seguimientos registrados.', colSpan: 5, styles: { halign: 'center', textColor: GRIS } }]],
      styles: { font: 'helvetica', fontSize: 8.5, cellPadding: 1.9, textColor: MARINO, lineColor: LINEA, lineWidth: 0.2 },
      headStyles: { fillColor: MARINO, textColor: BLANCO, fontStyle: 'bold' },
      alternateRowStyles: { fillColor: SUAVE },
      columnStyles: { 0: { cellWidth: 9, halign: 'center' }, 1: { cellWidth: 31 }, 2: { cellWidth: 27 }, 3: { cellWidth: 36 } }
    });
    y = finTabla(doc) + 3.5;
  }

  if (plantilla.incluirFirma) {
    if (y + ALTO_FIRMA > alto - margen.bottom) { doc.addPage(); y = MARGEN; }
    const linea = y + ALTO_FIRMA - 8;
    doc.setDrawColor(...MARINO).setLineWidth(0.3).line(ancho / 2 - 38, linea, ancho / 2 + 38, linea);
    doc.setFont('helvetica', 'normal').setFontSize(9).setTextColor(...GRIS).text('Nombre y firma', ancho / 2, linea + 5, { align: 'center' });
  }

  const paginas = doc.getNumberOfPages();
  for (let p = 1; p <= paginas; p++) {
    doc.setPage(p);
    const base = alto - margen.bottom + 5;
    doc.setDrawColor(...LINEA).setLineWidth(0.2).line(MARGEN, base, ancho - MARGEN, base);
    doc.setFont('helvetica', 'normal').setFontSize(7.5).setTextColor(...GRIS);
    if (pie.length) doc.text(pie, MARGEN, base + 4);
    doc.text(`${textoPdf(datos.folio)} · Página ${p} de ${paginas}`, ancho - MARGEN, base + 4, { align: 'right' });
  }
  return doc;
}

/** Banda azul marino con título, subtítulo y folio, y banda azul con estado y emisión. Devuelve dónde sigue el contenido. */
function encabezado(doc: jsPDF, datos: DatosReporte, plantilla: PlantillaReporte, ancho: number, util: number): number {
  const anchoFolio = 48;
  doc.setFont('helvetica', 'bold').setFontSize(17);
  const titulo: string[] = doc.splitTextToSize(textoPdf(plantilla.titulo), util - anchoFolio - 6);
  doc.setFont('helvetica', 'normal').setFontSize(9.5);
  const subtitulo: string[] = plantilla.subtitulo ? doc.splitTextToSize(textoPdf(plantilla.subtitulo), util - anchoFolio - 6) : [];
  const banda = Math.max(27, 12 + titulo.length * 7 + subtitulo.length * 4.3);

  doc.setFillColor(...MARINO).rect(0, 0, ancho, banda, 'F');
  doc.setTextColor(...BLANCO).setFont('helvetica', 'bold').setFontSize(17).text(titulo, MARGEN, 13);
  doc.setTextColor(...CELESTE).setFont('helvetica', 'normal').setFontSize(9.5).text(subtitulo, MARGEN, 12.5 + titulo.length * 7);

  const x = ancho - MARGEN - anchoFolio;
  doc.setFillColor(...BLANCO).roundedRect(x, 6, anchoFolio, 15, 1.8, 1.8, 'F');
  doc.setTextColor(...GRIS).setFontSize(7.5).text('FOLIO', x + anchoFolio / 2, 10.5, { align: 'center' });
  doc.setTextColor(...AZUL).setFont('helvetica', 'bold').setFontSize(15);
  doc.text(textoPdf(datos.folio), x + anchoFolio / 2, 17.5, { align: 'center', maxWidth: anchoFolio - 4 });

  doc.setFillColor(...AZUL).rect(0, banda, ancho, 9, 'F');
  doc.setTextColor(...BLANCO).setFontSize(9.5).text(`Estado actual: ${textoPdf(datos.estado)}`, MARGEN, banda + 5.9);
  doc.setFont('helvetica', 'normal').text(`Emitido: ${textoPdf(datos.emitido)}`, ancho - MARGEN, banda + 5.9, { align: 'right' });
  return banda + 14;
}

const valor = (v: string | null) => textoPdf(v) || '—';

/** Dos campos por renglón (etiqueta | valor); los anchos y el último suelto ocupan el renglón completo. */
function filasDatos(campos: CampoReporte[], datos: DatosReporte): RowInput[] {
  const filas: CellInput[][] = [];
  const etiqueta = (c: CampoReporte): CellInput => ({ content: c.nombre, styles: { fillColor: SUAVE, textColor: GRIS, fontSize: 8.5 } });
  const dato = (c: CampoReporte, colSpan = 1): CellInput => ({
    content: valor(datos.valores[c.clave]), colSpan, styles: { fontStyle: c.clave === 'comentarios' ? 'normal' : 'bold' }
  });
  for (let i = 0; i < campos.length; i++) {
    const [a, b] = [campos[i], campos[i + 1]];
    if (a.ancho || !b || b.ancho) { filas.push([etiqueta(a), dato(a, 3)]); continue; }
    filas.push([etiqueta(a), dato(a), etiqueta(b), dato(b)]);
    i++;
  }
  return filas;
}

function finTabla(doc: jsPDF): number {
  return (doc as jsPDF & { lastAutoTable: { finalY: number } }).lastAutoTable.finalY;
}
