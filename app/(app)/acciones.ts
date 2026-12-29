'use server';

import { revalidatePath } from 'next/cache';
import { redirect } from 'next/navigation';
import { crearClienteOperacion } from '@/lib/supabase/operacion';
import {
  CACHE, ErrorServicio, cambiarEstadoArea, datosReporteEvento, datosReporteIncidencia, datosReporteOperador, invalidarCache, listarSeguimientos, opcionesSeguimiento, requerirContexto, registrarSeguimiento,
  type NuevoSeguimiento, type OpcionesSeguimiento
} from '@/lib/services';
import type { EstadoVisualIncidencia, Seguimiento } from '@/lib/types/dominio';
import type { DatosEvento } from '@/lib/reportes/excel-evento';
import type { DatosExpediente, DatosReporte, PlantillaReporte } from '@/lib/reportes/plantillas';

export type Resultado<T> = { ok: true; datos: T } | { ok: false; error: string };

function fallo(e: unknown): { ok: false; error: string } {
  if (e instanceof ErrorServicio) return { ok: false, error: e.message };
  console.error(e);
  return { ok: false, error: 'Ocurrió un error inesperado. Intenta de nuevo.' };
}

const UUID_O_ID = /^[A-Za-z0-9-]{1,64}$/;

/**
 * Token de acceso (JWT de corta duración) para Supabase Realtime. Las cookies
 * de sesión son HttpOnly, así que el navegador no puede leerlas: el servidor
 * valida la sesión y el perfil activo y entrega solo el access token (nunca el
 * refresh token). La llamada pasa por proxy.ts, que renueva la sesión.
 */
export async function tokenTiempoReal(): Promise<{ token: string; expira: number } | null> {
  try {
    await requerirContexto();
    const op = await crearClienteOperacion();
    const { data } = await op.auth.getSession();
    const s = data.session;
    if (!s?.access_token) return null;
    return { token: s.access_token, expira: (s.expires_at ?? Math.floor(Date.now() / 1000) + 300) * 1000 };
  } catch {
    return null;
  }
}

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

/** Botón "Actualizar estado" de una incidencia asignada a un área. El servicio valida estado y permisos. */
export async function actualizarEstadoIncidencia(
  idIncidencia: string, desde: EstadoVisualIncidencia, hacia: EstadoVisualIncidencia
): Promise<Resultado<null>> {
  if (typeof idIncidencia !== 'string' || !UUID_O_ID.test(idIncidencia)) return { ok: false, error: 'Incidencia no válida.' };
  try {
    await cambiarEstadoArea(idIncidencia, desde, hacia);
    return { ok: true, datos: null };
  } catch (e) {
    return fallo(e);
  } finally {
    // También si falló: otra persona pudo cambiarla y la pantalla muestra un estado viejo.
    revalidatePath('/', 'layout');
  }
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

/** Datos del reporte PDF: incidencia, SEGUIMIENTOS (del primero al último) y plantillas aplicables. */
export async function reporteIncidencia(
  idIncidencia: string
): Promise<Resultado<{ datos: DatosReporte; plantillas: PlantillaReporte[] }>> {
  if (typeof idIncidencia !== 'string' || !UUID_O_ID.test(idIncidencia)) {
    return { ok: false, error: 'Incidencia no válida.' };
  }
  try {
    return { ok: true, datos: await datosReporteIncidencia(idIncidencia) };
  } catch (e) {
    return fallo(e);
  }
}

/** Datos del formato de evento en Excel (Sodisa / Kimberly-Clark). */
export async function reporteEvento(idIncidencia: string): Promise<Resultado<DatosEvento>> {
  if (typeof idIncidencia !== 'string' || !UUID_O_ID.test(idIncidencia)) {
    return { ok: false, error: 'Incidencia no válida.' };
  }
  try {
    return { ok: true, datos: await datosReporteEvento(idIncidencia) };
  } catch (e) {
    return fallo(e);
  }
}

/** Datos del expediente PDF del operador (con la evaluación del período elegido) y plantillas de operador activas. */
export async function reporteOperador(
  noEmpleado: string, dias: number
): Promise<Resultado<{ datos: DatosExpediente; plantillas: PlantillaReporte[] }>> {
  if (typeof noEmpleado !== 'string' || !noEmpleado.trim() || noEmpleado.length > 30) return { ok: false, error: 'Operador no válido.' };
  try {
    return { ok: true, datos: await datosReporteOperador(noEmpleado, dias) };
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
  datos: Pick<NuevoSeguimiento, 'idIncidencia' | 'siguientePaso' | 'estado' | 'noSiniestro' | 'ajustador' | 'responsabilidad' | 'generoCosto'>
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
