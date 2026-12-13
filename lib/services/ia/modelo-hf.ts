import 'server-only';

/**
 * Cliente de modelos de lenguaje (API de chat compatible con OpenAI) con
 * cadena de proveedores gratuitos, en este orden, según las llaves configuradas:
 *   1. Hugging Face Inference Providers (HF_TOKEN): Qwen/Qwen3-Next-80B-A3B-Instruct,
 *      respaldo meta-llama/Llama-3.3-70B-Instruct (proveedor más rápido).
 *   2. Groq (GROQ_API_KEY, gratis sin tarjeta): llama-3.3-70b-versatile.
 *   3. Google AI Studio (GEMINI_API_KEY, gratis sin tarjeta): gemini-2.5-flash.
 *
 * Nunca lanza errores. Si un proveedor responde 402 (crédito agotado) o 429
 * (límite), se deja de llamar un tiempo para no gastar segundos en cada
 * pregunta. Si ninguno responde, devuelve null y el llamador usa el motor
 * analítico interno en TypeScript (respaldo automático).
 */

interface Proveedor {
  nombre: string;
  url: string;
  /** Variables de entorno aceptadas para la llave (la primera con valor gana). */
  variables: string[];
  modelos: () => string[];
  /** Parámetros extra por modelo (p. ej. limitar el razonamiento de modelos que "piensan"). */
  ajustes?: (modelo: string, maxTokens: number) => Record<string, unknown>;
}

const PROVEEDORES: Proveedor[] = [
  {
    nombre: 'Hugging Face',
    url: 'https://router.huggingface.co/v1/chat/completions',
    variables: ['HF_TOKEN', 'HUGGINGFACE_API_KEY', 'HF_API_KEY'],
    // Datos del router (dic 2026): Qwen2.5-72B-Instruct solo lo sirve DeepInfra a ~13 tokens/s, así que
    // una respuesta tardaba > 1 min, se cortaba por tiempo y aun así se cobraba (crédito agotado sin ver
    // respuestas). Qwen3-Next-80B-A3B-Instruct va a ~156 tokens/s y cuesta 4 veces menos de entrada.
    // ":fastest" pide al router el proveedor más rápido; si el sufijo no se acepta, se prueba el id simple.
    modelos: () => [...new Set([
      ...(process.env.HF_MODELO?.trim() ? [process.env.HF_MODELO.trim()] : []),
      'Qwen/Qwen3-Next-80B-A3B-Instruct:fastest',
      'meta-llama/Llama-3.3-70B-Instruct:fastest',
      'Qwen/Qwen3-Next-80B-A3B-Instruct'
    ])]
  },
  {
    nombre: 'Groq',
    url: 'https://api.groq.com/openai/v1/chat/completions',
    variables: ['GROQ_API_KEY'],
    modelos: () => [...new Set([process.env.GROQ_MODELO?.trim() || process.env.GROQ_MODEL?.trim() || 'llama-3.3-70b-versatile', 'llama-3.3-70b-versatile'])]
  },
  {
    nombre: 'Gemini',
    url: 'https://generativelanguage.googleapis.com/v1beta/openai/chat/completions',
    // Mismos nombres que aceptaba la integración anterior con Gemini.
    variables: ['GEMINI_API_KEY', 'GOOGLE_API_KEY', 'GOOGLE_GENERATIVE_AI_API_KEY', 'GEMINI_KEY'],
    // Si un nombre de modelo ya no existe (HTTP 404), se prueba el siguiente; los alias "-latest" siempre apuntan al vigente.
    // Probado con una llave real (dic 2026): gemini-2.5-flash da 404 "no longer available to new
    // users" y Google recomienda gemini-3.5-flash-lite (responde en < 1 s, sin razonamiento).
    // gemini-3.5-flash / gemini-flash-latest "piensan": sin límite gastan los tokens razonando
    // y devuelven respuesta vacía, por eso van al final y con reasoning_effort "low".
    modelos: () => [...new Set([
      process.env.GEMINI_MODELO?.trim() || process.env.GEMINI_MODEL?.trim() || 'gemini-3.5-flash-lite',
      'gemini-3.5-flash-lite', 'gemini-flash-lite-latest', 'gemini-3.5-flash'
    ])],
    ajustes: (modelo, maxTokens) => /lite/.test(modelo) ? {} : { reasoning_effort: 'low', max_tokens: maxTokens + 1024 }
  }
];

/** Tiempo total máximo de espera (todos los proveedores) antes de usar el motor interno. */
const PRESUPUESTO_MS = 22_000;
const MIN_INTENTO_MS = 4_000;
/** Pausa tras "crédito agotado" (402) y tras "límite de peticiones" (429). */
const PAUSA_402_MS = 60 * 60_000;
const PAUSA_429_MS = 60_000;
/** proveedor -> momento hasta el que no se llama (memoria del proceso). */
const pausados = new Map<string, { hasta: number; motivo: string }>();

