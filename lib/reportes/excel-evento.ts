/**
 * Formato "Reporte de evento" de Sodisa / Kimberly-Clark en Excel editable
 * (ExcelJS, en el navegador). Se carga con import() al pulsar el botón.
 */
import ExcelJS, { type Alignment, type Borders, type Cell, type Font } from 'exceljs';

type Texto = string | null;

/** Un equipo de la tabla "Datos Equipo"; null en la lista = no lleva (N/A). */
export interface EquipoEvento {
  eco: Texto; placas: Texto; serie: Texto; color: Texto; marca: Texto; tipo: Texto; modelo: Texto; motor: Texto; poliza: Texto;
}

/** Datos ya con formato. null = el sistema no lo tiene: la celda queda vacía para capturarla en Excel. */
export interface DatosEvento {
  folio: string;
  operador: {
    noEmpleado: Texto; nombre: Texto; nacimiento: Texto; edad: Texto; licencia: Texto; vigencia: Texto;
    /** null = sin vigencia registrada. */
    licenciaVigente: boolean | null;
    nss: Texto; ingreso: Texto; anios: Texto; meses: Texto;
  };
  tracto: EquipoEvento | null;
  remolque1: EquipoEvento | null;
  remolque2: EquipoEvento | null;
  fecha: Texto; tipo: Texto; origen: Texto; destino: Texto; configuracion: Texto;
  descripcion: Texto; acciones: Texto; situacion: Texto;
  ubicacion: Texto; coordenadas: Texto; noSiniestro: Texto; ajustador: Texto;
}

export interface LogosEvento { sodisa: ArrayBuffer; kimberly: ArrayBuffer }

const CELESTE = 'FF00AEEF';
const NEGRO = 'FF000000';
const color = (argb: string) => ({ argb });
const relleno = (argb: string) => ({ type: 'pattern' as const, pattern: 'solid' as const, fgColor: color(argb) });
const caja = (style: 'thin' | 'medium'): Partial<Borders> => {
  const b = { style, color: color(NEGRO) };
  return { top: b, bottom: b, left: b, right: b };
};

const FILAS_EQUIPO: [string, keyof EquipoEvento][] = [
  ['No. Económico', 'eco'], ['Placas', 'placas'], ['Serie', 'serie'], ['Color', 'color'], ['Marca', 'marca'],
  ['Tipo', 'tipo'], ['Modelo', 'modelo'], ['Motor', 'motor'], ['Póliza', 'poliza']
];

/** Alto (puntos) para que el texto quepa; Excel no ajusta solo las celdas combinadas y admite hasta 409. */
function altoTexto(texto: Texto, minimo: number): number {
  const lineas = (texto ?? '').split('\n').reduce((n, l) => n + Math.max(1, Math.ceil(l.length / 95)), 0);
  return Math.min(409, Math.max(minimo, lineas * 15 + 12));
}

