/**
 * Formato de fechas/horas de la operación. Se fija la zona horaria para que el
 * HTML del servidor y el del navegador coincidan (sin errores de hidratación).
 */
export const ZONA_OPERACION = 'America/Mexico_City';

const fmtHora = new Intl.DateTimeFormat('es-MX', {
  timeZone: ZONA_OPERACION, hour: '2-digit', minute: '2-digit', hour12: false
});
const fmtDia = new Intl.DateTimeFormat('es-MX', {
  timeZone: ZONA_OPERACION, day: '2-digit', month: 'short'
});
const fmtClaveDia = new Intl.DateTimeFormat('en-CA', {
  timeZone: ZONA_OPERACION, year: 'numeric', month: '2-digit', day: '2-digit'
});

function fecha(iso: string | null | undefined): Date | null {
  if (!iso) return null;
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? null : d;
}

/** "11:30" si es el mismo día que `ahora`; "12 dic, 11:30" en otro caso. */
export function horaOperacion(iso: string | null | undefined, ahora: Date): string | null {
  const d = fecha(iso);
  if (!d) return null;
  const hora = fmtHora.format(d);
  return fmtClaveDia.format(d) === fmtClaveDia.format(ahora) ? hora : `${fmtDia.format(d).replace('.', '')}, ${hora}`;
}

/** "12 dic, 11:30" siempre (historial). */
export function fechaHoraOperacion(iso: string | null | undefined): string {
  const d = fecha(iso);
  return d ? `${fmtDia.format(d).replace('.', '')}, ${fmtHora.format(d)}` : '—';
}

const fmtFechaCompleta = new Intl.DateTimeFormat('es-MX', {
  timeZone: ZONA_OPERACION, day: 'numeric', month: 'short', year: 'numeric'
});

/** "16 ene 2026, 11:30" (fecha completa con año). */
export function fechaHoraCompleta(iso: string | null | undefined): string | null {
  const d = fecha(iso);
  if (!d) return null;
  const partes = fmtFechaCompleta.formatToParts(d);
  const valor = (t: Intl.DateTimeFormatPartTypes) => partes.find((p) => p.type === t)?.value ?? '';
  return `${valor('day')} ${valor('month').replace('.', '')} ${valor('year')}, ${fmtHora.format(d)}`;
}
