import { NextResponse, type NextRequest } from 'next/server';
import { crearAdminOperacion, crearClienteOperacion } from '@/lib/supabase/operacion';
import { buscarPerfil } from '@/lib/auth/perfil';
import type { FilaPerfil } from '@/lib/types/operacion';
import { puedeVerRuta, rutaInicial, rutaInternaSegura } from '@/lib/auth/modulos';
import { crearLimitador, ipCliente } from '@/lib/auth/limite';

/**
 * POST /api/auth/login  { usuario, password, siguiente? }
 *
 * 1. Busca el usuario en "PERFILES" (supabaseOperacion) con service_role,
 *    porque antes de iniciar sesión RLS no permite leer la tabla. La lectura
 *    tolera nombres de columna en mayúsculas y columnas opcionales ausentes
 *    (ver lib/auth/perfil.ts).
 * 2. Exige activo = true y toma el email de esa misma fila. Un usuario
 *    inexistente o dado de baja recibe el mismo mensaje genérico que una
 *    contraseña incorrecta.
 * 3. Inicia sesión con supabase.auth.signInWithPassword({ email, password });
 *    las cookies de sesión se escriben en la respuesta (@supabase/ssr).
 *
 * Límite: 5 intentos fallidos por usuario y 20 por IP cada 5 minutos; al
 * excederlo responde 429 (Retry-After).
 *
 * Los errores no revelan si el usuario existe ni detalles técnicos. Las fallas
 * de configuración llevan un código corto (p. ej. "código LLAVE") para poder
 * diagnosticarlas; el detalle queda en el log del servidor.
 */

export const dynamic = 'force-dynamic';

const CREDENCIALES_INVALIDAS = 'Usuario o contraseña incorrectos.';
const NO_DISPONIBLE = 'No fue posible iniciar sesión en este momento. Intenta de nuevo más tarde.';
const DEMASIADOS_INTENTOS = 'Demasiados intentos. Espera unos minutos e inténtalo de nuevo.';

/** Mensaje de "no disponible" con el código de la falla. */
function noDisponible(codigo: string) {
  return respuesta({ error: `${NO_DISPONIBLE} (código ${codigo})`, codigo }, 503);
}

// --- Límite de intentos fallidos (memoria del proceso) ----------------------
const VENTANA_MS = 5 * 60_000;
const porUsuario = crearLimitador(5, VENTANA_MS);
const porIp = crearLimitador(20, VENTANA_MS);

function respuesta(cuerpo: object, status: number) {
  return NextResponse.json(cuerpo, { status, headers: { 'Cache-Control': 'no-store' } });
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

  const ip = ipCliente(request.headers);
  const claveUsuario = `u:${usuario.toLowerCase()}`;
  const claveIp = `ip:${ip}`;
  const registrarFallo = () => {
    porUsuario.registrar(claveUsuario);
    porIp.registrar(claveIp);
  };
  if (porUsuario.excedido(claveUsuario) || porIp.excedido(claveIp)) {
    const espera = Math.max(porUsuario.esperaSegundos(claveUsuario), porIp.esperaSegundos(claveIp));
    return NextResponse.json(
      { error: DEMASIADOS_INTENTOS },
      { status: 429, headers: { 'Cache-Control': 'no-store', 'Retry-After': String(espera) } }
    );
  }

  // 1-2. Perfil por usuario (sin distinguir mayúsculas ni espacios).
  if (!process.env.SUPABASE_SERVICE_ROLE_KEY?.trim()) {
    console.error('[login] Falta SUPABASE_SERVICE_ROLE_KEY en las variables de entorno del servidor.');
    return noDisponible('LLAVE');
  }
  let perfil: FilaPerfil | null = null;
  try {
    const r = await buscarPerfil(crearAdminOperacion(), { usuario });
    if (r.duplicado) console.error('[login] "PERFILES" tiene más de un registro con el usuario', usuario);
    perfil = r.perfil;
  } catch (error) {
    console.error('[login] No se pudo leer "PERFILES":', error);
    // Código de PostgREST/Postgres (p. ej. 42501 sin permiso, PGRST205 tabla
    // no encontrada, PGRST301 llave inválida): no revela datos y ubica la falla.
    const detalle = (error as { code?: unknown })?.code;
    return noDisponible(typeof detalle === 'string' && /^[A-Z0-9]{3,10}$/.test(detalle) ? `LECTURA-${detalle}` : 'LECTURA');
  }

  // Usuario inexistente, dado de baja (activo distinto de true) o sin email:
  // mismo mensaje genérico, sin revelar si la cuenta existe.
  const email = perfil?.email?.trim();
  if (!perfil || !email || perfil.activo !== true) {
    if (perfil && !email) console.error('[login] El perfil no tiene email asociado:', perfil.id);
    registrarFallo();
    return respuesta({ error: CREDENCIALES_INVALIDAS }, 401);
  }

  // 3. Inicio de sesión oficial: escribe las cookies de sesión.
  const op = await crearClienteOperacion();
  const { data, error } = await op.auth.signInWithPassword({ email, password });
  if (error || !data.user) {
    if (error && error.status && error.status >= 500) {
      console.error('[login] Supabase Auth no respondió:', error.message);
      return noDisponible('AUTH');
    }
    if (error) console.warn('[login] Auth rechazó el acceso de', usuario, '-', error.message);
    registrarFallo();
    return respuesta({ error: CREDENCIALES_INVALIDAS }, 401);
  }

  // El id del perfil debería ser el del usuario de Auth (lo usan RLS y
  // auth.uid()). Si no coincide pero el correo es el mismo, la identidad ya
  // quedó comprobada por Auth: se permite el acceso y se avisa en el log.
  if (data.user.id !== perfil.id) {
    const mismoCorreo = (data.user.email ?? '').toLowerCase() === email.toLowerCase();
    console.warn('[login] "PERFILES".id no coincide con el usuario de Auth', { usuario, perfil: perfil.id, auth: data.user.id, mismoCorreo });
    if (!mismoCorreo) {
      await op.auth.signOut({ scope: 'local' });
      return respuesta({ error: 'Tu usuario no está vinculado correctamente. Contacta al administrador del sistema. (código VINCULO)', codigo: 'VINCULO' }, 403);
    }
  }

  porUsuario.limpiar(claveUsuario);
  const acceso = {
    secciones: perfil.secciones ?? null, administrar: perfil.puede_administrar === true, rol: perfil.rol ?? null,
    usuario: perfil.usuario ?? null, email: perfil.email ?? null
  };
  const pedida = rutaInternaSegura(siguiente);
  const destino = pedida && pedida !== '/' && puedeVerRuta(pedida, acceso) ? pedida : rutaInicial(acceso);
  return respuesta({ ok: true, destino }, 200);
}