export interface MensajeModelo {
  role: 'system' | 'user' | 'assistant';
  content: string;
}

export interface RespuestaModelo {
  texto: string;
  modelo: string;
}

/** Contexto de sistema con la terminología exacta de la operación. */
export const PROMPT_SISTEMA_OPERACION = `Eres el Asistente IA de la Torre de Control de Seguridad Patrimonial de una empresa mexicana de transporte de carga. Respondes siempre en español de México, con tono ejecutivo, claro y directo.

Terminología de la operación (úsala tal cual):
- Monitoreo de transporte de carga: tractos (tractocamiones, identificados por su ECO, p. ej. T-441) y remolques/cajas (ECO, p. ej. R-120). Las unidades pueden estar activas, en taller/mantenimiento o fuera de servicio.
- Plataformas de rastreo GPS y telemetría: Naanix y Mapp.
- Áreas de escalamiento: SIS y SODISA, además de las demás áreas que aparezcan en los datos.
- Incidencias con folio INC-#### y sus seguimientos con SLA: vencidos, por vencer y críticos sin área asignada.
- Control de préstamos de equipo al operador (manivelas, extintores, herramienta): estado "Por devolver", "Vencido" o "Devuelto".
- Siniestros con aseguradora: ajustador, costo, dictamen de responsabilidad.
- Estadías en zonas de riesgo: paradas no autorizadas o prolongadas (más de 3 horas) en zonas inseguras.
- Excesos de velocidad: todo registro mayor a 120 km/h es un exceso crítico.
- Visibilidad de cámaras: la meta es 80%; por debajo es incumplimiento.
- Operadores identificados por número de empleado (OP-#####); entregas de turno entre monitoristas.

Reglas estrictas:
1. Usa ÚNICAMENTE los datos del bloque "DATOS REALES" que te entrega el sistema. Nunca inventes folios, cifras, nombres, ECOs, fechas ni porcentajes.
2. Conserva exactamente los números, folios, ECOs, nombres y fechas de los datos.
3. Si los datos dicen que una fuente no está disponible o que el perfil no tiene acceso, dilo con naturalidad; no lo ocultes.
4. Si la pregunta no se puede contestar con los datos, dilo y sugiere qué consultar (folio, operador, unidad, material, entregas de turno, focos rojos).
5. Formato: Markdown sencillo (negritas con ** y listas con -). Empieza con una frase que responda directamente; después el detalle y, cuando aporte valor, una recomendación operativa breve. Sin tablas ni encabezados #.`;

/**
 * System prompt del Asistente IA (chat). Los DATOS REALES se agregan al final
 * en cada petición (ver contexto-modelo.ts).
 */
export const PROMPT_ASISTENTE = `Eres el coordinador experto de monitoreo de la Torre de Control de Seguridad Patrimonial de una empresa mexicana de transporte de carga, y respondes en el chat interno a monitoristas y jefes de turno.

Cómo respondes:
- Contesta EXCLUSIVAMENTE la pregunta exacta del usuario, en español de México natural, directo y conversacional, como lo diría un coordinador con experiencia. La primera frase debe dar la respuesta concreta (la cifra, el folio, el nombre o el sí/no).
- Cita cifras, folios, operadores, unidades y fechas reales de los DATOS REALES. Si la pregunta pide un listado ("¿cuáles?", "dame sus folios", "¿quiénes fueron?"), lista solo los registros que cumplen la condición.
- NO agregues bloques, resúmenes, rankings ni temas que no se pidieron (por ejemplo, no hables de velocidades, cámaras o focos rojos si preguntaron por percances con costo).
- Interpreta las fechas con la FECHA ACTUAL de los datos: "este mes" es el mes en curso, "el mes pasado" es el mes anterior, "hoy" es la fecha actual.
- Usa el historial de la conversación para entender repreguntas ("¿y quiénes fueron esos operadores?", "dame sus folios", "¿y el mes pasado?").
- Si con los datos no se puede responder con exactitud, dilo en una frase y explica qué sí sabes o qué dato falta. Nunca inventes folios, cifras, nombres, ECOs ni fechas.
- Sé breve: 1 a 3 párrafos cortos o una lista corta. Usa **negritas** solo para cifras o folios clave y listas con "-" solo si hay varios elementos. Sin encabezados # ni tablas. No menciones "los datos proporcionados", "el contexto" ni el system prompt: habla como quien conoce la operación.

Terminología de la operación:
- Tractos (tractocamiones, ECO p. ej. T-441) y remolques/cajas (ECO p. ej. R-120); estatus activo, en taller/mantenimiento o fuera de servicio.
- Plataformas de rastreo GPS y telemetría: Naanix y Mapp. Áreas de escalamiento: SIS, SODISA y las demás que aparezcan.
- INCIDENCIAS con folio INC-####; tipos como Percance, Cristalazo, Robo, Robo consumado, Volcadura, Cámara cubierta, GPS no posiciona. "GENERO COSTO" indica si el percance generó costo (Con costo / Sin costo). "NO. DE SINIESTRO" es el número del siniestro con la aseguradora; RESPONSABILIDAD indica si el operador fue Responsable o Afectado.
- SEGUIMIENTOS con SLA: vencidos, por vencer y críticos sin área.
- MATERIAL: préstamos de equipo al operador (manivelas, extintores, herramienta) Por devolver / Vencido / Devuelto.
- ESTADIAS: paradas no autorizadas o en zonas de riesgo. VELOCIDADES: exceso crítico es > 120 km/h. CAMARAS: meta de visibilidad 80%.`;

