/**
 * Opciones de las cookies de sesión de Supabase (@supabase/ssr).
 *
 *  - HttpOnly: el JavaScript del navegador no puede leer los tokens (XSS).
 *  - Secure:   solo viajan por HTTPS (en desarrollo local se permite http).
 *  - SameSite=Lax: no se envían en peticiones de otros sitios (CSRF).
 *
 * Como el navegador ya no puede leer la sesión, Realtime recibe un token de
 * acceso de corta duración desde el servidor (ver tokenTiempoReal en
 * app/(app)/acciones.ts y components/tiempo-real/TiempoReal.tsx).
 */

export const COOKIE_SEGURA = {
  httpOnly: true,
  secure: process.env.NODE_ENV === 'production',
  sameSite: 'lax',
  path: '/'
} as const;

/** Aplica las opciones seguras sobre las que propone @supabase/ssr. */
export function cookieSegura<T extends object | undefined>(opciones: T): T & typeof COOKIE_SEGURA {
  return { ...(opciones ?? {}), ...COOKIE_SEGURA } as T & typeof COOKIE_SEGURA;
}
