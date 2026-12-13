import { obtenerSesion } from '@/lib/services';
import { MAX_LARGO_MENSAJE, MAX_MENSAJES, responderAsistente, type MensajeChat } from '@/lib/services/ia/asistente.service';
import { dentroDeLimite, mismoOrigen, respuestaError } from '@/lib/services/ia/http';
import { diagnosticarModelos } from '@/lib/services/ia/modelo-ia';

export const dynamic = 'force-dynamic';
export const maxDuration = 60;

/**
 * POST /api/asistente-global  { mensajes: [{ rol: 'usuario' | 'asistente', texto }] }
 * -> { respuesta, motor: 'ia' | 'interno', modelo? }
 * Con GEMINI_API_KEY (o GROQ_API_KEY), el modelo de lenguaje redacta la respuesta
 * a partir de un resumen analítico de ambos proyectos de Supabase. Sin llave, o si
 * el modelo falla, responde el motor de reglas local (./interprete.ts) con datos reales.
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

    const r = await responderAsistente(mensajes);
    return Response.json(r, { headers: { 'Cache-Control': 'no-store' } });
  } catch (e) {
    return respuestaError(e, 'asistente-global', 'No se pudo obtener una respuesta. Intenta de nuevo.');
  }
}

/**
 * GET /api/asistente-global -> diagnóstico de conexión de cada proveedor de IA
 * (Gemini, Groq) con el motivo exacto si falla. No envía datos
 * operativos ni muestra llaves. Abrirlo en el navegador con la sesión iniciada.
 */
export async function GET() {
  try {
    const sesion = await obtenerSesion();
    if (!sesion) return Response.json({ error: 'Inicia sesión para continuar.' }, { status: 401 });
    if (!dentroDeLimite(`diagnostico-ia:${sesion.usuarioId}`, 3)) {
      return Response.json({ error: 'Espera un minuto antes de volver a probar la conexión.' }, { status: 429 });
    }
    const proveedores = await diagnosticarModelos();
    const activo = proveedores.find((p) => p.ok);
    return Response.json({
      resumen: activo ? `El asistente usará ${activo.proveedor} (${activo.modelo}).` : 'Ningún proveedor de IA respondió: el asistente usa el motor local.',
      proveedores
    }, { headers: { 'Cache-Control': 'no-store' } });
  } catch (e) {
    return respuestaError(e, 'asistente-global/diagnostico', 'No se pudo completar el diagnóstico.');
  }
}
