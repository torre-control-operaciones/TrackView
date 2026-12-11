import type { Tono } from '@/components/centro-control/Pildoras';
import type { IncidenciaCentro } from '@/components/centro-control/tipos';
import type { AlertaSeguimiento } from '@/lib/types/dominio';

/* ------------------------------------------------------------------ */
/* Estado mostrado en el módulo (referencia 11)                        */
/* ------------------------------------------------------------------ */

export type EstadoModulo = 'Sin asignar' | 'Por atender' | 'En seguimiento' | 'Atendido' | 'Cancelada';

export const ESTADOS_MODULO: EstadoModulo[] = ['Sin asignar', 'Por atender', 'En seguimiento', 'Atendido', 'Cancelada'];

export const tonoEstadoModulo: Record<EstadoModulo, Tono> = {
  'Sin asignar': 'neutro',
  'Por atender': 'critico',
  'En seguimiento': 'alerta',
  Atendido: 'exito',
  Cancelada: 'neutro'
};

/**
 * cerrada -> Atendido · cancelada -> Cancelada · abierta sin área -> Sin asignar ·
 * abierta con seguimiento -> En seguimiento · resto -> Por atender.
 */
export function estadoModulo(i: IncidenciaCentro): EstadoModulo {
  if (i.estatus === 'cerrada') return 'Atendido';
  if (i.estatus === 'cancelada') return 'Cancelada';
  if (!i.areaEscalamiento) return 'Sin asignar';
  return i.estadoVisual === 'En seguimiento' ? 'En seguimiento' : 'Por atender';
}

export type IncidenciaModulo = IncidenciaCentro & { alerta: AlertaSeguimiento | null; estado: EstadoModulo };
