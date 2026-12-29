/**
 * Plantillas de reporte PDF (tabla plantillas_reporte). Lógica pura: la usan
 * Administrar, el servicio y el generador del PDF en el navegador.
 */

/** Bloques de "Información inicial" con sus campos; las claves se guardan en campos_iniciales. */
export const BLOQUES_REPORTE = [
  {
    titulo: 'Datos del evento',
    campos: [
      { clave: 'tipo', nombre: 'Tipo de incidencia' },
      { clave: 'fecha_hora', nombre: 'Fecha y hora' },
      { clave: 'prioridad', nombre: 'Prioridad' },
      { clave: 'area', nombre: 'Área asignada' },
      { clave: 'reporta', nombre: 'Reportado por' },
      { clave: 'contesto', nombre: '¿Operador contestó?' }
    ]
  },
  {
    titulo: 'Operador y equipo',
    campos: [
      { clave: 'operador', nombre: 'Operador' },
      { clave: 'no_empleado', nombre: 'No. de empleado' },
      { clave: 'tracto', nombre: 'Tracto' },
      { clave: 'remolques', nombre: 'Remolque(s)' }
    ]
  },
  {
    titulo: 'Ubicación',
    campos: [
      { clave: 'ubicacion', nombre: 'Ubicación', ancho: true },
      { clave: 'coordenadas', nombre: 'Coordenadas', ancho: true }
    ]
  },
  {
    titulo: 'Aseguradora / siniestro',
    campos: [
      { clave: 'no_siniestro', nombre: 'No. de siniestro' },
      { clave: 'ajustador', nombre: 'Ajustador' },
      { clave: 'responsabilidad', nombre: 'Responsabilidad' },
      { clave: 'genero_costo', nombre: 'Generó costo' }
    ]
  },
  {
    titulo: 'Comentario inicial',
    campos: [{ clave: 'comentarios', nombre: 'Descripción', ancho: true }]
  }
] as const satisfies readonly { titulo: string; campos: readonly { clave: string; nombre: string; ancho?: boolean }[] }[];

export type ClaveCampo = (typeof BLOQUES_REPORTE)[number]['campos'][number]['clave'];
export interface CampoReporte { clave: ClaveCampo; nombre: string; ancho?: boolean }

const TODOS_LOS_CAMPOS: ClaveCampo[] = BLOQUES_REPORTE.flatMap((b) => b.campos.map((c) => c.clave));

/** Bloques del expediente del operador; sus claves también se guardan en campos_iniciales. */
export const BLOQUES_OPERADOR = [
  { clave: 'generales', titulo: 'Datos generales y personales' },
  { clave: 'licencia', titulo: 'Licencia y seguridad social' },
  { clave: 'emergencia', titulo: 'Contacto de emergencia' },
  { clave: 'sanciones', titulo: 'Sanciones laborales' },
  { clave: 'evaluacion', titulo: 'Evaluación y KPIs operativos' },
  { clave: 'incidencias', titulo: 'Historial de incidencias' }
] as const;
export type BloqueOperador = (typeof BLOQUES_OPERADOR)[number]['clave'];

/** Documento que genera la plantilla: reporte de una incidencia o expediente de un operador. */
export type AlcancePlantilla = 'incidencia' | 'operador';

/** Campos que elige el formulario de Administrar. */
export interface DatosPlantilla {
  alcance: AlcancePlantilla;
  nombre: string;
  /** cat_tipos_incidencia.codigo; null = todos los tipos (por defecto). */
  tipoCodigo: string | null;
  titulo: string;
  subtitulo: string;
  /** Solo alcance incidencia. */
  campos: ClaveCampo[];
  /** Solo alcance operador. */
  bloques: BloqueOperador[];
  mostrarSeguimientos: boolean;
  textoPie: string;
  incluirFirma: boolean;
  activa: boolean;
}

export interface PlantillaReporte extends DatosPlantilla { id: string }

/** Se usa si ninguna plantilla activa aplica o si aún no existe la tabla. Igual a la precargada en el SQL. */
export const PLANTILLA_ESTANDAR: PlantillaReporte = {
  id: 'estandar',
  alcance: 'incidencia',
  nombre: 'Plantilla Ejecutiva Estándar',
  tipoCodigo: null,
  titulo: 'Reporte de incidencia',
  subtitulo: 'Seguridad Patrimonial · Torre de Control',
  campos: TODOS_LOS_CAMPOS,
  bloques: [],
  mostrarSeguimientos: true,
  textoPie: 'Documento de uso interno y confidencial.',
  incluirFirma: false,
  activa: true
};

/** Equivalente para el expediente del operador. Igual a la precargada en el SQL. */
export const PLANTILLA_OPERADOR: PlantillaReporte = {
  ...PLANTILLA_ESTANDAR,
  id: 'estandar-operador',
  alcance: 'operador',
  nombre: 'Plantilla de Expediente de Operador',
  titulo: 'Expediente del operador',
  campos: [],
  bloques: BLOQUES_OPERADOR.map((b) => b.clave),
  mostrarSeguimientos: false,
  incluirFirma: true
};

/** Solo claves conocidas, sin repetir y en el orden del reporte. */
export function normalizarCampos(v: unknown): ClaveCampo[] {
  return Array.isArray(v) ? TODOS_LOS_CAMPOS.filter((c) => v.includes(c)) : [];
}

export function normalizarBloques(v: unknown): BloqueOperador[] {
  return Array.isArray(v) ? BLOQUES_OPERADOR.map((b) => b.clave).filter((c) => v.includes(c)) : [];
}

