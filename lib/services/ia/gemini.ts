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

/**
 * Llave de Gemini. Se acepta también con los nombres que suelen usar Google AI
 * Studio y el SDK de Vercel, para que funcione aunque se haya capturado así.
 * Se quitan comillas y espacios que a veces se cuelan al pegarla.
 */
function llaveGemini(): string | null {
  const nombres = ['GEMINI_API_KEY', 'GOOGLE_API_KEY', 'GOOGLE_GENERATIVE_AI_API_KEY', 'GEMINI_KEY', 'NEXT_PUBLIC_GEMINI_API_KEY'];
  for (const n of nombres) {
    const v = process.env[n]?.trim().replace(/^['"]|['"]$/g, '').trim();
    if (v) return v;
  }
  return null;
}

export function geminiConfigurado(): boolean {
  return llaveGemini() !== null;
}

/** Modelos que se intentan, en orden. */
export function modelosGemini(): string[] {
  const preferido = process.env.GEMINI_MODEL?.trim();
  return [...new Set([preferido, ...MODELOS_RESPALDO].filter(Boolean) as string[])];
}

const MSJ_SIN_LLAVE =
  'El asistente de IA no está configurado: agrega la variable GEMINI_API_KEY en el servidor (p. ej. Vercel → Settings → Environment Variables) y vuelve a desplegar.';
const MSJ_LLAVE_INVALIDA =
  'Google rechazó la llave de Gemini (GEMINI_API_KEY). Verifica que esté completa, vigente y con la API "Generative Language" habilitada.';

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
  const llave = llaveGemini();
  if (!llave) throw new ErrorServicio('DATOS_INVALIDOS', MSJ_SIN_LLAVE);

  let ultimo = '';
  let cuota = false;
  for (const modelo of modelosGemini()) {
    let res: Awaited<ReturnType<typeof llamar>>;
    try {
      // Tiempo por intento acotado para que el respaldo quepa en la duración máxima de la función.
      res = await llamar(modelo, llave, { ...o, timeoutMs: o.timeoutMs ?? 25_000 });
    } catch (e) {
      ultimo = `${modelo}: ${e instanceof Error ? e.message : String(e)}`;
      continue;
    }
    const { status, cuerpo } = res;
    const detalle = `${cuerpo.error?.status ?? ''} ${cuerpo.error?.message ?? ''}`;
    if (status === 401 || status === 403 || /API_KEY_INVALID|API key not valid|PERMISSION_DENIED|UNAUTHENTICATED/i.test(detalle)) {
      console.error('[gemini] llave rechazada:', modelo, status, detalle);
      throw new ErrorServicio('BASE_DE_DATOS', MSJ_LLAVE_INVALIDA);
    }
    if (status === 429) cuota = true;
    if (status !== 200) {
      // Modelo no disponible (404/400), cuota agotada (429) o caída temporal (5xx): se intenta el siguiente.
      ultimo = `${modelo}: ${status} ${detalle}`;
      console.warn('[gemini]', ultimo);
      continue;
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
  throw new ErrorServicio(
    'BASE_DE_DATOS',
    cuota
      ? 'Se agotó la cuota gratuita de Gemini por ahora. Intenta de nuevo en unos minutos.'
      : 'El servicio de IA no está disponible en este momento. Intenta de nuevo en unos minutos.'
  );
}

/** Prueba de conexión (sin datos operativos): confirma llave y modelo. */
export async function diagnosticarGemini(): Promise<{ configurado: boolean; ok: boolean; modelo: string | null; mensaje: string }> {
  if (!geminiConfigurado()) return { configurado: false, ok: false, modelo: null, mensaje: MSJ_SIN_LLAVE };
  try {
    await generarConGemini({ sistema: 'Responde solo: OK', mensajes: [{ rol: 'user', texto: 'ping' }], maxTokens: 16, temperatura: 0 });
    return { configurado: true, ok: true, modelo: modelosGemini()[0], mensaje: 'Conexión con Gemini correcta.' };
  } catch (e) {
    return { configurado: true, ok: false, modelo: modelosGemini()[0], mensaje: e instanceof Error ? e.message : String(e) };
  }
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
