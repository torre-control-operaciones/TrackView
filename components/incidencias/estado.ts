import type { IncidenciaCentro } from '@/components/centro-control/tipos';
import type { AlertaSeguimiento } from '@/lib/types/dominio';

/* ------------------------------------------------------------------ */
/* Estado mostrado en el módulo (referencia 11)                        */
/* ------------------------------------------------------------------ */

export type EstadoModulo = 'Sin asignar' | 'Por atender' | 'En seguimiento' | 'Solo registro' | 'Cerrada' | 'Cancelada';

export const ESTADOS_MODULO: EstadoModulo[] = ['Sin asignar', 'Por atender', 'En seguimiento', 'Solo registro', 'Cerrada', 'Cancelada'];


/**
 * cerrada -> Cerrada · cancelada -> Cancelada · abierta sin área -> Sin asignar ·
 * abierta con seguimiento -> En seguimiento · resto -> Por atender.
 */
export function estadoModulo(i: IncidenciaCentro): EstadoModulo {
  if (i.estadoVisual === 'Solo registro') return 'Solo registro';
  if (i.estatus === 'cerrada') return 'Cerrada';
  if (i.estatus === 'cancelada') return 'Cancelada';
  if (!i.areaEscalamiento) return 'Sin asignar';
  return i.estadoVisual === 'En seguimiento' ? 'En seguimiento' : 'Por atender';
}

export type IncidenciaModulo = IncidenciaCentro & { alerta: AlertaSeguimiento | null; estado: EstadoModulo };
