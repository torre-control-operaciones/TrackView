import { revalidatePath } from 'next/cache';
import { ErrorServicio } from '@/lib/services';

/**
 * Utilidades de /api/admin/*. Los permisos (acceso a Administrar y la
 * protección de las cuentas Desarrollador) se validan en
 * lib/services/admin.service.ts; aquí solo se traducen a códigos HTTP.
 */

const ESTADO_HTTP = {
  NO_AUTENTICADO: 401,
  SIN_PERMISO: 403,
  NO_ENCONTRADO: 404,
  DATOS_INVALIDOS: 400,
  BASE_DE_DATOS: 500
} as const;

const SIN_CACHE = { 'Cache-Control': 'no-store' };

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
