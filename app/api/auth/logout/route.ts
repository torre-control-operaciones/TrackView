import { NextResponse, type NextRequest } from 'next/server';
import { crearClienteOperacion } from '@/lib/supabase/operacion';
import { RUTA_LOGIN } from '@/lib/auth/modulos';

export const dynamic = 'force-dynamic';

const MOTIVOS = new Set(['inactivo', 'sin-perfil', 'sin-acceso', 'inactividad']);

/**
 * Cierra la sesión de Supabase y vuelve a /login. La usa el layout cuando la
 * sesión de Auth sigue viva pero el perfil ya no es válido (inactivo, sin
 * registro en "PERFILES" o sin secciones permitidas); sin esto, el proxy
 * devolvería al usuario al panel en un bucle. También la usa el monitor de
 * inactividad (motivo=inactividad, components/layout/MonitorInactividad.tsx).
 */
async function salir(request: NextRequest) {
  try {
    await (await crearClienteOperacion()).auth.signOut({ scope: 'local' });
  } catch (error) {
    console.error('[logout]', error);
  }
  const destino = new URL(RUTA_LOGIN, request.nextUrl.origin);
  const motivo = request.nextUrl.searchParams.get('motivo');
  if (motivo && MOTIVOS.has(motivo)) destino.searchParams.set('motivo', motivo);
  return NextResponse.redirect(destino, { status: 303, headers: { 'Cache-Control': 'no-store' } });
}

export const GET = salir;
export const POST = salir;