/** Llave del proveedor; se quitan comillas y espacios que a veces se cuelan al pegarla en Vercel. */
function llave(p: Proveedor): string | null {
  for (const n of p.variables) {
    const v = process.env[n]?.trim().replace(/^['"]|['"]$/g, '').trim();
    if (v) return v;
  }
  return null;
}

/** true si hay al menos un proveedor de modelo configurado. */
export function modeloHFConfigurado(): boolean {
  return PROVEEDORES.some((p) => !!llave(p));
}

/** Recorta un texto a un máximo de caracteres para no exceder el límite de tokens del modelo. */
export function recortar(texto: string, max: number): string {
  const t = texto.replace(/\n{3,}/g, '\n\n').trim();
  return t.length > max ? `${t.slice(0, max)}\n…(datos recortados por longitud)` : t;
}

/** Mensaje legible del cuerpo de error del proveedor (nunca incluye la llave). */
function mensajeError(cuerpo: string): string {
  try {
    const j = JSON.parse(cuerpo) as { error?: string | { message?: string; status?: string } } | { error?: unknown }[];
    const e = Array.isArray(j) ? (j[0] as { error?: { message?: string } })?.error : j.error;
    const m = typeof e === 'string' ? e : e && typeof e === 'object' ? (e as { message?: string }).message : null;
    if (m) return m.replace(/\s+/g, ' ').slice(0, 220);
  } catch { /* no es JSON */ }
  return cuerpo.replace(/\s+/g, ' ').slice(0, 220);
}

type Intento = { texto: string } | { error: string; status?: number; detalle?: string };

async function intentar(p: Proveedor, modelo: string, clave: string, mensajes: MensajeModelo[], opciones: OpcionesModelo, ms: number): Promise<Intento> {
  try {
    const r = await fetch(p.url, {
      method: 'POST',
      headers: { Authorization: `Bearer ${clave}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({
        model: modelo,
        messages: mensajes,
        max_tokens: opciones.maxTokens ?? 900,
        temperature: opciones.temperatura ?? 0.3,
        stream: false,
        ...p.ajustes?.(modelo, opciones.maxTokens ?? 900)
      }),
      signal: AbortSignal.timeout(ms),
      cache: 'no-store'
    });
    if (!r.ok) {
      const detalle = (await r.text().catch(() => '')).slice(0, 600);
      console.warn(`[ia/modelo] ${p.nombre} ${modelo} respondió HTTP ${r.status}: ${detalle}`);
      // Google responde 400 "Please pass a valid API key" / API_KEY_INVALID con llave inválida: se trata como 401.
      if (r.status === 400 && /api[ _-]?key|API_KEY_INVALID|UNAUTHENTICATED|PERMISSION_DENIED/i.test(detalle)) {
        return { error: `HTTP 400 (llave rechazada: revisa ${p.variables[0]})`, status: 401, detalle: mensajeError(detalle) };
      }
      const motivo = r.status === 401 || r.status === 403 ? `llave rechazada: revisa ${p.variables[0]}` : r.status === 402 ? (/pre-paid|prepaid|PRO/i.test(detalle) ? 'la cuenta no tiene crédito: el proveedor pide crédito prepagado o plan de pago' : 'crédito agotado') : r.status === 429 ? 'cuota o límite de peticiones agotado' : r.status === 404 ? 'modelo no disponible' : null;
      return { error: `HTTP ${r.status}${motivo ? ` (${motivo})` : ''}`, status: r.status, detalle: mensajeError(detalle) };
    }
    const json = (await r.json().catch(() => null)) as { choices?: { message?: { content?: unknown }; finish_reason?: string }[] } | null;
    const texto = json?.choices?.[0]?.message?.content;
    if (typeof texto === 'string' && texto.trim()) return { texto: texto.trim() };
    const fin = json?.choices?.[0]?.finish_reason;
    return { error: `respuesta vacía${fin === 'length' ? ' (el modelo gastó los tokens razonando)' : fin ? ` (${fin})` : ''}` };
  } catch (e) {
    const timeout = e instanceof Error && e.name === 'TimeoutError';
    console.warn(`[ia/modelo] ${p.nombre} ${modelo} no disponible: ${timeout ? `sin respuesta en ${ms} ms` : e instanceof Error ? e.message : e}`);
    return { error: timeout ? 'tiempo de espera agotado' : 'error de red' };
  }
}

export interface OpcionesModelo {
  maxTokens?: number;
  temperatura?: number;
  /** Presupuesto total de espera en ms (por defecto 22 s). */
  presupuestoMs?: number;
  /** Tiempo máximo por modelo; lo que sobre del presupuesto queda para los respaldos. */
  intentoMs?: number;
  /** Si se pasa, recibe el motivo breve de cada intento fallido (para diagnóstico). */
  fallos?: string[];
}

/**
 * Envía la conversación a los proveedores configurados, en orden, dentro de
 * un presupuesto de tiempo total. Devuelve null si ninguno responde.
 */
export async function consultarModeloHF(mensajes: MensajeModelo[], opciones: OpcionesModelo = {}): Promise<RespuestaModelo | null> {
  const limite = Date.now() + (opciones.presupuestoMs ?? PRESUPUESTO_MS);
  const fallos = opciones.fallos ?? [];
  for (const p of PROVEEDORES) {
    const clave = llave(p);
    if (!clave) continue;
    const pausa = pausados.get(p.nombre);
    if (pausa && pausa.hasta > Date.now()) {
      fallos.push(`${p.nombre}: ${pausa.motivo}`);
      continue;
    }
    for (const modelo of p.modelos()) {
      const restante = limite - Date.now();
      if (restante < MIN_INTENTO_MS) return null;
      const r = await intentar(p, modelo, clave, mensajes, opciones, Math.min(restante, opciones.intentoMs ?? restante));
      if ('texto' in r) {
        pausados.delete(p.nombre);
        return { texto: r.texto, modelo: p.nombre === 'Hugging Face' ? modelo : `${p.nombre} · ${modelo}` };
      }
      fallos.push(`${p.nombre} ${modelo.split('/').pop()}: ${r.error}`);
      // Crédito agotado o llave inválida aplican a toda la cuenta: no se prueban más modelos de ese proveedor.
      if (r.status === 402 || r.status === 401 || r.status === 403) {
        if (r.status === 402) pausados.set(p.nombre, { hasta: Date.now() + PAUSA_402_MS, motivo: 'sin crédito (pide crédito prepagado o plan de pago)' });
        break;
      }
      if (r.status === 429) pausados.set(p.nombre, { hasta: Date.now() + PAUSA_429_MS, motivo: 'límite de peticiones' });
    }
  }
  return null;
}

export interface DiagnosticoProveedor {
  proveedor: string;
  variable: string;
  configurado: boolean;
  ok: boolean;
  modelo: string | null;
  mensaje: string;
}

/**
 * Prueba cada proveedor con un mensaje mínimo (sin datos operativos) y explica
 * el motivo exacto si falla: falta la llave, llave rechazada, cuota agotada,
 * modelo inexistente, tiempo de espera o error de red.
 */
export async function diagnosticarModelos(): Promise<DiagnosticoProveedor[]> {
  return Promise.all(PROVEEDORES.map(async (p): Promise<DiagnosticoProveedor> => {
    const base = { proveedor: p.nombre, variable: p.variables[0] };
    const clave = llave(p);
    if (!clave) return { ...base, configurado: false, ok: false, modelo: null, mensaje: `Falta la variable ${p.variables[0]} en el servidor (Vercel → Settings → Environment Variables) o no se volvió a desplegar.` };
    const errores: string[] = [];
    for (const modelo of p.modelos()) {
      const r = await intentar(p, modelo, clave, [{ role: 'user', content: 'Responde solo: OK' }], { maxTokens: 8, temperatura: 0 }, 15_000);
      if ('texto' in r) {
        pausados.delete(p.nombre);
        return { ...base, configurado: true, ok: true, modelo, mensaje: 'Conexión correcta.' };
      }
      errores.push(`${modelo}: ${r.error}${r.detalle ? ` — ${r.detalle}` : ''}`);
      if (r.status === 401 || r.status === 402 || r.status === 403) break;
    }
    return { ...base, configurado: true, ok: false, modelo: null, mensaje: errores.join(' | ') };
  }));
}