/** Bloques con al menos un campo activo en la plantilla. */
export function bloquesActivos(campos: readonly ClaveCampo[]): { titulo: string; campos: CampoReporte[] }[] {
  return BLOQUES_REPORTE
    .map((b) => ({ titulo: b.titulo, campos: (b.campos as readonly CampoReporte[]).filter((c) => campos.includes(c.clave)) }))
    .filter((b) => b.campos.length);
}

/** Activas del tipo; si no tiene, las generales activas; si tampoco hay, la estándar integrada. */
export function plantillasAplicables(plantillas: PlantillaReporte[], tipoCodigo: string | null): PlantillaReporte[] {
  const activas = plantillas.filter((p) => p.activa && p.alcance === 'incidencia');
  const propias = tipoCodigo ? activas.filter((p) => p.tipoCodigo === tipoCodigo) : [];
  if (propias.length) return propias;
  const generales = activas.filter((p) => !p.tipoCodigo);
  return generales.length ? generales : [PLANTILLA_ESTANDAR];
}

export function plantillasOperador(plantillas: PlantillaReporte[]): PlantillaReporte[] {
  const activas = plantillas.filter((p) => p.activa && p.alcance === 'operador');
  return activas.length ? activas : [PLANTILLA_OPERADOR];
}

export interface FilaCronologia { fecha: string; estado: string | null; usuario: string | null; detalle: string | null }

/** Todo lo que imprime el PDF, ya con formato (sin datos personales adicionales del operador). */
export interface DatosReporte {
  folio: string;
  estado: string;
  /** Fecha y hora de la consulta (hora de México). */
  emitido: string;
  operador: string | null;
  valores: Record<ClaveCampo, string | null>;
  /** Del primero al último. */
  seguimientos: FilaCronologia[];
}

/** Bloques que se imprimen como tabla: el comentario inicial va en la cronología. */
export function bloquesTabla(campos: readonly ClaveCampo[]) {
  return bloquesActivos(campos.filter((c) => c !== 'comentarios'));
}

/** Cronología del reporte: el comentario inicial (si la plantilla lo incluye) y después los seguimientos. */
export function filasCronologia(datos: DatosReporte, p: Pick<DatosPlantilla, 'campos' | 'mostrarSeguimientos'>): FilaCronologia[] {
  const detalle = p.campos.includes('comentarios') ? datos.valores.comentarios?.trim() : null;
  return [
    // Sin usuario: la incidencia no guarda el nombre de quien la capturó.
    ...(detalle ? [{ fecha: datos.valores.fecha_hora ?? '—', estado: 'Comentario inicial', usuario: null, detalle }] : []),
    ...(p.mostrarSeguimientos ? datos.seguimientos : [])
  ];
}

/** SEGUIMIENTOS.siguiente_paso guarda el estado al inicio: "[Cerrada] texto". */
export function separarEstado(paso: string | null): { estado: string | null; detalle: string | null } {
  const m = (paso ?? '').match(/^\s*\[([^\]]+)\]\s*([\s\S]*)$/);
  return { estado: m ? m[1].trim() : null, detalle: (m ? m[2] : paso)?.trim() || null };
}

type Dato = [nombre: string, valor: string | null];

/** Una incidencia del expediente (sin sus seguimientos). */
export interface FilaIncidencia {
  folio: string; tipo: string; situacion?: string | null; fecha: string; equipo: string | null; ubicacion: string | null;
  prioridad: string; estado: string; siniestro: string | null;
}

/** Todo lo que imprime el expediente del operador, ya con formato. */
export interface DatosExpediente {
  noEmpleado: string;
  nombre: string | null;
  estatus: string;
  emitido: string;
  generales: Dato[];
  licencia: Dato[];
  emergencia: Dato[];
  sanciones: { folio: string; fecha: string; motivo: string }[];
  evaluacion: { periodo: string; generales: Dato[]; kpis: { titulo: string; valor: string; detalle: string }[] };
  /** De la más reciente a la más antigua. */
  incidencias: FilaIncidencia[];
}

const limpiarArchivo = (v: string) => v.normalize('NFD').replace(/\p{M}/gu, '').replace(/[^A-Za-z0-9-]+/g, '_').replace(/^_+|_+$/g, '');

/** Reporte_Operador_74355_JORGE_PEREZ.pdf */
export function nombreArchivoOperador(noEmpleado: string, nombre: string | null): string {
  return `Reporte_Operador_${limpiarArchivo(noEmpleado) || 'SIN_NUMERO'}_${limpiarArchivo(nombre ?? '') || 'SIN_NOMBRE'}.pdf`;
}

/** Reporte_INC-0579_JORGE_PEREZ.pdf */
export function nombreArchivo(folio: string, operador: string | null): string {
  return `Reporte_${limpiarArchivo(folio) || 'SIN_FOLIO'}_${limpiarArchivo(operador ?? '') || 'SIN_OPERADOR'}.pdf`;
}

/**
 * Las fuentes integradas del PDF solo tienen caracteres latinos (WinAnsi): un
 * emoji pegado de WhatsApp volvería ilegible todo el renglón, así que se omite.
 */
export function textoPdf(v: string | null | undefined): string {
  return (v ?? '').normalize('NFC')
    .replace(/\r\n?/g, '\n').replace(/[\t\u00a0\u2000-\u200a\u202f]/g, ' ').replace(/[→⇒]/g, '->').replace(/≥/g, '>=').replace(/≤/g, '<=')
    .replace(/[^\n\x20-\x7e\u00a1-\u00ff€‚ƒ„…†‡ˆ‰Š‹ŒŽ‘’“”•–—˜™š›œžŸ]/gu, '')
    .trim();
}
