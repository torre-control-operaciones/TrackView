import { revalidatePath } from 'next/cache';
import { ErrorServicio, obtenerSesion, type Sesion } from '@/lib/services';
import { esDesarrollador } from '@/lib/auth/modulos';
import { buscarPerfil } from '@/lib/auth/perfil';
import { crearAdminOperacion } from '@/lib/supabase/operacion';

/**
 * Utilidades de /api/admin/*.
 *
 * Cada endpoint llama primero a guardiaAdmin(): sin sesión válida responde
 * 401 y, si el perfil no tiene puede_administrar = true ni rol Desarrollador,
 * 403. lib/services/admin.service.ts vuelve a validar los permisos y protege
 * las cuentas Desarrollador; aquí sus errores se traducen a códigos HTTP.
 */

const ESTADO_HTTP = {
  NO_AUTENTICADO: 401,
  SIN_PERMISO: 403,
  NO_ENCONTRADO: 404,
  DATOS_INVALIDOS: 400,
  BASE_DE_DATOS: 500
} as const;

const SIN_CACHE = { 'Cache-Control': 'no-store' };

/** puede_administrar = true o rol Desarrollador (validación del servidor, no del cliente). */
export function esAdministradorApi(sesion: Sesion): boolean {
  return sesion.acceso.administrar === true || esDesarrollador(sesion.rol);
}

/**
 * Sesión + permiso de administración. Devuelve la sesión o la respuesta de
 * rechazo (401 sin sesión, 403 sin permiso).
 */
export async function guardiaAdmin(): Promise<{ sesion: Sesion } | { rechazo: Response }> {
  const sesion = await obtenerSesion().catch(() => null);
  if (!sesion) return { rechazo: json({ ok: false, error: 'Inicia sesión para continuar.' }, 401) };
  if (!esAdministradorApi(sesion)) {
    return { rechazo: json({ ok: false, error: 'No tienes permiso para realizar esta operación.' }, 403) };
  }
  return { sesion };
}

/**
 * Las cuentas Desarrollador son invisibles para cualquier otro rol: para
 * quien no es Desarrollador, el destino se reporta como inexistente (404).
 */
export async function cuentaOcultaPara(sesion: Sesion, id: string): Promise<boolean> {
  if (esDesarrollador(sesion.rol)) return false;
  try {
    const { perfil } = await buscarPerfil(crearAdminOperacion(), { id });
    return !!perfil && esDesarrollador(perfil.rol);
  } catch {
    return true; // Sin poder comprobarlo, no se permite operar.
  }
}

export function json(cuerpo: unknown, status = 200) {
  return Response.json(cuerpo, { status, headers: SIN_CACHE });
}

/** Rechaza peticiones de otro origen (los route handlers no tienen la verificación CSRF de las Server Actions). */
export function mismoOrigen(request: Request): boolean {
  const origen = request.headers.get('origin');
  if (!origen) return false;
  const host = request.headers.get('x-forwarded-host') ?? request.headers.get('host');
  try {
    return new URL(origen).host === host;
  } catch {
    return false;
  }
}

export async function leerJson(request: Request): Promise<Record<string, unknown>> {
  try {
    const cuerpo = await request.json();
    if (cuerpo && typeof cuerpo === 'object' && !Array.isArray(cuerpo)) return cuerpo as Record<string, unknown>;
  } catch { /* cuerpo inválido */ }
  throw new ErrorServicio('DATOS_INVALIDOS', 'Cuerpo de la petición no válido.');
}

/** Ejecuta la operación y responde con el código HTTP del ErrorServicio (403 = sin permiso). */
export async function responder(fn: () => Promise<unknown>, mutacion = false) {
  try {
    const datos = await fn();
    if (mutacion) revalidatePath('/', 'layout');
    return json(datos === undefined ? { ok: true } : { ok: true, datos });
  } catch (e) {
    if (e instanceof ErrorServicio) {
      if (e.codigo === 'BASE_DE_DATOS') console.error('[api/admin]', e.message, e.detalle);
      const mensaje = e.codigo === 'BASE_DE_DATOS' ? 'No se pudo completar la operación.' : e.message;
      return json({ ok: false, error: mensaje }, ESTADO_HTTP[e.codigo]);
    }
    console.error('[api/admin] Error inesperado:', e);
    return json({ ok: false, error: 'Ocurrió un error inesperado.' }, 500);
  }
}
