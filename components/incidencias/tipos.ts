import { aIncidenciaCentro, type IncidenciaCentro } from '@/components/centro-control/tipos';
import type { Tono } from '@/components/centro-control/Pildoras';
import { UMBRAL_POR_VENCER_MIN, duracion } from '@/lib/services/reglas';
import type { IncidenciaCruzada } from '@/lib/types/dominio';

/**
 * Modelos del módulo "Incidencias" (referencia 11). Solo tipos y funciones
 * puras: se usan en el servidor (page.tsx) y en el cliente.
 */

/** Incidencia reducida a lo que muestra el módulo (tabla + panel de detalle). */
export interface IncidenciaModulo extends IncidenciaCentro {
  viajeCodigo: string | null;
  noEmpleado: string | null;
}

export function aIncidenciaModulo(i: IncidenciaCruzada): IncidenciaModulo {
  return { ...aIncidenciaCentro(i), viajeCodigo: i.viajeCodigo, noEmpleado: i.noEmpleado };
}

/** Columna "Estado" del módulo, con los valores de la referencia. */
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
 * Abierta sin "area_escalamiento" -> Sin asignar; abierta con área -> En
 * seguimiento (si ya tiene SEGUIMIENTOS) o Por atender; cerrada -> Atendido.
 */
export function estadoModulo(i: Pick<IncidenciaCentro, 'estatus' | 'areaEscalamiento' | 'ultimoSeguimientoFecha'>): EstadoModulo {
  if (i.estatus === 'cerrada') return 'Atendido';
  if (i.estatus === 'cancelada') return 'Cancelada';
  if (!i.areaEscalamiento) return 'Sin asignar';
  return i.ultimoSeguimientoFecha ? 'En seguimiento' : 'Por atender';
}

/** Estado del tiempo de seguimiento (proximo_seguimiento contra la hora actual). */
export type TipoTiempo = 'vencido' | 'por_vencer' | 'en_plazo' | 'sin_limite' | 'concluido' | 'cancelado';

export interface EstadoTiempo {
  tipo: TipoTiempo;
  /** Texto de la píldora: "Vence en 12 min", "Vencido hace 20 min"... */
  texto: string;
  /** Minutos hasta el vencimiento (negativo si ya venció). */
  minutos: number | null;
}

export function estadoTiempo(
  i: Pick<IncidenciaCentro, 'estatus' | 'proximoSeguimiento'>,
  ahora: Date
): EstadoTiempo {
  if (i.estatus === 'cerrada') return { tipo: 'concluido', texto: 'Atendida', minutos: null };
  if (i.estatus === 'cancelada') return { tipo: 'cancelado', texto: 'Cancelada', minutos: null };
  const limite = i.proximoSeguimiento ? new Date(i.proximoSeguimiento).getTime() : NaN;
  if (Number.isNaN(limite)) return { tipo: 'sin_limite', texto: 'Sin programar', minutos: null };
  const minutos = Math.round((limite - ahora.getTime()) / 60_000);
  if (minutos < 0) return { tipo: 'vencido', texto: `Vencido hace ${duracion(minutos)}`, minutos };
  if (minutos <= UMBRAL_POR_VENCER_MIN) return { tipo: 'por_vencer', texto: `Vence en ${duracion(minutos)}`, minutos };
  return { tipo: 'en_plazo', texto: `Vence en ${duracion(minutos)}`, minutos };
}