export async function crearExcelEvento(d: DatosEvento, logos: LogosEvento): Promise<ArrayBuffer> {
  const libro = new ExcelJS.Workbook();
  const h = libro.addWorksheet('Reporte de evento', {
    views: [{ showGridLines: false }],
    pageSetup: {
      paperSize: 1 as never, orientation: 'portrait', fitToPage: true, fitToWidth: 1, fitToHeight: 1, horizontalCentered: true,
      margins: { left: 0.3, right: 0.3, top: 0.3, bottom: 0.3, header: 0, footer: 0 }
    }
  });
  h.columns = [25, 37, 33, 21, 32].map((width) => ({ width }));

  const poner = (celda: string, valor: Texto, font: Partial<Font> = {}, alignment: Partial<Alignment> = {}): Cell => {
    const c = h.getCell(celda);
    c.value = valor;
    c.font = { name: 'Century Gothic', size: 10, color: color(NEGRO), ...font };
    c.alignment = { vertical: 'middle', ...alignment };
    return c;
  };
  const azul = { bold: true, color: color(CELESTE) };
  const derecha = { horizontal: 'right' } as const;
  const centro = { horizontal: 'center' } as const;
  /** Línea celeste que separa las secciones. */
  const linea = (fila: number) => {
    for (const col of 'ABCDE') {
      const c = h.getCell(`${col}${fila}`);
      c.border = { ...c.border, bottom: { style: 'medium', color: color(CELESTE) } };
    }
  };

  /* ── Encabezado ── */
  h.getRow(1).height = 48;
  const logo = (buffer: ArrayBuffer, col: number, width: number, height: number) =>
    h.addImage(libro.addImage({ buffer, extension: 'png' }), { tl: { col, row: 0.12 }, ext: { width, height } });
  logo(logos.sodisa, 0.05, 135, 42);
  logo(logos.kimberly, 3.2, 324, 32);
  linea(1);

  /* ── Operador ── */
  const o = d.operador;
  const validacion = o.licenciaVigente === null ? null : o.licenciaVigente ? 'CORRECTA' : 'VENCIDA';
  const filasOperador: [string, Texto][] = [
    ['Nombre del Operador', o.nombre], ['Operador Tipo', null], ['Fecha de Nacimiento', o.nacimiento], ['Edad', o.edad],
    ['Licencia Federal', o.licencia], ['Vigencia de Licencia', o.vigencia], ['Validación de Licencia', validacion], ['NSS', o.nss],
    ['Fecha de Ingreso a SODISA', o.ingreso], ['Tiempo en la Empresa (Años)', o.anios], ['(Meses)', o.meses]
  ];
  filasOperador.forEach(([etiqueta, valor], i) => {
    poner(`B${i + 2}`, etiqueta, {}, derecha);
    poner(`C${i + 2}`, valor, { bold: true }, { ...centro, shrinkToFit: true });
  });
  if (validacion) {
    const c = h.getCell('C8');
    c.fill = relleno(o.licenciaVigente ? 'FFC6EFCE' : 'FFFFC7CE');
    c.font = { ...c.font, color: color(o.licenciaVigente ? 'FF006100' : 'FF9C0006') };
  }
  poner('A3', 'Datos del Operador', { bold: true });
  poner('A4', o.noEmpleado, { bold: true }, centro);
  poner('A5', '¿Cómo se encuentra?', azul);
  poner('A6', null);
  poner('A9', 'Número Telefónico Chubb', azul, { shrinkToFit: true });
  poner('A10', '55-12-53-30-30', { bold: true });
  linea(12);

  /* ── Equipo ── */
  poner('A13', 'Datos Equipo:', { bold: true });
  const equipos: [string, string, EquipoEvento | null][] = [
    ['B', 'Tracto camión', d.tracto], ['C', 'REMOLQUE 01', d.remolque1], ['D', 'Dolly', null], ['E', 'REMOLQUE 02', d.remolque2]
  ];
  for (const [col, titulo, equipo] of equipos) {
    const cabeza = poner(`${col}14`, titulo, { bold: true }, centro);
    cabeza.fill = relleno('FFB8CCE4');
    cabeza.border = caja('medium');
    FILAS_EQUIPO.forEach(([, clave], i) => {
      poner(`${col}${15 + i}`, equipo ? equipo[clave] : 'N/A', { size: 9 }, { ...centro, shrinkToFit: true }).border = caja('thin');
    });
  }
  FILAS_EQUIPO.forEach(([etiqueta], i) => poner(`A${15 + i}`, etiqueta, { bold: true }, derecha));
  linea(24);

  /* ── Evento ── */
  poner('A25', 'Evento', { bold: true });
  const evento: [string, Texto, string, Texto][] = [
    ['Fecha del Evento:', d.fecha, 'Origen', d.origen],
    ['Tipo de Evento:', d.tipo, 'Destino', d.destino],
    ['Concepto:', d.tipo, 'Transportista:', 'Sodisa'],
    ['Estatus del Equipo al momento del Evento:', null, 'Tipo:', d.configuracion]
  ];
  evento.forEach(([a, b, c, e], i) => {
    const f = 26 + i;
    h.getRow(f).height = 32;
    h.mergeCells(`D${f}:E${f}`);
    poner(`A${f}`, a, azul, { wrapText: true });
    poner(`B${f}`, b, {}, { wrapText: true });
    poner(`C${f}`, c, azul, derecha);
    poner(`D${f}`, e, {}, { wrapText: true });
  });
  linea(29);

  poner('C30', 'RESPONSABLE KCM', { bold: true }, derecha);
  h.mergeCells('D30:E30');
  poner('D30', null, { bold: true, color: color('FF0563C1') });
  h.mergeCells('D31:E31');
  poner('D31', null);
  poner('A31', 'Concentrado:', azul);
  poner('B31', 'N/A', { color: color(CELESTE) });
  poner('A32', 'CARTA PORTE:', azul);
  poner('B32', 'N/A', { color: color(CELESTE) });
  linea(32);

  /* ── Descripción ── */
  const cuadros: [string, Texto, number][] = [
    ['Breve Descripción', d.descripcion, 200], ['Acciones Implementadas:', d.acciones, 52], ['Situación del Equipo', d.situacion, 38]
  ];
  cuadros.forEach(([etiqueta, texto, minimo], i) => {
    const f = 34 + i;
    h.getRow(f).height = altoTexto(texto, minimo);
    h.mergeCells(`B${f}:E${f}`);
    poner(`A${f}`, etiqueta, azul, { ...centro, wrapText: true });
    const c = poner(`B${f}`, texto, {}, { ...centro, wrapText: true });
    c.fill = relleno('FFE6B8B7');
    c.border = caja('medium');
  });
  linea(37);

  /* ── Ubicación y siniestro ── */
  poner('A38', 'Ubicación del Siniestro:');
  h.mergeCells('D38:E38');
  poner('D38', 'No. De Siniestro otorgado por CHUBB:', { bold: true }, centro);
  const rojo = { color: color('FFFF0000') };
  const ubicacion: [string, Texto, string?, Texto?][] = [
    ['Avenida:', d.ubicacion, 'No:', d.noSiniestro ?? 'N/A'], ['Colonia:', null, 'Ajustador:', d.ajustador ?? 'N/A'],
    ['Municipio:', null, 'PREDENUNCIA 911', 'N/A'], ['Estado:', null]
  ];
  ubicacion.forEach(([a, b, c, e], i) => {
    const f = 39 + i;
    h.mergeCells(`B${f}:C${f}`);
    poner(`A${f}`, a, azul, derecha);
    poner(`B${f}`, b, {}, { wrapText: true });
    if (!c) return;
    poner(`D${f}`, c, azul, derecha);
    poner(`E${f}`, e ?? null, rojo, { ...centro, shrinkToFit: true });
  });
  h.getRow(39).height = altoTexto(d.ubicacion && d.ubicacion.padEnd(d.ubicacion.length * 1.6), 16);
  linea(42);

  /* ── Espacios para el mapa y las fotografías ── */
  h.getRow(43).height = 230;
  h.mergeCells('B43:C43');
  h.mergeCells('D43:E43');
  // Con coordenadas, el espacio del mapa trae el enlace a la ubicación.
  const gris = { color: color('FF808080'), italic: true };
  const mapa = poner('A43', 'Pegar aquí el mapa', gris, { ...centro, wrapText: true });
  if (d.coordenadas) {
    mapa.value = {
      text: 'Abrir en Google Maps',
      hyperlink: `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(d.coordenadas)}`
    };
  }
  poner('B43', 'Pegar aquí la fotografía 1', gris, centro);
  poner('D43', 'Pegar aquí la fotografía 2', gris, centro);
  for (const c of ['A43', 'B43', 'D43']) h.getCell(c).border = { ...caja('thin'), top: { style: 'medium', color: color(CELESTE) } };

  return libro.xlsx.writeBuffer() as unknown as Promise<ArrayBuffer>;
}
