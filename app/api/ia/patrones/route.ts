import { medir, obtenerSesion } from '@/lib/services';
import { modulosPermitidos } from '@/lib/auth/modulos';
import { detectarPatrones } from '@/lib/services/ia/patrones.service';
import { dentroDeLimite, mismoOrigen, respuestaError } from '@/lib/services/ia/http';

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

/** GET /api/ia/patrones -> hallazgos de los últimos 30 días (se calculan una vez al día y se comparten). */
export async function GET() {
  try {
    const a = await autorizado();
    if (a.error) return a.error;
    const resultado = await medir('GET /api/ia/patrones', () => detectarPatrones());
    return Response.json({ ...resultado, puedeRecalcular: a.sesion.permisos.administrar }, { headers: { 'Cache-Control': 'no-store' } });
  } catch (e) {
    return respuestaError(e, 'ia/patrones', 'No se pudo completar el análisis de patrones.');
  }
}

/** POST /api/ia/patrones -> recalcula el análisis de hoy (solo administradores). */
export async function POST(request: Request) {
  if (!mismoOrigen(request)) return Response.json({ error: 'Origen no permitido.' }, { status: 403 });
  try {
    const a = await autorizado();
    if (a.error) return a.error;
    if (!a.sesion.permisos.administrar) {
      return Response.json({ error: 'El análisis se genera una vez al día. Solo un administrador puede recalcularlo.' }, { status: 403 });
    }
    if (!dentroDeLimite(`patrones:${a.sesion.usuarioId}`, 2)) {
      return Response.json({ error: 'Espera un minuto antes de volver a actualizar el análisis.' }, { status: 429 });
    }
    const resultado = await medir('POST /api/ia/patrones', () => detectarPatrones({ forzar: true }));
    return Response.json({ ...resultado, puedeRecalcular: true }, { headers: { 'Cache-Control': 'no-store' } });
  } catch (e) {
    return respuestaError(e, 'ia/patrones', 'No se pudo completar el análisis de patrones.');
  }
}
