import type { EstadoVisualIncidencia, EstatusIncidencia } from '@/lib/types/dominio';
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
