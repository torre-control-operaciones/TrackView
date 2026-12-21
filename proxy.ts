import { createServerClient } from '@supabase/ssr';
import { NextResponse, type NextRequest } from 'next/server';
import { RUTA_INICIO, RUTA_LOGIN, rutaInternaSegura } from '@/lib/auth/modulos';
import { COOKIE_SEGURA, cookieSegura } from '@/lib/auth/cookies';
import { crearLimitador, ipCliente } from '@/lib/auth/limite';

/** Rutas accesibles sin sesión. */
const PUBLICAS = new Set([RUTA_LOGIN, '/api/auth/login', '/api/auth/logout']);
/** Rutas sin sesión de usuario que se protegen por su cuenta (Vercel Cron con CRON_SECRET). */
const TAREAS_PROGRAMADAS = new Set(['/api/cron/patrones']);

/**
 * Límite básico de /api/* por IP: 240 peticiones por minuto (las vistas en
 * vivo consultan cada 20 s; esto solo frena ráfagas automatizadas). El login
 * tiene además su propio límite de intentos fallidos (api/auth/login).
 */
const limiteApi = crearLimitador(240, 60_000);

/**
 * 1. Renueva la sesión de Supabase (proyecto Operación) en cada navegación
 *    para que los Server Components lean cookies vigentes.
 * 2. Protege las rutas: sin sesión -> /login (las API responden 401);
 *    con sesión, /login y / -> /centro-control.
 * 3. Envía la ruta actual en la cabecera x-ruta para que el layout valide el
 *    acceso por "PERFILES".secciones (un módulo no autorizado, incluido
 *    /administrar, redirige al primer módulo permitido).
 * 4. Cookies de sesión HttpOnly + Secure + SameSite=Lax (lib/auth/cookies.ts).
 * 5. Límite de peticiones por IP en /api/* (429).
 *
 * Next.js 16 renombró middleware.ts a proxy.ts: este archivo cumple esa función.
 * Que el perfil esté activo se valida en el layout (requiere leer "PERFILES").
 */
export async function proxy(request: NextRequest) {
  const { pathname, search } = request.nextUrl;

  if (pathname.startsWith('/api/') && !TAREAS_PROGRAMADAS.has(pathname)) {
    const clave = `api:${ipCliente(request.headers)}`;
    if (limiteApi.excedido(clave)) {
      return NextResponse.json(
        { error: 'Demasiadas peticiones. Espera un momento e inténtalo de nuevo.' },
        { status: 429, headers: { 'Cache-Control': 'no-store', 'Retry-After': String(limiteApi.esperaSegundos(clave)) } }
      );
    }
    limiteApi.registrar(clave);
  }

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
      cookieOptions: COOKIE_SEGURA,
      cookies: {
        getAll: () => request.cookies.getAll(),
        setAll: (lista) => {
          for (const { name, value } of lista) request.cookies.set(name, value);
          respuesta = continuar();
          for (const { name, value, options } of lista) respuesta.cookies.set(name, value, cookieSegura(options));
        }
      }
    });

    // No colocar lógica entre createServerClient y getClaims (recomendación de @supabase/ssr).
    // getClaims renueva la sesión y verifica la firma del JWT sin llamar a Auth
    // en cada navegación (con llaves asimétricas); el layout y las APIs siguen
    // validando con getUser + perfil activo.
    const { data } = await supabase.auth.getClaims();
    autenticado = Boolean(data?.claims?.sub);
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
