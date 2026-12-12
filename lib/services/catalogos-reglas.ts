/**
 * Tipos y reglas puras de los catálogos (se pueden usar en el cliente).
 */

export interface TipoIncidencia {
  codigo: string;
  descripcion: string;
  critica: boolean;
  /** cat_tipos_incidencia.severidad: 'critico' | 'alto' | 'medio' | 'bajo'. */
  severidad: string;
  /** Regla de tiempo: minutos entre seguimientos (cat_tipos_incidencia.tiempo_seguimiento_minutos). */
  tiempoSeguimientoMinutos: number;
}

/** Estado de incidencia (cat_opciones, catalogo = 'estados_incidencia'). */
export interface EstadoIncidencia {
  id: string;
  valor: string;
  /** cat_tipos_incidencia.codigo; null = aplica a todos los tipos. */
  tipoCodigo: string | null;
  activo: boolean;
  orden: number;
}

export const CATALOGO_ESTADOS = 'estados_incidencia';
export const MINUTOS_SEGUIMIENTO_POR_DEFECTO = 60;
/** Límite de la regla: 30 días. */
export const MINUTOS_SEGUIMIENTO_MAXIMO = 43_200;
export const SEVERIDADES = ['critico', 'alto', 'medio', 'bajo'] as const;

export const ESTADOS_POR_DEFECTO = [
  'Por atender', 'En seguimiento', 'En espera de ajustador', 'En taller', 'Atendida', 'Cerrada'
] as const;

/** Valor de la columna -> minutos válidos (60 si falta o no es válido). */
export function minutosRegla(v: unknown): number {
  const n = Math.round(Number(v));
  return Number.isFinite(n) && n >= 1 && n <= MINUTOS_SEGUIMIENTO_MAXIMO ? n : MINUTOS_SEGUIMIENTO_POR_DEFECTO;
}

/** 15 -> "15 min" · 90 -> "1 h 30 min" · 120 -> "2 h". */
export function textoRegla(minutos: number): string {
  if (minutos < 60) return `${minutos} min`;
  const h = Math.floor(minutos / 60);
  const m = minutos % 60;
  return m ? `${h} h ${m} min` : `${h} h`;
}
