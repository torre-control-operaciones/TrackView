/** Expediente PDF del operador (jsPDF + autoTable, en el navegador). Se carga con import() al generarlo. */
import type { jsPDF } from 'jspdf';
import { autoTable, type CellInput, type RowInput, type UserOptions } from 'jspdf-autotable';
import { tipoConSituacion } from '@/lib/services/catalogos-reglas';
import { AZUL, BLANCO, GRIS, LINEA, MARGEN, MARINO, SUAVE, crearDocumento, encabezado, finTabla, firmas, pies, valor } from './pdf-base';
import { BLOQUES_OPERADOR, textoPdf, type BloqueOperador, type DatosExpediente, type PlantillaReporte } from './plantillas';

/** `tipos`: tipos de incidencia a incluir en el historial (null = todos). No afecta a los demás bloques. */
export function crearPdfOperador(datos: DatosExpediente, plantilla: PlantillaReporte, tipos: string[] | null): jsPDF {
  const { doc, ancho, alto, util, margen } = crearDocumento(`${plantilla.titulo} ${datos.nombre ?? datos.noEmpleado}`, plantilla);
  let y = encabezado(doc, plantilla, { etiqueta: 'NO. DE EMPLEADO', texto: datos.noEmpleado }, [
    [datos.nombre ?? 'Sin nombre', ''],
    [`Estatus: ${datos.estatus}`, `Emitido: ${datos.emitido}`]
  ]);

  const tabla = (opciones: UserOptions) => {
    autoTable(doc, {
      startY: y, margin: margen, theme: 'grid', rowPageBreak: 'avoid', ...opciones,
      styles: { font: 'helvetica', fontSize: 9, cellPadding: 1.9, textColor: MARINO, lineColor: LINEA, lineWidth: 0.2, valign: 'middle', ...opciones.styles },
      headStyles: { fillColor: AZUL, textColor: BLANCO, fontStyle: 'bold', fontSize: 8.5, lineWidth: 0, ...opciones.headStyles }
    });
    y = finTabla(doc) + 3.5;
  };
  /** Título de sección; no se queda solo al final de la página. */
  const seccion = (titulo: string, nota: string) => {
    if (y + 28 > alto - margen.bottom) { doc.addPage(); y = MARGEN; }
    doc.setFont('helvetica', 'bold').setFontSize(11.5).setTextColor(...MARINO).text(titulo, MARGEN, y + 5);
    doc.setFont('helvetica', 'normal').setFontSize(8.5).setTextColor(...GRIS).text(nota, ancho - MARGEN, y + 5, { align: 'right' });
    y += 8;
  };
  const vacia = (texto: string, colSpan: number): RowInput[] => [[{ content: texto, colSpan, styles: { halign: 'center', textColor: GRIS } }]];
  const registros = (n: number) => `${n} ${n === 1 ? 'registro' : 'registros'}`;
  const cuadricula = (titulo: string, campos: [string, string | null][]) => tabla({
    head: [[{ content: titulo.toUpperCase(), colSpan: 4 }]],
    body: filasDatos(campos),
    columnStyles: { 0: { cellWidth: 33 }, 1: { cellWidth: util / 2 - 33 }, 2: { cellWidth: 33 }, 3: { cellWidth: util / 2 - 33 } }
  });
  const listado: UserOptions = { theme: 'striped', headStyles: { fillColor: MARINO }, alternateRowStyles: { fillColor: SUAVE } };

  const bloques: Record<BloqueOperador, (titulo: string) => void> = {
    generales: (titulo) => cuadricula(titulo, datos.generales),
    licencia: (titulo) => cuadricula(titulo, datos.licencia),
    emergencia: (titulo) => cuadricula(titulo, datos.emergencia),

    sanciones: (titulo) => {
      seccion(titulo, registros(datos.sanciones.length));
      tabla({
        ...listado,
        head: [['Folio', 'Fecha y hora', 'Motivo']],
        body: datos.sanciones.length
          ? datos.sanciones.map((s) => [textoPdf(s.folio), textoPdf(s.fecha), valor(s.motivo)])
          : vacia('Sin sanciones laborales registradas.', 3),
        styles: { fontSize: 8.5 },
        columnStyles: { 0: { cellWidth: 24, fontStyle: 'bold' }, 1: { cellWidth: 34 } }
      });
    },

    evaluacion: (titulo) => {
      const { periodo, generales, kpis } = datos.evaluacion;
      seccion(titulo, textoPdf(periodo));
      tabla({
        head: [generales.map(([nombre]) => nombre)],
        body: [generales.map(([, v]) => valor(v))],
        styles: { fontSize: 15, fontStyle: 'bold', halign: 'center' },
        columnStyles: Object.fromEntries(generales.map((_, i) => [i, { cellWidth: util / generales.length }]))
      });
      y -= 1.5;
      tabla({
        ...listado,
        head: [['KPI operativo / telemetría', 'Resultado', 'Detalle']],
        body: kpis.map((k) => [textoPdf(k.titulo), valor(k.valor), valor(k.detalle)]),
        columnStyles: { 0: { cellWidth: 66 }, 1: { cellWidth: 30, fontStyle: 'bold', halign: 'center' } }
      });
    },

    incidencias: (titulo) => {
      const lista = datos.incidencias.filter((i) => !tipos || tipos.includes(i.tipo));
      seccion(titulo, registros(lista.length));
      doc.setFontSize(8.5);
      const filtro: string[] = doc.splitTextToSize(textoPdf(`Tipos incluidos: ${tipos ? tipos.join(', ') : 'todas las incidencias'}`), util);
      doc.text(filtro, MARGEN, y + 1.5);
      y += filtro.length * 3.6 + 1;
      tabla({
        ...listado,
        head: [['Folio', 'Tipo de incidencia', 'Fecha y hora', 'Tracto / Remolques', 'Ubicación', 'Prioridad', 'Estado', 'No. Siniestro / Costo']],
        body: lista.length
          ? lista.map((i) => [i.folio, tipoConSituacion(i), i.fecha, i.equipo, i.ubicacion, i.prioridad, i.estado, i.siniestro].map(valor))
          : vacia('Sin incidencias registradas.', 8),
        styles: { fontSize: 7.5, cellPadding: 1.4 },
        headStyles: { ...listado.headStyles, fontSize: 7.5 },
        columnStyles: {
          0: { cellWidth: 18, fontStyle: 'bold' }, 1: { cellWidth: 26 }, 2: { cellWidth: 21 }, 3: { cellWidth: 22 },
          5: { cellWidth: 16 }, 6: { cellWidth: 21 }, 7: { cellWidth: 25 }
        }
      });
    }
  };
  for (const b of BLOQUES_OPERADOR) if (plantilla.bloques.includes(b.clave)) bloques[b.clave](b.titulo);

  if (plantilla.incluirFirma) firmas(doc, y, margen.bottom, ['Nombre y firma del operador', 'Nombre y firma del coordinador']);
  pies(doc, plantilla, `${datos.noEmpleado} · Documento generado por TrackView`);
  return doc;
}

/** Dos datos por renglón (etiqueta | valor); el último suelto ocupa el renglón completo. */
function filasDatos(campos: [string, string | null][]): RowInput[] {
  const filas: CellInput[][] = [];
  for (let i = 0; i < campos.length; i += 2) {
    const par = campos.slice(i, i + 2);
    filas.push(par.flatMap(([nombre, v]): CellInput[] => [
      { content: nombre, styles: { fillColor: SUAVE, textColor: GRIS, fontSize: 8.5 } },
      { content: valor(v), colSpan: par.length === 1 ? 3 : 1, styles: { fontStyle: 'bold' } }
    ]));
  }
  return filas;
}
