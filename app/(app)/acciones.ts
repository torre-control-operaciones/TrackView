'use server';

import { revalidatePath } from 'next/cache';
import { redirect } from 'next/navigation';
import { crearClienteOperacion } from '@/lib/supabase/operacion';
import {
  CACHE, ErrorServicio, invalidarCache, listarSeguimientos, requerirContexto, registrarSeguimiento, type NuevoSeguimiento
} from '@/lib/services';
import type { Seguimiento } from '@/lib/types/dominio';

export type Resultado<T> = { ok: true; datos: T } | { ok: false; error: string };

function fallo(e: unknown): { ok: false; error: string } {
  if (e instanceof ErrorServicio) return { ok: false, error: e.message };
  console.error(e);
  return { ok: false, error: 'Ocurrió un error inesperado. Intenta de nuevo.' };
}

const UUID_O_ID = /^[A-Za-z0-9-]{1,64}$/;

export async function cerrarSesion(): Promise<void> {
  const op = await crearClienteOperacion();
  await op.auth.signOut();
  redirect('/login');
}

/**
 * Botón "Actualizar datos" del menú: descarta la caché del servidor de este
 * usuario y de Flota (UNIDADES, VELOCIDADES, ESTADIAS, CAMARAS) y la caché de
 * navegación del cliente, y vuelve a pintar la vista actual con datos nuevos.
 */
export async function actualizarDatos(): Promise<void> {
  const { sesion } = await requerirContexto();
  invalidarCache(`${CACHE.operacion}${sesion.usuarioId}:`, CACHE.indiceFlota, CACHE.analisisFlota);
  revalidatePath('/', 'layout');
}

/** Historial de SEGUIMIENTOS de una incidencia (más reciente primero). */
export async function historialSeguimientos(idIncidencia: string): Promise<Resultado<Seguimiento[]>> {
  if (typeof idIncidencia !== 'string' || !UUID_O_ID.test(idIncidencia)) {
    return { ok: false, error: 'Incidencia no válida.' };
  }
  try {
    return { ok: true, datos: await listarSeguimientos(idIncidencia) };
  } catch (e) {
    return fallo(e);
  }
}

/** Registra una actualización en SEGUIMIENTOS (el trigger actualiza la incidencia). */
export async function nuevoSeguimiento(
  datos: Pick<NuevoSeguimiento, 'idIncidencia' | 'siguientePaso' | 'fechaLimite' | 'noSiniestro' | 'ajustador'>
): Promise<Resultado<Seguimiento>> {
  const id = typeof datos?.idIncidencia === 'string' ? datos.idIncidencia : '';
  const paso = typeof datos?.siguientePaso === 'string' ? datos.siguientePaso.slice(0, 2000) : '';
  const limite = typeof datos?.fechaLimite === 'string' && datos.fechaLimite ? datos.fechaLimite : null;
  if (!UUID_O_ID.test(id)) return { ok: false, error: 'Incidencia no válida.' };
  if (limite && Number.isNaN(new Date(limite).getTime())) {
    return { ok: false, error: 'La fecha límite no es válida.' };
  }
  try {
    const creado = await registrarSeguimiento({
      idIncidencia: id,
      siguientePaso: paso,
      fechaLimite: limite ? new Date(limite).toISOString() : null,
      noSiniestro: typeof datos?.noSiniestro === 'string' ? datos.noSiniestro : null,
      ajustador: typeof datos?.ajustador === 'string' ? datos.ajustador : null
    });
    revalidatePath('/centro-control');
    return { ok: true, datos: creado };
  } catch (e) {
    return fallo(e);
  }
}
