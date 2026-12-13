import 'server-only';

import { ErrorServicio } from '../base';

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

/** Límite simple por usuario y ventana (memoria del proceso) para cuidar la cuota gratuita de los motores de IA. */
const ventanas = new Map<string, number[]>();
export function dentroDeLimite(clave: string, maximo: number, ventanaMs = 60_000): boolean {
  const ahora = Date.now();
  const lista = (ventanas.get(clave) ?? []).filter((t) => ahora - t < ventanaMs);
  if (lista.length >= maximo) {
    ventanas.set(clave, lista);
    return false;
  }
  lista.push(ahora);
  ventanas.set(clave, lista);
  if (ventanas.size > 1000) ventanas.delete(ventanas.keys().next().value as string);
  return true;
}

/** Respuesta JSON de error con el código HTTP que corresponde al ErrorServicio. */
export function respuestaError(e: unknown, etiqueta: string, generico: string): Response {
  const codigo = e instanceof ErrorServicio ? e.codigo : 'BASE_DE_DATOS';
  const status =
    codigo === 'NO_AUTENTICADO' ? 401 : codigo === 'SIN_PERMISO' ? 403 : codigo === 'NO_ENCONTRADO' ? 404 :
    codigo === 'DATOS_INVALIDOS' ? 400 : e instanceof ErrorServicio ? 503 : 500;
  if (status >= 500) console.error(`[${etiqueta}]`, e);
  const mensaje = e instanceof ErrorServicio && (status < 500 || /\bIA\b/.test(e.message)) ? e.message : generico;
  return Response.json({ error: mensaje }, { status, headers: { 'Cache-Control': 'no-store' } });
}
