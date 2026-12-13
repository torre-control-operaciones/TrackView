import 'server-only';

import { ErrorServicio } from '../base';

/**
 * Motor de IA con respaldo automático entre dos proveedores gratuitos
 * compatibles con la API de chat de OpenAI:
 *
 *   1. Principal: Groq (GROQ_API_KEY) con llama-3.3-70b-versatile.
 *   2. Respaldo:  OpenRouter (OPENROUTER_API_KEY) con meta-llama/llama-3.3-70b-instruct:free.
 *
 * Si Groq no tiene llave, responde 429 (cuota), falla por red / tiempo de
 * espera o devuelve cualquier otro error, la MISMA consulta (mismo prompt de
 * sistema, mismo contexto y misma conversación) se reenvía a OpenRouter.
 * Las llaves viven solo en el servidor y nunca se envían al navegador.
 */

export interface MensajeIA {
  rol: 'user' | 'assistant';
  texto: string;
}

export interface OpcionesIA {
  sistema: string;
  mensajes: MensajeIA[];
  temperatura?: number;
  maxTokens?: number;
  /** Pide un objeto JSON (el formato se describe en el prompt de sistema). */
  json?: boolean;
}

interface Proveedor {
  nombre: 'Groq' | 'OpenRouter';
  url: string;
  modelo: string;
  variable: string;
  /** Variable opcional para cambiar de modelo sin tocar código. */
  variableModelo: string;
  timeoutMs: number;
  /** Si el proveedor acepta response_format json_object con este modelo. */
  soportaJson: boolean;
  encabezados?: Record<string, string>;
}

/* Tiempos por intento acotados para que el respaldo quepa en maxDuration (60 s). */
const PROVEEDORES: Proveedor[] = [
  {
    nombre: 'Groq',
    url: 'https://api.groq.com/openai/v1/chat/completions',
    modelo: 'llama-3.3-70b-versatile',
    variable: 'GROQ_API_KEY',
    variableModelo: 'GROQ_MODEL',
    timeoutMs: 20_000,
    soportaJson: true
  },
  {
    nombre: 'OpenRouter',
    url: 'https://openrouter.ai/api/v1/chat/completions',
    modelo: 'meta-llama/llama-3.3-70b-instruct:free',
    variable: 'OPENROUTER_API_KEY',
    variableModelo: 'OPENROUTER_MODEL',
    timeoutMs: 30_000,
    soportaJson: false,
    encabezados: { 'X-Title': 'TrackView' }
  }
];

