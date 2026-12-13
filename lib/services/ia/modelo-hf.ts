import 'server-only';

/**
 * Cliente de modelos de lenguaje (API de chat compatible con OpenAI) con
 * cadena de proveedores gratuitos, en este orden, según las llaves configuradas:
 *   1. Hugging Face Inference Providers (HF_TOKEN): Qwen/Qwen2.5-72B-Instruct,
 *      respaldo meta-llama/Llama-3.3-70B-Instruct.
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
  variable: string;
  modelos: () => string[];
}

const PROVEEDORES: Proveedor[] = [
  {
    nombre: 'Hugging Face',
    url: 'https://router.huggingface.co/v1/chat/completions',
    variable: 'HF_TOKEN',
    modelos: () => [...new Set([process.env.HF_MODELO?.trim() || 'Qwen/Qwen2.5-72B-Instruct', 'Qwen/Qwen2.5-72B-Instruct', 'meta-llama/Llama-3.3-70B-Instruct'])]
  },
  {
    nombre: 'Groq',
    url: 'https://api.groq.com/openai/v1/chat/completions',
    variable: 'GROQ_API_KEY',
    modelos: () => [process.env.GROQ_MODELO?.trim() || 'llama-3.3-70b-versatile']
  },
  {
    nombre: 'Gemini',
    url: 'https://generativelanguage.googleapis.com/v1beta/openai/chat/completions',
    variable: 'GEMINI_API_KEY',
    modelos: () => [process.env.GEMINI_MODELO?.trim() || 'gemini-2.5-flash']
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

const llave = (p: Proveedor) => process.env[p.variable]?.trim() || null;

/** true si hay al menos un proveedor de modelo configurado. */
export function modeloHFConfigurado(): boolean {
  return PROVEEDORES.some((p) => !!llave(p));
}

/** Recorta un texto a un máximo de caracteres para no exceder el límite de tokens del modelo. */
export function recortar(texto: string, max: number): string {
  const t = texto.replace(/\n{3,}/g, '\n\n').trim();
  return t.length > max ? `${t.slice(0, max)}\n…(datos recortados por longitud)` : t;
}

type Intento = { texto: string } | { error: string; status?: number };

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
        stream: false
      }),
      signal: AbortSignal.timeout(ms),
      cache: 'no-store'
    });
    if (!r.ok) {
      const detalle = (await r.text().catch(() => '')).slice(0, 200);
      console.warn(`[ia/modelo] ${p.nombre} ${modelo} respondió HTTP ${r.status}: ${detalle}`);
      const motivo = r.status === 401 || r.status === 403 ? `revisa ${p.variable}` : r.status === 402 ? 'crédito gratuito agotado' : r.status === 429 ? 'límite de peticiones' : null;
      return { error: `HTTP ${r.status}${motivo ? ` (${motivo})` : ''}`, status: r.status };
    }
    const json = (await r.json().catch(() => null)) as { choices?: { message?: { content?: unknown } }[] } | null;
    const texto = json?.choices?.[0]?.message?.content;
    return typeof texto === 'string' && texto.trim() ? { texto: texto.trim() } : { error: 'respuesta vacía' };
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
        if (r.status === 402) pausados.set(p.nombre, { hasta: Date.now() + PAUSA_402_MS, motivo: 'crédito gratuito agotado' });
        break;
      }
      if (r.status === 429) pausados.set(p.nombre, { hasta: Date.now() + PAUSA_429_MS, motivo: 'límite de peticiones' });
    }
  }
  return null;
}
