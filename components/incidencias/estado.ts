import type { IncidenciaCentro } from '@/components/centro-control/tipos';
import type { AlertaSeguimiento, EstadoVisualIncidencia } from '@/lib/types/dominio';

/* ------------------------------------------------------------------ */
/* Estado mostrado en el módulo (referencia 11)                        */
/* ------------------------------------------------------------------ */

export type EstadoModulo = 'Sin asignar' | EstadoVisualIncidencia;

export const ESTADOS_MODULO: EstadoModulo[] = ['Sin asignar', 'Por atender', 'En proceso', 'Resuelta', 'En seguimiento', 'Solo registro', 'Cerrada', 'Cancelada'];


/**
 * Abierta sin área -> Sin asignar; en los demás casos, su estado visible.
 */
export function estadoModulo(i: IncidenciaCentro): EstadoModulo {
  return i.estatus === 'abierta' && !i.soloRegistro && !i.areaEscalamiento ? 'Sin asignar' : i.estadoVisual;
}

export type IncidenciaModulo = IncidenciaCentro & { alerta: AlertaSeguimiento | null; estado: EstadoModulo };
