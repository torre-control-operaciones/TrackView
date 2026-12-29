/**
 * Tipos y reglas puras de los catálogos (se pueden usar en el cliente).
 */

export interface TipoIncidencia {
  codigo: string;
  descripcion: string;
  critica: boolean;
  /** cat_tipos_incidencia.severidad: 'critico' | 'alto' | 'medio' | 'bajo'. */
  severidad: string;
  /** cat_tipos_incidencia.area: área a la que pertenece el tipo (informativa). */
  area: string | null;
  /**
   * Regla de tiempo: minutos entre seguimientos (cat_tipos_incidencia.tiempo_seguimiento_minutos).
   * 0 = sin tiempo de seguimiento (solo registro informativo, sin SLA).
   */
  tiempoSeguimientoMinutos: number;
  /** cat_tipos_incidencia.transferencia_automatica: al registrarse se asigna sola a su área destino. */
  transferenciaAutomatica: boolean;
  /** cat_tipos_incidencia.area_transferencia_auto (área destino de la transferencia automática). */
  areaTransferenciaAuto: string | null;
  /** cat_tipos_incidencia.meta_respuesta_area_minutos (meta informativa de atención del área). */
  metaRespuestaAreaMinutos: number | null;
  /** cat_tipos_incidencia.meta_resolucion_area_minutos (tiempo objetivo para resolver). */
  metaResolucionAreaMinutos: number | null;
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

/** Situación de incidencia (cat_opciones, catalogo = 'situaciones_incidencia'). */
export interface SituacionIncidencia {
  id: string;
  valor: string;
  /** cat_tipos_incidencia.codigo de los tipos en los que aparece el campo "Situación". */
  tiposCodigos: string[];
  activo: boolean;
  orden: number;
  /** Regla de tiempo propia (cat_opciones.tiempo_seguimiento_minutos); null = usa la del tipo. */
  tiempoSeguimientoMinutos: number | null;
}

export const CATALOGO_ESTADOS = 'estados_incidencia';
export const CATALOGO_SITUACIONES = 'situaciones_incidencia';
export const MINUTOS_SEGUIMIENTO_POR_DEFECTO = 60;
/** Límite de la regla: 30 días. */
export const MINUTOS_SEGUIMIENTO_MAXIMO = 43_200;
export const SEVERIDADES = ['critico', 'alto', 'medio', 'bajo'] as const;

export const ESTADOS_POR_DEFECTO = [
  'Por atender', 'En seguimiento', 'En espera de ajustador', 'En taller', 'Atendida', 'Cerrada'
] as const;

/** Situaciones activas del tipo; vacío = el tipo no pide situación y el campo queda oculto. */
export function situacionesDeTipo(situaciones: readonly SituacionIncidencia[], codigo: string | null | undefined): string[] {
  if (!codigo) return [];
  return situaciones.filter((s) => s.activo && s.tiposCodigos.includes(codigo)).map((s) => s.valor);
}

/** Regla de tiempo propia de la situación; null = aplica la del tipo. Cuenta aunque la situación ya esté inactiva. */
export function minutosDeSituacion(situaciones: readonly SituacionIncidencia[], situacion: string | null | undefined): number | null {
  return situaciones.find((s) => s.valor === situacion)?.tiempoSeguimientoMinutos ?? null;
}

/** "Parada no autorizada · WC"; solo el tipo si no tiene situación. */
export function tipoConSituacion(i: { tipo: string | null; situacion?: string | null }): string | null {
  return [i.tipo, i.situacion].filter(Boolean).join(' · ') || null;
}

/** Regla 0: el tipo no genera hora límite ni alertas Por vencer / Vencida. */
export const MINUTOS_SIN_SEGUIMIENTO = 0;
export const TEXTO_SIN_SEGUIMIENTO = 'Sin seguimiento (solo registro)';
/** Etiqueta de la alerta de una incidencia cuyo tipo no tiene tiempo de seguimiento. */
export const TEXTO_SOLO_REGISTRO = 'Solo registro (sin SLA)';

export function esSinSeguimiento(minutos: number | null | undefined): boolean {
  return minutos === MINUTOS_SIN_SEGUIMIENTO;
}

/** Valor de la columna -> minutos válidos (0 o null = sin seguimiento; 60 si falta o no es válido). */
export function minutosRegla(v: unknown): number {
  // null explícito en la columna = sin seguimiento; columna ausente (SQL sin ejecutar) = 60.
  if (v === null) return MINUTOS_SIN_SEGUIMIENTO;
  if (v === undefined || v === '') return MINUTOS_SEGUIMIENTO_POR_DEFECTO;
  const n = Math.round(Number(v));
  if (n === MINUTOS_SIN_SEGUIMIENTO) return MINUTOS_SIN_SEGUIMIENTO;
  return Number.isFinite(n) && n >= 1 && n <= MINUTOS_SEGUIMIENTO_MAXIMO ? n : MINUTOS_SEGUIMIENTO_POR_DEFECTO;
}

/** 0 -> "Sin seguimiento (solo registro)" · 15 -> "15 min" · 90 -> "1 h 30 min" · 120 -> "2 h". */
export function textoRegla(minutos: number): string {
  if (esSinSeguimiento(minutos)) return TEXTO_SIN_SEGUIMIENTO;
  if (minutos < 60) return `${minutos} min`;
  const h = Math.floor(minutos / 60);
  const m = minutos % 60;
  return m ? `${h} h ${m} min` : `${h} h`;
}
