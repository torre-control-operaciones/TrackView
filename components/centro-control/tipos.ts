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
  operador: string | null;
  unidad: string | null;
  /** viajes.codigo vinculado (V-093). */
  viajeCodigo: string | null;
  areaEscalamiento: string | null;
  prioridad: Prioridad;
  estatus: EstatusIncidencia;
  estadoVisual: EstadoVisualIncidencia;
  proximoSeguimiento: string | null;
  ultimoSeguimientoFecha: string | null;
  ultimoSeguimientoTexto: string | null;
  noSiniestro: string | null;
  ajustador: string | null;
  responsabilidad: string | null;
  generoCosto: string | null;
}

export type FiltroRapido = 'todas' | 'critica_sin_area' | 'por_vencer' | 'vencido';

/** IncidenciaCruzada (capa de servicios) -> datos mínimos para la interfaz. */
export function aIncidenciaCentro(i: IncidenciaCruzada): IncidenciaCentro {
  return {
    id: i.id,
    folio: i.folio,
    tipo: i.tipo,
    operador: i.operadorFicha?.nombre ?? i.operador,
    unidad: i.unidadFicha?.eco ?? i.unidad,
    viajeCodigo: i.viajeCodigo,
    areaEscalamiento: i.areaEscalamiento,
    prioridad: i.prioridad,
    estatus: i.estatus,
    estadoVisual: i.estadoVisual,
    proximoSeguimiento: i.proximoSeguimiento,
    ultimoSeguimientoFecha: i.ultimoSeguimientoFecha,
    ultimoSeguimientoTexto: i.ultimoSeguimientoTexto,
    noSiniestro: i.noSiniestro,
    ajustador: i.ajustador,
    responsabilidad: i.responsabilidad,
    generoCosto: i.generoCosto
  };
}
