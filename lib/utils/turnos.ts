/**
 * Turnos de la operación (dos turnos de 12 horas, hora de America/Mexico_City):
 *   Diurno:   07:00 – 18:59
 *   Nocturno: 19:00 – 06:59
 * Sin dependencias de servidor: lo usan la pantalla (reloj en vivo) y los servicios.
 */
import type { Turno } from '@/lib/types/operacion';
import { ZONA_OPERACION } from './formato';

export const TURNOS: readonly Turno[] = ['Diurno', 'Nocturno'];

export const HORA_INICIO_DIURNO = 7;
export const HORA_INICIO_NOCTURNO = 19;

const fmtHora = new Intl.DateTimeFormat('en-US', { timeZone: ZONA_OPERACION, hour: 'numeric', hourCycle: 'h23' });

export function esTurno(v: unknown): v is Turno {
  return TURNOS.includes(v as Turno);
}

/** Diurno -> Nocturno -> Diurno. */
export function turnoSiguiente(t: Turno): Turno {
  return t === 'Diurno' ? 'Nocturno' : 'Diurno';
}

/** Turno en curso (saliente) y el que lo recibe, según la hora de México. */
export function turnoDe(fecha = new Date()): { saliente: Turno; entrante: Turno } {
  const h = Number(fmtHora.format(fecha)) % 24;
  const saliente: Turno = h >= HORA_INICIO_DIURNO && h < HORA_INICIO_NOCTURNO ? 'Diurno' : 'Nocturno';
  return { saliente, entrante: turnoSiguiente(saliente) };
}
