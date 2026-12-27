/**
 * Lectura de fechas heredadas y claves de mes en hora de México. Funciones
 * puras: se usan tanto en la capa de servicios como en los componentes.
 */
import { ZONA_OPERACION } from './formato';

export const MESES_CORTOS = ['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'sep', 'oct', 'nov', 'dic'];

/**
 * Interpreta los formatos que conviven en la base: "2026-01-16",
 * "16/01/2026" (heredado de Excel), número de serie de Excel (46037) y
 * marcas de tiempo ISO. Devuelve la fecha y si trae hora.
 */
export function leerFecha(valor: unknown): { fecha: Date; conHora: boolean } | null {
  const v = valor === null || valor === undefined ? '' : String(valor).trim();
  if (!v) return null;
  let m = v.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (m) return { fecha: new Date(Date.UTC(+m[1], +m[2] - 1, +m[3], 12)), conHora: false };
  m = v.match(/^(\d{1,2})\/(\d{1,2})\/(\d{2,4})$/);
  if (m) {
    const anio = m[3].length === 2 ? 2000 + +m[3] : +m[3];
    return { fecha: new Date(Date.UTC(anio, +m[2] - 1, +m[1], 12)), conHora: false };
  }
  if (/^\d{5}(\.\d+)?$/.test(v)) {
    return { fecha: new Date(Date.UTC(1899, 11, 30, 12) + Math.floor(Number(v)) * 86_400_000), conHora: false };
  }
  const d = new Date(v);
  return Number.isNaN(d.getTime()) ? null : { fecha: d, conHora: true };
}

/** Año, mes, día, hora y minuto en hora de México. */
export function partesFecha(d: Date) {
  const p = Object.fromEntries(new Intl.DateTimeFormat('en-CA', {
    timeZone: ZONA_OPERACION, year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23'
  }).formatToParts(d).map((x) => [x.type, x.value]));
  return { anio: +p.year, mes: +p.month, dia: +p.day, hora: p.hour, minuto: p.minute };
}

/** "AAAA-MM" en hora de México. */
export function claveMes(d: Date): string {
  const p = partesFecha(d);
  return `${p.anio}-${String(p.mes).padStart(2, '0')}`;
}

/** "AAAA-MM" -> "dic 2026". */
export function nombreMes(clave: string): string {
  const [a, m] = clave.split('-');
  return `${MESES_CORTOS[+m - 1]} ${a}`;
}

/** Meses consecutivos ("AAAA-MM") entre dos fechas, ambos incluidos. */
export function mesesEntre(desde: Date, hasta: Date): string[] {
  const fin = claveMes(hasta);
  const [a, m] = claveMes(desde).split('-').map(Number);
  const salida: string[] = [];
  for (let anio = a, mes = m; salida.length < 240; mes++) {
    if (mes > 12) { mes = 1; anio++; }
    const k = `${anio}-${String(mes).padStart(2, '0')}`;
    if (k > fin) break;
    salida.push(k);
  }
  return salida;
}

/** Meses completos cumplidos entre dos fechas (edad, antigüedad). null si falta alguna o están invertidas. */
export function mesesCumplidos(desde: unknown, hasta: unknown): number | null {
  const [a, b] = [leerFecha(desde), leerFecha(hasta)];
  if (!a || !b) return null;
  const [p, q] = [partesFecha(a.fecha), partesFecha(b.fecha)];
  const meses = (q.anio - p.anio) * 12 + q.mes - p.mes - (q.dia < p.dia ? 1 : 0);
  return meses < 0 ? null : meses;
}

/** Desfase de la hora de México (UTC-6, sin horario de verano desde 2022). */
const DESFASE_MX_MS = 6 * 3_600_000;

/**
 * Marca de tiempo (ms) del evento de una incidencia: FECHA + HORA capturadas
 * y, si no hay FECHA, la fecha de alta (creado_en). null si no se puede leer.
 */
export function marcaIncidencia(fecha: string | null | undefined, hora: string | null | undefined, creadoEn?: string | null): number | null {
  const f = leerFecha(fecha);
  if (f) {
    if (f.conHora) return f.fecha.getTime();
    const d = f.fecha;
    let minutos = 0;
    const h = String(hora ?? '').trim();
    const m = h.match(/^(\d{1,2}):(\d{2})/);
    if (m) minutos = Math.min(23, +m[1]) * 60 + Math.min(59, +m[2]);
    else if (/^0?\.\d+$/.test(h)) minutos = Math.round(Number(h) * 1440); // fracción de día de Excel
    return Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate()) + minutos * 60_000 + DESFASE_MX_MS;
  }
  return leerFecha(creadoEn)?.fecha.getTime() ?? null;
}

const numeroFolio = (folio: string | null | undefined) => Number(String(folio ?? '').replace(/\D/g, '')) || 0;

/**
 * Orden cronológico estricto, de la más reciente a la más antigua:
 * fecha/hora del evento, luego fecha de alta y, por último, folio consecutivo.
 */
export function compararIncidenciasRecientes(
  a: { fecha?: string | null; hora?: string | null; creadoEn?: string | null; folio?: string | null },
  b: { fecha?: string | null; hora?: string | null; creadoEn?: string | null; folio?: string | null }
): number {
  const ta = marcaIncidencia(a.fecha, a.hora, a.creadoEn) ?? -Infinity;
  const tb = marcaIncidencia(b.fecha, b.hora, b.creadoEn) ?? -Infinity;
  if (ta !== tb) return tb > ta ? 1 : -1;
  const ca = leerFecha(a.creadoEn)?.fecha.getTime() ?? 0;
  const cb = leerFecha(b.creadoEn)?.fecha.getTime() ?? 0;
  return cb - ca || numeroFolio(b.folio) - numeroFolio(a.folio);
}
