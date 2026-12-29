/**
 * Corte operativo único: las bandejas diarias (Centro de control, Incidencias,
 * Entrega de turno y Bitácoras) solo muestran registros creados a partir de
 * este instante. Es una fecha FIJA, no "hoy": lo creado después del corte sigue
 * visible indefinidamente mientras siga abierto. Análisis y la Ficha 360
 * conservan el histórico completo. No se borra ni modifica nada en Supabase.
 */
export const FECHA_CORTE_OPERACION = '2026-12-19T22:02:00-06:00';

const CORTE_MS = Date.parse(FECHA_CORTE_OPERACION);

/** true si el registro (fecha ISO de creación) es anterior al corte; sin fecha cuenta como histórico. */
export function esHistorico(fecha: string | null | undefined): boolean {
  const t = fecha ? Date.parse(fecha) : NaN;
  return !(t >= CORTE_MS);
}

/** Inicio del Historial de incidencias: 1 de diciembre de 2026, 00:00 hora de México. */
export const FECHA_INICIO_HISTORIAL = '2026-12-01T00:00:00-06:00';
