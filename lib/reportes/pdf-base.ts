/** Piezas comunes de los reportes PDF: hoja, encabezado, firmas y pie de página. */
import { jsPDF } from 'jspdf';
import { textoPdf, type PlantillaReporte } from './plantillas';

type Color = [number, number, number];
export const MARINO: Color = [15, 23, 42]; // #0F172A
export const AZUL: Color = [30, 58, 138]; // #1E3A8A
export const BLANCO: Color = [255, 255, 255];
const CELESTE: Color = [191, 205, 235];
export const GRIS: Color = [92, 100, 120];
export const LINEA: Color = [215, 220, 228];
export const SUAVE: Color = [244, 246, 250];

export const MARGEN = 14;
/** Espacio (mm) que ocupa la línea de firma. */
const ALTO_FIRMA = 32;

type Pie = Pick<PlantillaReporte, 'textoPie'>;

function lineasPie(doc: jsPDF, { textoPie }: Pie): string[] {
  doc.setFont('helvetica', 'normal').setFontSize(7.5);
  return textoPie ? doc.splitTextToSize(textoPdf(textoPie), doc.internal.pageSize.getWidth() - MARGEN * 2 - 80) : [];
}

const margenInferior = (doc: jsPDF, p: Pie) => 14 + lineasPie(doc, p).length * 3.2;

export function crearDocumento(titulo: string, plantilla: Pie) {
  const doc = new jsPDF({ unit: 'mm', format: 'letter' });
  const ancho = doc.internal.pageSize.getWidth();
  doc.setProperties({ title: textoPdf(titulo) });
  return {
    doc, ancho, alto: doc.internal.pageSize.getHeight(), util: ancho - MARGEN * 2,
    margen: { left: MARGEN, right: MARGEN, top: MARGEN, bottom: margenInferior(doc, plantilla) }
  };
}

/**
 * Banda azul marino con título, subtítulo y recuadro (folio / No. de empleado), y banda azul
 * con renglones [izquierda, derecha]. Devuelve dónde sigue el contenido.
 */
export function encabezado(
  doc: jsPDF, plantilla: Pick<PlantillaReporte, 'titulo' | 'subtitulo'>, recuadro: { etiqueta: string; texto: string }, renglones: [string, string][]
): number {
  const ancho = doc.internal.pageSize.getWidth();
  const util = ancho - MARGEN * 2;
  const anchoRecuadro = 48;
  doc.setFont('helvetica', 'bold').setFontSize(17);
  const titulo: string[] = doc.splitTextToSize(textoPdf(plantilla.titulo), util - anchoRecuadro - 6);
  doc.setFont('helvetica', 'normal').setFontSize(9.5);
  const subtitulo: string[] = plantilla.subtitulo ? doc.splitTextToSize(textoPdf(plantilla.subtitulo), util - anchoRecuadro - 6) : [];
  const banda = Math.max(27, 12 + titulo.length * 7 + subtitulo.length * 4.3);

  doc.setFillColor(...MARINO).rect(0, 0, ancho, banda, 'F');
  doc.setTextColor(...BLANCO).setFont('helvetica', 'bold').setFontSize(17).text(titulo, MARGEN, 13);
  doc.setTextColor(...CELESTE).setFont('helvetica', 'normal').setFontSize(9.5).text(subtitulo, MARGEN, 12.5 + titulo.length * 7);

  const x = ancho - MARGEN - anchoRecuadro;
  doc.setFillColor(...BLANCO).roundedRect(x, 6, anchoRecuadro, 15, 1.8, 1.8, 'F');
  doc.setTextColor(...GRIS).setFontSize(7.5).text(recuadro.etiqueta, x + anchoRecuadro / 2, 10.5, { align: 'center' });
  doc.setTextColor(...AZUL).setFont('helvetica', 'bold').setFontSize(15);
  doc.text(textoPdf(recuadro.texto), x + anchoRecuadro / 2, 17.5, { align: 'center', maxWidth: anchoRecuadro - 4 });

  const altoAzul = 3 + renglones.length * 6;
  doc.setFillColor(...AZUL).rect(0, banda, ancho, altoAzul, 'F');
  doc.setTextColor(...BLANCO).setFontSize(9.5);
  renglones.forEach(([izquierda, derecha], i) => {
    const y = banda + 5.9 + i * 6;
    doc.setFont('helvetica', 'bold').text(textoPdf(izquierda), MARGEN, y);
    doc.setFont('helvetica', 'normal').text(textoPdf(derecha), ancho - MARGEN, y, { align: 'right' });
  });
  return banda + altoAzul + 5;
}

/** Una línea de firma por texto, repartidas a lo ancho; pasan juntas a otra página si no caben. */
export function firmas(doc: jsPDF, y: number, margenInf: number, textos: string[]): void {
  if (y + ALTO_FIRMA > doc.internal.pageSize.getHeight() - margenInf) { doc.addPage(); y = MARGEN; }
  const linea = y + ALTO_FIRMA - 8;
  const ancho = doc.internal.pageSize.getWidth();
  textos.forEach((t, i) => {
    const x = MARGEN + ((ancho - MARGEN * 2) / textos.length) * (i + 0.5);
    doc.setDrawColor(...MARINO).setLineWidth(0.3).line(x - 38, linea, x + 38, linea);
    doc.setFont('helvetica', 'normal').setFontSize(9).setTextColor(...GRIS).text(t, x, linea + 5, { align: 'center', maxWidth: 84 });
  });
}

/** Texto de la plantilla, referencia y "Página X de Y" en todas las páginas. */
export function pies(doc: jsPDF, plantilla: Pie, referencia: string): void {
  const pie = lineasPie(doc, plantilla);
  const ancho = doc.internal.pageSize.getWidth();
  const base = doc.internal.pageSize.getHeight() - margenInferior(doc, plantilla) + 5;
  const paginas = doc.getNumberOfPages();
  for (let p = 1; p <= paginas; p++) {
    doc.setPage(p);
    doc.setDrawColor(...LINEA).setLineWidth(0.2).line(MARGEN, base, ancho - MARGEN, base);
    doc.setFont('helvetica', 'normal').setFontSize(7.5).setTextColor(...GRIS);
    if (pie.length) doc.text(pie, MARGEN, base + 4);
    doc.text(`${textoPdf(referencia)} · Página ${p} de ${paginas}`, ancho - MARGEN, base + 4, { align: 'right' });
  }
}

export const valor = (v: string | null) => textoPdf(v) || '—';

export function finTabla(doc: jsPDF): number {
  return (doc as jsPDF & { lastAutoTable: { finalY: number } }).lastAutoTable.finalY;
}
