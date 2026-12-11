import 'server-only';

import { ErrorServicio } from '../base';

/**
 * Cliente mínimo de la API de Google Gemini (nivel gratuito) por REST.
 * La llave vive solo en el servidor (GEMINI_API_KEY) y nunca se envía al
 * navegador. GEMINI_MODEL permite cambiar de modelo sin tocar código.
 */

const API = 'https://generativelanguage.googleapis.com/v1beta/models';
/** Modelo recomendado por Google para cuentas nuevas; el segundo es el alias estable de respaldo. */
const MODELOS_RESPALDO = ['gemini-3.5-flash-lite', 'gemini-flash-lite-latest'];

export interface MensajeGemini {
  rol: 'user' | 'model';
  texto: string;
}

export interface OpcionesGemini {
  sistema: string;
  mensajes: MensajeGemini[];
  temperatura?: number;
  maxTokens?: number;
  /** Si se indica, se pide JSON que cumpla este esquema (formato OpenAPI de Gemini). */
  esquemaJson?: Record<string, unknown>;
  timeoutMs?: number;
}

export function geminiConfigurado(): boolean {
  return Boolean(process.env.GEMINI_API_KEY?.trim());
}

interface RespuestaGemini {
  candidates?: { content?: { parts?: { text?: string; thought?: boolean }[] }; finishReason?: string }[];
  promptFeedback?: { blockReason?: string };
  error?: { code?: number; message?: string; status?: string };
}

async function llamar(modelo: string, llave: string, o: OpcionesGemini): Promise<{ status: number; cuerpo: RespuestaGemini }> {
  const r = await fetch(`${API}/${encodeURIComponent(modelo)}:generateContent`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'x-goog-api-key': llave },
    cache: 'no-store',
    signal: AbortSignal.timeout(o.timeoutMs ?? 60_000),
    body: JSON.stringify({
      systemInstruction: { parts: [{ text: o.sistema }] },
      contents: o.mensajes.map((m) => ({ role: m.rol, parts: [{ text: m.texto }] })),
      generationConfig: {
        temperature: o.temperatura ?? 0.3,
        maxOutputTokens: o.maxTokens ?? 2048,
        ...(o.esquemaJson ? { responseMimeType: 'application/json', responseSchema: o.esquemaJson } : {})
      }
    })
  });
  const cuerpo = (await r.json().catch(() => ({}))) as RespuestaGemini;
  return { status: r.status, cuerpo };
}

/** Genera texto con Gemini. Lanza ErrorServicio con un mensaje apto para el usuario si falla. */
export async function generarConGemini(o: OpcionesGemini): Promise<string> {
  const llave = process.env.GEMINI_API_KEY?.trim();
  if (!llave) throw new ErrorServicio('DATOS_INVALIDOS', 'El asistente de IA no está configurado (falta GEMINI_API_KEY).');

  const preferido = process.env.GEMINI_MODEL?.trim();
  const modelos = [...new Set([preferido, ...MODELOS_RESPALDO].filter(Boolean) as string[])];

  let ultimo = '';
  for (const modelo of modelos) {
    let res: Awaited<ReturnType<typeof llamar>>;
    try {
      res = await llamar(modelo, llave, o);
    } catch (e) {
      ultimo = e instanceof Error ? e.message : String(e);
      continue;
    }
    const { status, cuerpo } = res;
    if (status === 404 || status === 429 || status >= 500) {
      // Modelo no disponible, cuota agotada o caída temporal: se intenta el siguiente.
      ultimo = `${modelo}: ${status} ${cuerpo.error?.message ?? ''}`;
      continue;
    }
    if (status !== 200) {
      console.error('[gemini]', modelo, status, cuerpo.error?.message);
      throw new ErrorServicio('BASE_DE_DATOS', 'El servicio de IA rechazó la solicitud.');
    }
    if (cuerpo.promptFeedback?.blockReason) {
      throw new ErrorServicio('DATOS_INVALIDOS', 'La IA no pudo responder esa pregunta. Intenta reformularla.');
    }
    const texto = (cuerpo.candidates?.[0]?.content?.parts ?? [])
      .filter((p) => !p.thought && typeof p.text === 'string')
      .map((p) => p.text)
      .join('')
      .trim();
    if (texto) return texto;
    ultimo = `${modelo}: respuesta vacía (${cuerpo.candidates?.[0]?.finishReason ?? 'sin motivo'})`;
  }
  console.error('[gemini] sin respuesta útil:', ultimo);
  throw new ErrorServicio('BASE_DE_DATOS', 'El servicio de IA no está disponible en este momento. Intenta de nuevo en unos minutos.');
}

/** Extrae y parsea el JSON de una respuesta (tolera bloques ```json). */
export function parsearJson<T>(texto: string): T | null {
  const limpio = texto.replace(/^```(?:json)?\s*/i, '').replace(/```\s*$/i, '').trim();
  try {
    return JSON.parse(limpio) as T;
  } catch {
    const ini = limpio.indexOf('{');
    const fin = limpio.lastIndexOf('}');
    if (ini < 0 || fin <= ini) return null;
    try {
      return JSON.parse(limpio.slice(ini, fin + 1)) as T;
    } catch {
      return null;
    }
  }
}
