import type { EstadoVisualIncidencia, EstatusIncidencia, IncidenciaCruzada } from '@/lib/types/dominio';
import type { Prioridad } from '@/lib/types/operacion';

/**
 * Incidencia ya cruzada (OPERADORES + UNIDADES) reducida a lo que muestra el
 * Centro de control, para no enviar fichas completas al navegador.
 */
export interface IncidenciaCentro {
  id: string;
  folio: string | null;
  tipo: string | null;
  situacion?: string | null;
  operador: string | null;
  unidad: string | null;
  /** REMOLQUE 1 / REMOLQUE 2 (ECO). */
  remolque1?: string | null;
  remolque2?: string | null;
  /** FECHA y HORA capturadas del evento (orden cronológico). */
  fecha?: string | null;
  hora?: string | null;
  /** viajes.codigo vinculado (V-093). */
  viajeCodigo: string | null;
  areaEscalamiento: string | null;
  prioridad: Prioridad;
  estatus: EstatusIncidencia;
  estadoVisual: EstadoVisualIncidencia;
  proximoSeguimiento: string | null;
  ultimoSeguimientoFecha: string | null;
  ultimoSeguimientoTexto: string | null;
  /** Alta de la incidencia: inicio del plazo de la regla de tiempo si aún no hay seguimientos. */
  creadoEn?: string | null;
  noSiniestro: string | null;
  ajustador: string | null;
  responsabilidad: string | null;
  generoCosto: string | null;
  /** Tipo sin tiempo de seguimiento: solo registro, sin SLA (nunca vence). */
  soloRegistro?: boolean;
  /** Cronómetro del área destino (INCIDENCIAS.transferida_en / atendida_area_en). */
  transferidaEn?: string | null;
  atendidaAreaEn?: string | null;
  resueltaAreaEn?: string | null;
  metaRespuestaAreaMin?: number | null;
  metaResolucionAreaMin?: number | null;
  /** Estados a los que el usuario puede pasarla (botón "Actualizar estado"). */
  acciones: EstadoVisualIncidencia[];
}

const TIPOS_CON_ASEGURADORA = ['PERCANCE', 'ROBO', 'ATROPELL', 'SINIESTRO', 'CHOQUE', 'COLISION', 'VOLCADURA', 'ASEGURADORA'];
const normalizar = (t: string | null) => (t ?? '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toUpperCase();
const lleno = (v: string | null) => !!v && v.trim() !== '';

/** La incidencia involucra aseguradora: por tipo (percance, robo, atropellamiento…) o porque ya tiene datos de siniestro. */
export function involucraAseguradora(i: Pick<IncidenciaCentro, 'tipo' | 'noSiniestro' | 'ajustador'>): boolean {
  const tipo = normalizar(i.tipo);
  return TIPOS_CON_ASEGURADORA.some((t) => tipo.includes(t)) || lleno(i.noSiniestro) || lleno(i.ajustador);
}

/** Falta capturar el No. de siniestro o el ajustador (una vez guardados ambos ya no se editan). */
export function faltanDatosAseguradora(i: Pick<IncidenciaCentro, 'tipo' | 'noSiniestro' | 'ajustador'>): boolean {
  return involucraAseguradora(i) && (!lleno(i.noSiniestro) || !lleno(i.ajustador));
}

/** Responsabilidad / Generó costo: opciones de captura antes del cierre. */
export const OPCIONES_RESPONSABILIDAD = ['Responsable', 'Afectado'] as const;
export const OPCIONES_GENERO_COSTO = ['Con costo', 'Sin costo'] as const;

/** Valor guardado (p. ej. "AFECTADO") -> opción del catálogo ("Afectado"), o null. */
export function opcionDe<T extends string>(opciones: readonly T[], valor: string | null | undefined): T | null {
  const v = normalizar(valor ?? null).replace(/\s+/g, ' ').trim();
  return opciones.find((o) => normalizar(o) === v) ?? null;
}

/** Datos que faltan para poder cerrar una incidencia de aseguradora/siniestro (No. de siniestro y Ajustador son opcionales). */
export function faltantesCierreAseguradora(i: Pick<IncidenciaCentro, 'tipo' | 'noSiniestro' | 'ajustador' | 'responsabilidad' | 'generoCosto'>): string[] {
  if (!involucraAseguradora(i)) return [];
  const faltan: string[] = [];
  if (!opcionDe(OPCIONES_RESPONSABILIDAD, i.responsabilidad)) faltan.push('Responsabilidad');
  if (!opcionDe(OPCIONES_GENERO_COSTO, i.generoCosto)) faltan.push('Generó costo');
  return faltan;
}

export type FiltroRapido = 'todas' | 'critica_sin_area' | 'por_vencer' | 'vencido';

/** IncidenciaCruzada (capa de servicios) -> datos mínimos para la interfaz. */
export function aIncidenciaCentro(i: IncidenciaCruzada): IncidenciaCentro {
  return {
    id: i.id,
    folio: i.folio,
    tipo: i.tipo,
    situacion: i.situacion ?? null,
    operador: i.operadorFicha?.nombre ?? i.operador,
    unidad: i.unidadFicha?.eco ?? i.unidad,
    remolque1: i.remolque1Ficha?.eco ?? i.remolque1,
    remolque2: i.remolque2Ficha?.eco ?? i.remolque2,
    fecha: i.fecha,
    hora: i.hora,
    viajeCodigo: i.viajeCodigo,
    areaEscalamiento: i.areaEscalamiento,
    prioridad: i.prioridad,
    estatus: i.estatus,
    estadoVisual: i.estadoVisual,
    proximoSeguimiento: i.proximoSeguimiento,
    ultimoSeguimientoFecha: i.ultimoSeguimientoFecha,
    ultimoSeguimientoTexto: i.ultimoSeguimientoTexto,
    creadoEn: i.creadoEn,
    noSiniestro: i.noSiniestro,
    ajustador: i.ajustador,
    responsabilidad: i.responsabilidad,
    generoCosto: i.generoCosto,
    soloRegistro: i.soloRegistro ?? false,
    transferidaEn: i.transferidaEn ?? null,
    atendidaAreaEn: i.atendidaAreaEn ?? null,
    resueltaAreaEn: i.resueltaAreaEn ?? null,
    metaRespuestaAreaMin: i.metaRespuestaAreaMin ?? null,
    metaResolucionAreaMin: i.metaResolucionAreaMin ?? null,
    acciones: i.acciones
  };
}
