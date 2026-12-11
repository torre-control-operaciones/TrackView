import { createClient } from '@supabase/supabase-js';
import { NextResponse, type NextRequest } from 'next/server';
import { configOperacion } from '@/lib/supabase/config';
import { crearAdminOperacion, crearClienteOperacion } from '@/lib/supabase/operacion';
import { TABLAS } from '@/lib/services/base';
import { puedeVerRuta, rutaInicial, rutaInternaSegura } from '@/lib/auth/modulos';

/**
 * POST /api/auth/login  { usuario, password, siguiente? }
 *
 * 1. Busca el usuario en "PERFILES" (supabaseOperacion) con service_role,
 *    porque antes de iniciar sesión RLS no permite leer la tabla.
 * 2. Exige activo = true y toma el email de esa misma fila.
 * 3. Inicia sesión con supabase.auth.signInWithPassword({ email, password });
 *    las cookies de sesión se escriben en la respuesta (@supabase/ssr).
 *
 * Los errores no revelan si el usuario existe ni detalles técnicos.
 */

export const dynamic = 'force-dynamic';

const CREDENCIALES_INVALIDAS = 'Usuario o contraseña incorrectos.';
const USUARIO_INACTIVO = 'Tu usuario está inactivo. Contacta al administrador del sistema.';
const NO_DISPONIBLE = 'No fue posible iniciar sesión en este momento. Intenta de nuevo más tarde.';
const DEMASIADOS_INTENTOS = 'Demasiados intentos. Espera unos minutos e inténtalo de nuevo.';

interface FilaPerfilLogin {
  id: string;
  usuario: string | null;
  email: string | null;
  activo: boolean | null;
  puede_administrar: boolean | null;
  secciones: string[] | null;
}

// --- Límite de intentos fallidos (memoria del proceso) ----------------------
const VENTANA_MS = 10 * 60_000;
const MAX_POR_USUARIO = 8;
const MAX_POR_IP = 30;
const intentos = new Map<string, { n: number; desde: number }>();

function excedido(clave: string, max: number): boolean {
  const r = intentos.get(clave);
  if (!r || Date.now() - r.desde > VENTANA_MS) return false;
  return r.n >= max;
}
function registrarFallo(...claves: string[]) {
  const ahora = Date.now();
  for (const c of claves) {
    const r = intentos.get(c);
    if (!r || ahora - r.desde > VENTANA_MS) intentos.set(c, { n: 1, desde: ahora });
    else r.n++;
  }
  if (intentos.size > 5000) {
    for (const [c, r] of intentos) if (ahora - r.desde > VENTANA_MS) intentos.delete(c);
  }
}

function respuesta(cuerpo: object, status: number) {
  return NextResponse.json(cuerpo, { status, headers: { 'Cache-Control': 'no-store' } });
}

/** Escapa comodines de ILIKE para que el usuario se compare literalmente. */
function literalIlike(v: string) {
  return v.replace(/[\\%_]/g, (c) => `\\${c}`);
}

export async function POST(request: NextRequest) {
  // Solo peticiones del propio sitio.
  const origen = request.headers.get('origin');
  if (origen && origen !== request.nextUrl.origin) return respuesta({ error: 'Origen no permitido.' }, 403);

  let cuerpo: unknown;
  try {
    cuerpo = await request.json();
  } catch {
    return respuesta({ error: CREDENCIALES_INVALIDAS }, 400);
  }
  const { usuario: u, password: p, siguiente } = (cuerpo ?? {}) as Record<string, unknown>;
  const usuario = typeof u === 'string' ? u.trim() : '';
  const password = typeof p === 'string' ? p : '';

  if (!usuario || !password) return respuesta({ error: 'Escribe tu usuario y tu contraseña.' }, 400);
  if (!/^[\p{L}\p{N}._@-]{2,64}$/u.test(usuario) || password.length > 200) {
    return respuesta({ error: CREDENCIALES_INVALIDAS }, 401);
  }

  const ip = request.headers.get('x-forwarded-for')?.split(',')[0]?.trim() || 'local';
  const claveUsuario = `u:${usuario.toLowerCase()}`;
  const claveIp = `ip:${ip}`;
  if (excedido(claveUsuario, MAX_POR_USUARIO) || excedido(claveIp, MAX_POR_IP)) {
    return respuesta({ error: DEMASIADOS_INTENTOS }, 429);
  }

  // 1-2. Perfil por usuario (sin distinguir mayúsculas).
  let perfil: FilaPerfilLogin | null = null;
  try {
    const { data, error } = await crearAdminOperacion()
      .from(TABLAS.perfiles)
      .select('id, usuario, email, activo, puede_administrar, secciones')
      .ilike('usuario', literalIlike(usuario))
      .limit(2);
    if (error) throw error;
    if (data && data.length > 1) {
      console.error('[login] "PERFILES" tiene más de un registro con el usuario', usuario);
    } else {
      perfil = (data?.[0] as FilaPerfilLogin | undefined) ?? null;
    }
  } catch (error) {
    console.error('[login] No se pudo consultar "PERFILES":', error);
    return respuesta({ error: NO_DISPONIBLE }, 503);
  }

  const email = perfil?.email?.trim();
  if (!perfil || !email) {
    if (perfil && !email) console.error('[login] El perfil no tiene email asociado:', perfil.id);
    registrarFallo(claveUsuario, claveIp);
    return respuesta({ error: CREDENCIALES_INVALIDAS }, 401);
  }

  // Usuario inactivo: solo se informa si la contraseña es correcta (no revela
  // qué usuarios existen) y la sesión de verificación se revoca de inmediato.
  if (perfil.activo !== true) {
    const { url, anonKey } = configOperacion();
    const verificador = createClient(url, anonKey, {
      auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false }
    });
    const { error } = await verificador.auth.signInWithPassword({ email, password });
    if (error) {
      registrarFallo(claveUsuario, claveIp);
      return respuesta({ error: CREDENCIALES_INVALIDAS }, 401);
    }
    await verificador.auth.signOut({ scope: 'local' });
    return respuesta({ error: USUARIO_INACTIVO }, 403);
  }

  // 3. Inicio de sesión oficial: escribe las cookies de sesión.
  const op = await crearClienteOperacion();
  const { data, error } = await op.auth.signInWithPassword({ email, password });
  if (error || !data.user) {
    if (error && error.status && error.status >= 500) {
      console.error('[login] Supabase Auth no respondió:', error.message);
      return respuesta({ error: NO_DISPONIBLE }, 503);
    }
    registrarFallo(claveUsuario, claveIp);
    return respuesta({ error: CREDENCIALES_INVALIDAS }, 401);
  }

  // El id del perfil debe ser el del usuario de Auth (lo usan RLS y auth.uid()).
  if (data.user.id !== perfil.id) {
    console.error('[login] "PERFILES".id no coincide con el usuario de Auth:', perfil.id);
    await op.auth.signOut({ scope: 'local' });
    return respuesta({ error: 'Tu usuario no está vinculado correctamente. Contacta al administrador del sistema.' }, 403);
  }

  intentos.delete(claveUsuario);
  const acceso = { secciones: Array.isArray(perfil.secciones) ? perfil.secciones : null, administrar: perfil.puede_administrar === true };
  const pedida = rutaInternaSegura(siguiente);
  const destino = pedida && pedida !== '/' && puedeVerRuta(pedida, acceso) ? pedida : rutaInicial(acceso);
  return respuesta({ ok: true, destino }, 200);
}
