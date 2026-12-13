import { createServerClient } from '@supabase/ssr';
import { NextResponse, type NextRequest } from 'next/server';
import { RUTA_INICIO, RUTA_LOGIN, rutaInternaSegura } from '@/lib/auth/modulos';

/** Rutas accesibles sin sesión. */
const PUBLICAS = new Set([RUTA_LOGIN, '/api/auth/login', '/api/auth/logout']);
/** Rutas sin sesión de usuario que se protegen por su cuenta (Vercel Cron con CRON_SECRET). */
const TAREAS_PROGRAMADAS = new Set(['/api/cron/patrones']);

/**
 * 1. Renueva la sesión de Supabase (proyecto Operación) en cada navegación
 *    para que los Server Components lean cookies vigentes.
 * 2. Protege las rutas: sin sesión -> /login (las API responden 401);
 *    con sesión, /login y / -> /centro-control.
 * 3. Envía la ruta actual en la cabecera x-ruta para que el layout valide el
 *    acceso por "PERFILES".secciones.
 *
 * Que el perfil esté activo se valida en el layout (requiere leer "PERFILES").
 */
export async function proxy(request: NextRequest) {
  const { pathname, search } = request.nextUrl;

  const continuar = () => {
    // Se copia en cada llamada para incluir las cookies renovadas por Supabase.
    const cabeceras = new Headers(request.headers);
    cabeceras.set('x-ruta', pathname);
    return NextResponse.next({ request: { headers: cabeceras } });
  };

  let respuesta = continuar();
  let autenticado = false;

  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const anon = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  if (url && anon) {
    const supabase = createServerClient(url, anon, {
      cookies: {
        getAll: () => request.cookies.getAll(),
        setAll: (lista) => {
          for (const { name, value } of lista) request.cookies.set(name, value);
          respuesta = continuar();
          for (const { name, value, options } of lista) respuesta.cookies.set(name, value, options);
        }
      }
    });

    // No colocar lógica entre createServerClient y getUser (recomendación de @supabase/ssr).
    const { data } = await supabase.auth.getUser();
    autenticado = Boolean(data.user);
  }

  /** Redirección que conserva las cookies de sesión renovadas. */
  const redirigir = (destino: URL) => {
    const r = NextResponse.redirect(destino);
    for (const c of respuesta.cookies.getAll()) r.cookies.set(c);
    r.headers.set('Cache-Control', 'no-store');
    return r;
  };

  if (pathname === '/') {
    return redirigir(new URL(autenticado ? RUTA_INICIO : RUTA_LOGIN, request.url));
  }

  if (TAREAS_PROGRAMADAS.has(pathname)) return respuesta;

  if (PUBLICAS.has(pathname)) {
    if (autenticado && pathname === RUTA_LOGIN) {
      const siguiente = rutaInternaSegura(request.nextUrl.searchParams.get('siguiente'));
      return redirigir(new URL(siguiente ?? RUTA_INICIO, request.url));
    }
    return respuesta;
  }

  if (!autenticado) {
    if (pathname.startsWith('/api/')) {
      return NextResponse.json({ error: 'Sesión no válida.' }, { status: 401, headers: { 'Cache-Control': 'no-store' } });
    }
    const login = new URL(RUTA_LOGIN, request.url);
    const siguiente = rutaInternaSegura(`${pathname}${search}`);
    if (siguiente) login.searchParams.set('siguiente', siguiente);
    return redirigir(login);
  }

  return respuesta;
}

export const config = {
  matcher: ['/((?!_next/static|_next/image|favicon.ico|.*\\.(?:png|jpg|jpeg|svg|webp|ico)$).*)']
};
