import { medir, obtenerSesion } from '@/lib/services';
import { modulosPermitidos } from '@/lib/auth/modulos';
import { detectarPatrones } from '@/lib/services/ia/patrones.service';
import { dentroDeLimite, mismoOrigen, respuestaError } from '@/lib/services/ia/http';

export const dynamic = 'force-dynamic';
export const maxDuration = 60;

async function autorizado() {
  const sesion = await obtenerSesion();
  if (!sesion) return { error: Response.json({ error: 'Inicia sesión para continuar.' }, { status: 401 }) };
  const puede = modulosPermitidos({ secciones: sesion.secciones, administrar: sesion.permisos.administrar })
    .some((m) => m.clave === 'analisis');
  if (!puede) return { error: Response.json({ error: 'Tu perfil no tiene acceso al módulo Análisis.' }, { status: 403 }) };
  return { sesion };
}

/** GET /api/ia/patrones -> hallazgos de los últimos 30 días (en caché 15 min). */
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

/** POST /api/ia/patrones -> recalcula el análisis (botón "Actualizar análisis"). */
export async function POST(request: Request) {
  if (!mismoOrigen(request)) return Response.json({ error: 'Origen no permitido.' }, { status: 403 });
  try {
    const a = await autorizado();
    if (a.error) return a.error;
    if (!dentroDeLimite(`patrones:${a.sesion.usuarioId}`, 4)) {
      return Response.json({ error: 'Espera un minuto antes de volver a actualizar el análisis.' }, { status: 429 });
    }
    const resultado = await medir('POST /api/ia/patrones', () => detectarPatrones({ forzar: true }));
    return Response.json(resultado, { headers: { 'Cache-Control': 'no-store' } });
  } catch (e) {
    return respuestaError(e, 'ia/patrones', 'No se pudo completar el análisis de patrones.');
  }
}
