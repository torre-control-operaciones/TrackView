'use server';

import { revalidatePath } from 'next/cache';
import { redirect } from 'next/navigation';
import { crearClienteOperacion } from '@/lib/supabase/operacion';
import {
  CACHE, ErrorServicio, invalidarCache, listarSeguimientos, opcionesSeguimiento, requerirContexto, registrarSeguimiento,
  type NuevoSeguimiento, type OpcionesSeguimiento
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

/** Estados disponibles y regla de tiempo del tipo de la incidencia (panel SEGUIMIENTO). */
export async function opcionesPanelSeguimiento(idIncidencia: string): Promise<Resultado<OpcionesSeguimiento>> {
  if (typeof idIncidencia !== 'string' || !UUID_O_ID.test(idIncidencia)) {
    return { ok: false, error: 'Incidencia no válida.' };
  }
  try {
    return { ok: true, datos: await opcionesSeguimiento(idIncidencia) };
  } catch (e) {
    return fallo(e);
  }
}

/**
 * Registra una actualización en SEGUIMIENTOS. La hora límite se calcula en el
 * servidor con la regla de tiempo del tipo de incidencia (el trigger la copia
 * a INCIDENCIAS.proximo_seguimiento).
 */
export async function nuevoSeguimiento(
  datos: Pick<NuevoSeguimiento, 'idIncidencia' | 'siguientePaso' | 'estado' | 'noSiniestro' | 'ajustador' | 'atencionArea' | 'responsabilidad' | 'generoCosto'>
): Promise<Resultado<Seguimiento>> {
  const id = typeof datos?.idIncidencia === 'string' ? datos.idIncidencia : '';
  const paso = typeof datos?.siguientePaso === 'string' ? datos.siguientePaso.slice(0, 2000) : '';
  const estado = typeof datos?.estado === 'string' ? datos.estado.trim().slice(0, 80) : '';
  if (!UUID_O_ID.test(id)) return { ok: false, error: 'Incidencia no válida.' };
  if (!paso.trim()) return { ok: false, error: 'Escribe la actualización / siguiente paso.' };
  try {
    const creado = await registrarSeguimiento({
      idIncidencia: id,
      siguientePaso: paso,
      estado: estado || null,
      noSiniestro: typeof datos?.noSiniestro === 'string' ? datos.noSiniestro : null,
      ajustador: typeof datos?.ajustador === 'string' ? datos.ajustador : null,
      atencionArea: datos?.atencionArea === true,
      responsabilidad: typeof datos?.responsabilidad === 'string' ? datos.responsabilidad.slice(0, 40) : null,
      generoCosto: typeof datos?.generoCosto === 'string' ? datos.generoCosto.slice(0, 40) : null,
      exigirEstado: true
    });
    revalidatePath('/', 'layout');
    return { ok: true, datos: creado };
  } catch (e) {
    return fallo(e);
  }
}
