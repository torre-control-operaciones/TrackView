import type { IncidenciaCentro } from '@/components/centro-control/tipos';
import type { SituacionIncidencia } from '@/lib/services/catalogos-reglas';

/**
 * Modelos de la pantalla "Bitácoras" (seguimiento por operador) y del
 * formulario reutilizable "Nueva incidencia". Solo tipos y constantes: se
 * pueden importar desde componentes de cliente.
 */

/** Estado de la fila del operador en Bitácoras. */
export type EstadoBitacora = 'Crítico' | 'En seguimiento' | 'Atendido';

export const ESTADOS_BITACORA: EstadoBitacora[] = ['Crítico', 'En seguimiento', 'Atendido'];

/** Operador con su contexto operativo actual (unidad, viaje, remolques). */
export interface OperadorIncidencia {
  noEmpleado: string;
  /** "OP-024" cuando el NO. EMPLEADO es numérico; si no, el valor tal cual. */
  etiqueta: string;
  nombre: string;
  /** UNIDADES."ECO" asignada / del viaje en curso / de la última incidencia abierta. */
  unidad: string | null;
  /** viajes.codigo del viaje en curso o detenido. */
  viaje: string | null;
  remolque1: string | null;
  remolque2: string | null;
}

export interface FilaBitacora extends OperadorIncidencia {
  /** Incidencias abiertas del operador. */
  incidencias: number;
  /**
   * Incidencias abiertas (estatus 'abierta') para el panel "Ver seguimiento",
   * de la más reciente a la más antigua.
   */
  abiertas: IncidenciaCentro[];
  /** Marca de tiempo (ms) de la incidencia abierta más reciente (orden de la tabla). */
  ultimaIncidenciaEn: number | null;
  /** Incidencias abiertas con seguimiento vencido. */
  vencidos: number;
  estado: EstadoBitacora;
}

export interface KpisBitacoras {
  operadoresActivos: number;
  requierenAtencion: number;
  seguimientosVencidos: number;
}

export interface TableroBitacoras {
  kpis: KpisBitacoras;
  filas: FilaBitacora[];
  /** Incidencias activas del panel Alertas: las mismas que el módulo Incidencias, tengan o no operador en el catálogo. */
  activas: IncidenciaCentro[];
  generadoEn: string;
}

/** Valores de "¿OP CONTESTO?" que captura el formulario. */
export const OPCIONES_CONTESTO = ['Sí', 'No', 'No intentado'] as const;
export type OpcionContesto = (typeof OPCIONES_CONTESTO)[number];

export interface OpcionTipoIncidencia {
  codigo: string;
  descripcion: string;
  critica: boolean;
}

export interface OpcionRemolque {
  eco: string;
  tipo: string | null;
  placas: string | null;
}

export interface OpcionUnidad {
  eco: string;
  marca: string | null;
  placas: string | null;
}

export interface CatalogosNuevaIncidencia {
  tipos: OpcionTipoIncidencia[];
  /** Deciden si el campo "Situación" aparece para el tipo elegido. */
  situaciones: SituacionIncidencia[];
  reporta: string[];
  unidades: OpcionUnidad[];
  remolques: OpcionRemolque[];
  operadores: OperadorIncidencia[];
}

/** Datos que envía el formulario "Nueva incidencia". */
export interface EnvioNuevaIncidencia {
  noEmpleado: string;
  unidad: string | null;
  viajeCodigo: string | null;
  tipo: string;
  /** null si el tipo no tiene situaciones configuradas. */
  situacion: string | null;
  /** YYYY-MM-DD */
  fecha: string;
  /** HH:MM (24 h) */
  hora: string;
  ubicacion: string | null;
  contesto: OpcionContesto | null;
  reporta: string | null;
  comentarios: string | null;
  remolque1: string | null;
  remolque2: string | null;
  /** "lat, lng" */
  coordenadas: string | null;
  /** Opcionales, pero juntos: abren un viaje "En curso" y finalizan el anterior del operador. */
  origen: string | null;
  destino: string | null;
}

export type ResultadoNuevaIncidencia =
  | { ok: true; id: string; folio: string | null; avisoViaje?: string }
  | { ok: false; error: string };

/** "24" -> "OP-024"; valores no numéricos se muestran sin cambio. */
export function etiquetaEmpleado(noEmpleado: string): string {
  const v = noEmpleado.trim();
  if (!/^\d+$/.test(v)) return v;
  return `OP-${v.replace(/^0+(?=\d)/, '').padStart(3, '0')}`;
}

/** Normaliza para búsqueda: mayúsculas, sin acentos ni separadores ("T-204" ≈ "t204"). */
export function normalizarBusqueda(v: string | null | undefined): string {
  return (v ?? '').normalize('NFD').replace(/[̀-ͯ]/g, '').toUpperCase().replace(/[\s\-_.\/·,;]/g, '');
}

/**
 * Búsqueda por nombre, NO. EMPLEADO ("24", "024", "OP-024"), UNIDAD/ECO o viaje.
 * `q` debe venir de normalizarBusqueda().
 */
export function coincideOperador(o: OperadorIncidencia, q: string): boolean {
  if (!q) return true;
  const sinCeros = (v: string) => v.replace(/^0+(?=\d)/, '');
  const qNum = sinCeros(q.replace(/^OP/, ''));
  return (
    normalizarBusqueda(o.nombre).includes(q) ||
    normalizarBusqueda(o.etiqueta).includes(q) ||
    (/^\d+$/.test(qNum) && sinCeros(o.noEmpleado) === qNum) ||
    normalizarBusqueda(o.noEmpleado).includes(q) ||
    normalizarBusqueda(o.unidad).includes(q) ||
    normalizarBusqueda(o.viaje).includes(q)
  );
}