/** Lee una llave quitando comillas y espacios que a veces se cuelan al pegarla. */
function llave(variable: string): string | null {
  const v = process.env[variable]?.trim().replace(/^['"]|['"]$/g, '').trim();
  return v || null;
}

function modeloDe(p: Proveedor): string {
  return process.env[p.variableModelo]?.trim() || p.modelo;
}

export function iaConfigurada(): boolean {
  return PROVEEDORES.some((p) => llave(p.variable) !== null);
}

const MSJ_SIN_LLAVE =
  'El asistente de IA no está configurado: agrega GROQ_API_KEY (principal) y/o OPENROUTER_API_KEY (respaldo) en el servidor (p. ej. Vercel → Settings → Environment Variables) y vuelve a desplegar.';

interface RespuestaChat {
  choices?: { message?: { content?: string | null }; finish_reason?: string }[];
  error?: { message?: string; code?: string | number; type?: string };
}

/** Error de un intento: `cuota` marca 429; `motivo` es la explicación legible para el diagnóstico. */
class FalloProveedor extends Error {
  readonly cuota: boolean;
  readonly motivo: string;
  constructor(mensaje: string, opciones: { cuota?: boolean; motivo?: string } = {}) {
    super(mensaje);
    this.cuota = opciones.cuota ?? false;
    this.motivo = opciones.motivo ?? mensaje;
  }
}

/** Texto corto del proveedor (sin datos sensibles) para mostrar en el diagnóstico. */
function recorte(t: string | undefined): string {
  return (t ?? '').replace(/\s+/g, ' ').trim().slice(0, 180);
}

function motivoHttp(p: Proveedor, status: number, detalle: string): string {
  if (status === 401 || status === 403) return `rechazó la clave (HTTP ${status}); revisa ${p.variable}.${detalle ? ` ${detalle}` : ''}`;
  if (status === 429) return `cuota o límite de uso agotado (HTTP 429).${detalle ? ` ${detalle}` : ''}`;
  if (status === 404 || status === 400) return `modelo "${modeloDe(p)}" no disponible o petición rechazada (HTTP ${status}); puedes cambiarlo con ${p.variableModelo}.${detalle ? ` ${detalle}` : ''}`;
  if (status === 402) return `sin créditos o requiere método de pago (HTTP 402).${detalle ? ` ${detalle}` : ''}`;
  return `error del servicio (HTTP ${status}).${detalle ? ` ${detalle}` : ''}`;
}

async function llamar(p: Proveedor, clave: string, o: OpcionesIA): Promise<string> {
  let r: Response;
  try {
    r = await fetch(p.url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${clave}`, ...p.encabezados },
      cache: 'no-store',
      signal: AbortSignal.timeout(p.timeoutMs),
      body: JSON.stringify({
        model: modeloDe(p),
        messages: [
          { role: 'system', content: o.sistema },
          ...o.mensajes.map((m) => ({ role: m.rol, content: m.texto }))
        ],
        temperature: o.temperatura ?? 0.3,
        max_tokens: o.maxTokens ?? 2048,
        ...(o.json && p.soportaJson ? { response_format: { type: 'json_object' } } : {})
      })
    });
  } catch (e) {
    // Red caída o tiempo de espera agotado (AbortSignal.timeout).
    const tiempo = e instanceof Error && (e.name === 'TimeoutError' || e.name === 'AbortError');
    throw new FalloProveedor(`red/tiempo de espera: ${e instanceof Error ? e.message : String(e)}`, {
      motivo: tiempo ? `no respondió en ${p.timeoutMs / 1000} s.` : 'no se pudo conectar (error de red).'
    });
  }

  const cuerpo = (await r.json().catch(() => ({}))) as RespuestaChat;
  if (r.status !== 200) {
    throw new FalloProveedor(`HTTP ${r.status} ${cuerpo.error?.message ?? ''}`.trim(), {
      cuota: r.status === 429,
      motivo: motivoHttp(p, r.status, recorte(cuerpo.error?.message))
    });
  }
  // OpenRouter puede devolver 200 con un error del proveedor subyacente.
  if (cuerpo.error) {
    const cuota = cuerpo.error.code === 429 || /rate.?limit|quota/i.test(cuerpo.error.message ?? '');
    const codigo = Number(cuerpo.error.code);
    throw new FalloProveedor(`error: ${cuerpo.error.message ?? cuerpo.error.code ?? 'desconocido'}`, {
      cuota,
      motivo: Number.isFinite(codigo) && codigo >= 400 ? motivoHttp(p, codigo, recorte(cuerpo.error.message)) : `error: ${recorte(cuerpo.error.message) || 'desconocido'}`
    });
  }
  const texto = cuerpo.choices?.[0]?.message?.content?.trim();
  if (!texto) {
    const fin = cuerpo.choices?.[0]?.finish_reason ?? 'sin motivo';
    throw new FalloProveedor(`respuesta vacía (${fin})`, { motivo: `devolvió una respuesta vacía (${fin}).` });
  }
  return texto;
}

export interface ResultadoIA {
  texto: string;
  proveedor: Proveedor['nombre'];
  modelo: string;
}

/**
 * Genera texto con Groq y, si falla, con OpenRouter. Lanza ErrorServicio con
 * un mensaje apto para el usuario solo si ambos motores fallan.
 */
export async function generarConIADetalle(o: OpcionesIA): Promise<ResultadoIA> {
  const fallos: string[] = [];
  let configurados = 0;
  let cuota = false;

  for (const p of PROVEEDORES) {
    const clave = llave(p.variable);
    if (!clave) {
      fallos.push(`${p.nombre}: sin ${p.variable}`);
      continue;
    }
    configurados++;
    try {
      const texto = await llamar(p, clave, o);
      if (fallos.length) console.warn(`[ia] respuesta obtenida con ${p.nombre} tras fallo previo:`, fallos.join(' | '));
      return { texto, proveedor: p.nombre, modelo: modeloDe(p) };
    } catch (e) {
      const f = e instanceof FalloProveedor ? e : new FalloProveedor(String(e));
      if (f.cuota) cuota = true;
      fallos.push(`${p.nombre}: ${f.message}`);
      console.warn(`[ia] ${p.nombre} falló, se intenta el siguiente motor:`, f.message);
    }
  }

  if (!configurados) throw new ErrorServicio('DATOS_INVALIDOS', MSJ_SIN_LLAVE);
  console.error('[ia] ningún motor respondió:', fallos.join(' | '));
  throw new ErrorServicio(
    'BASE_DE_DATOS',
    cuota
      ? 'Se agotó por ahora la cuota gratuita de los motores de IA. Intenta de nuevo en unos minutos.'
      : 'El servicio de IA no está disponible en este momento. Intenta de nuevo en unos minutos.'
  );
}

export async function generarConIA(o: OpcionesIA): Promise<string> {
  return (await generarConIADetalle(o)).texto;
}

export interface EstadoMotor {
  proveedor: Proveedor['nombre'];
  modelo: string;
  configurado: boolean;
  ok: boolean;
  motivo: string;
}

/**
 * Prueba de conexión (sin datos operativos): prueba CADA motor por separado
 * y explica por qué falla cada uno, para poder corregir la configuración.
 */
export async function diagnosticarIA(): Promise<{
  configurado: boolean;
  ok: boolean;
  modelo: string | null;
  proveedor: string | null;
  mensaje: string;
  motores: EstadoMotor[];
}> {
  const prueba: OpcionesIA = { sistema: 'Responde solo: OK', mensajes: [{ rol: 'user', texto: 'ping' }], maxTokens: 8, temperatura: 0 };
  const motores = await Promise.all(
    PROVEEDORES.map(async (p): Promise<EstadoMotor> => {
      const base = { proveedor: p.nombre, modelo: modeloDe(p) };
      const clave = llave(p.variable);
      if (!clave) return { ...base, configurado: false, ok: false, motivo: `falta la variable ${p.variable}.` };
      try {
        await llamar(p, clave, prueba);
        return { ...base, configurado: true, ok: true, motivo: 'conectado.' };
      } catch (e) {
        const motivo = e instanceof FalloProveedor ? e.motivo : String(e);
        console.warn(`[ia] diagnóstico ${p.nombre}:`, e instanceof Error ? e.message : e);
        return { ...base, configurado: true, ok: false, motivo };
      }
    })
  );

  const activo = motores.find((m) => m.ok) ?? null;
  const configurado = motores.some((m) => m.configurado);
  const detalle = motores.map((m) => `${m.proveedor}: ${m.motivo}`).join(' ');
  let mensaje: string;
  if (!configurado) mensaje = MSJ_SIN_LLAVE;
  else if (!activo) mensaje = `Ningún motor de IA respondió. ${detalle}`;
  else if (activo.proveedor === 'Groq') mensaje = 'Conexión correcta con el motor de IA (Groq).';
  else mensaje = `Conexión correcta con el motor de respaldo de IA (OpenRouter). ${motores[0].proveedor}: ${motores[0].motivo}`;

  return { configurado, ok: Boolean(activo), modelo: activo?.modelo ?? null, proveedor: activo?.proveedor ?? null, mensaje, motores };
}

/** Extrae y parsea el JSON de una respuesta (tolera bloques ```json y texto alrededor). */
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
