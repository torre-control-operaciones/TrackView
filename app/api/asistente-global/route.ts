import { obtenerSesion } from '@/lib/services';
import { MAX_LARGO_MENSAJE, MAX_MENSAJES, responderAsistente, type MensajeChat } from '@/lib/services/ia/asistente.service';
import { dentroDeLimite, mismoOrigen, respuestaError } from '@/lib/services/ia/http';
import { diagnosticarGemini } from '@/lib/services/ia/gemini';

export const dynamic = 'force-dynamic';
export const maxDuration = 60;

/**
 * POST /api/asistente-global  { mensajes: [{ rol: 'usuario' | 'asistente', texto }] }
 * -> { respuesta }
 * Consulta en tiempo real ambos proyectos de Supabase y responde con Gemini.
 */
export async function POST(request: Request) {
  if (!mismoOrigen(request)) return Response.json({ error: 'Origen no permitido.' }, { status: 403 });
  try {
    const sesion = await obtenerSesion();
    if (!sesion) return Response.json({ error: 'Inicia sesión para continuar.' }, { status: 401 });
    if (!dentroDeLimite(`chat:${sesion.usuarioId}`, 12)) {
      return Response.json({ error: 'Demasiadas preguntas seguidas. Espera un minuto e intenta de nuevo.' }, { status: 429 });
    }

    const cuerpo = (await request.json().catch(() => null)) as { mensajes?: unknown } | null;
    const crudos = Array.isArray(cuerpo?.mensajes) ? cuerpo.mensajes.slice(-MAX_MENSAJES) : [];
    const mensajes: MensajeChat[] = crudos
      .filter((m): m is MensajeChat =>
        !!m && typeof m === 'object' &&
        ((m as MensajeChat).rol === 'usuario' || (m as MensajeChat).rol === 'asistente') &&
        typeof (m as MensajeChat).texto === 'string')
      .map((m) => ({ rol: m.rol, texto: m.texto.slice(0, MAX_LARGO_MENSAJE) }));

    const respuesta = await responderAsistente(mensajes);
    return Response.json({ respuesta }, { headers: { 'Cache-Control': 'no-store' } });
  } catch (e) {
    return respuestaError(e, 'asistente-global', 'No se pudo obtener una respuesta. Intenta de nuevo.');
  }
}

/** GET /api/asistente-global -> estado de la conexión con Gemini (sin datos operativos). */
export async function GET() {
  const sesion = await obtenerSesion();
  if (!sesion) return Response.json({ error: 'Inicia sesión para continuar.' }, { status: 401 });
  if (!dentroDeLimite(`diag:${sesion.usuarioId}`, 6)) {
    return Response.json({ configurado: true, ok: true, modelo: null, mensaje: 'Sin verificar (límite de pruebas).' });
  }
  return Response.json(await diagnosticarGemini(), { headers: { 'Cache-Control': 'no-store' } });
}
