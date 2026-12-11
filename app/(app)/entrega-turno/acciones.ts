'use server';

import { revalidatePath } from 'next/cache';
import {
  ErrorServicio, TURNOS, confirmarRecepcionTurno, prepararEntregaTurno, registrarEntregaTurno,
  turnoSiguiente
} from '@/lib/services';
import type { Turno } from '@/lib/types/operacion';
import type { Resultado } from '../acciones';

const MAX_OBSERVACIONES = 2000;

function fallo(e: unknown): { ok: false; error: string } {
  if (e instanceof ErrorServicio) return { ok: false, error: e.message };
  console.error(e);
  return { ok: false, error: 'Ocurrió un error inesperado. Intenta de nuevo.' };
}

/**
 * Registra la entrega del turno saliente. El resumen (abiertas, críticas y
 * folios pendientes por área) se recalcula aquí desde INCIDENCIAS: del
 * navegador solo se aceptan el turno y las observaciones. Las incidencias no
 * se modifican.
 */
export async function registrarEntrega(datos: {
  turnoSaliente: string;
  observaciones: string;
}): Promise<Resultado<{ id: number }>> {
  const saliente = datos?.turnoSaliente as Turno;
  if (!TURNOS.includes(saliente)) return { ok: false, error: 'Selecciona un turno válido.' };
  const obs = typeof datos?.observaciones === 'string' ? datos.observaciones.trim() : '';
  if (obs.length > MAX_OBSERVACIONES) {
    return { ok: false, error: `Las observaciones no pueden pasar de ${MAX_OBSERVACIONES} caracteres.` };
  }
  try {
    const borrador = await prepararEntregaTurno();
    const entrega = await registrarEntregaTurno({
      ...borrador,
      turnoSaliente: saliente,
      turnoEntrante: turnoSiguiente(saliente),
      observaciones: obs || null
    });
    revalidatePath('/entrega-turno');
    return { ok: true, datos: { id: entrega.id } };
  } catch (e) {
    return fallo(e);
  }
}

/** Confirma la recepción con el usuario de la sesión como receptor. */
export async function confirmarRecepcion(id: number): Promise<Resultado<null>> {
  if (!Number.isSafeInteger(id) || id <= 0) return { ok: false, error: 'Entrega no válida.' };
  try {
    await confirmarRecepcionTurno(id);
    revalidatePath('/entrega-turno');
    return { ok: true, datos: null };
  } catch (e) {
    return fallo(e);
  }
}
