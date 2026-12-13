import { medir, obtenerSesion } from '@/lib/services';
import { modulosPermitidos } from '@/lib/auth/modulos';
import { detectarPatrones } from '@/lib/services/ia/patrones.service';
import { respuestaError } from '@/lib/services/ia/http';

export const dynamic = 'force-dynamic';
export const maxDuration = 60;

async function autorizado() {
  const sesion = await obtenerSesion();
  if (!sesion) return { error: Response.json({ error: 'Inicia sesión para continuar.' }, { status: 401 }) };
  const puede = modulosPermitidos(sesion.acceso)
    .some((m) => m.clave === 'analisis');
  if (!puede) return { error: Response.json({ error: 'Tu perfil no tiene acceso al módulo Análisis.' }, { status: 403 }) };
  return { sesion };
}

/**
 * GET /api/ia/patrones -> hallazgos de los últimos 30 días. Lee el análisis del día
 * (tabla ia_analisis_diario), que se genera automáticamente a las 8:00 a.m.
 * (app/api/cron/patrones). No hay recálculo manual.
 */
export async function GET() {
  try {
    const a = await autorizado();
    if (a.error) return a.error;
    const resultado = await medir('GET /api/ia/patrones', () => detectarPatrones());
    return Response.json(resultado, { headers: { 'Cache-Control': 'no-store' } });
  } catch (e) {
    return respuestaError(e, 'ia/patrones', 'No se pudo completar el análisis de patrones.');
  }
}
