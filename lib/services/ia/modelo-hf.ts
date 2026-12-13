import 'server-only';

/**
 * Cliente del modelo de lenguaje abierto en Hugging Face (Inference Providers,
 * API de chat compatible con OpenAI). Gratuito con un token de cuenta (HF_TOKEN),
 * sin tarjeta de crédito.
 *
 * Nunca lanza errores: si HF_TOKEN no está configurado, el modelo tarda más del
 * presupuesto de tiempo o responde con error, devuelve null y el llamador usa
 * el motor analítico interno en TypeScript (respaldo automático).
 */

const URL_HF = 'https://router.huggingface.co/v1/chat/completions';
const MODELO_PRINCIPAL = 'Qwen/Qwen2.5-72B-Instruct';
const MODELO_RESPALDO = 'meta-llama/Llama-3.3-70B-Instruct';
/** Tiempo total máximo que se espera a Hugging Face (ambos modelos) antes de usar el motor interno. */
const PRESUPUESTO_MS = 22_000;
const MIN_INTENTO_MS = 4_000;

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

let avisoSinToken = false;

const token = () => process.env.HF_TOKEN?.trim() || null;

export function modeloHFConfigurado(): boolean {
  return !!token();
}

/** Recorta un texto a un máximo de caracteres para no exceder el límite de tokens del modelo. */
export function recortar(texto: string, max: number): string {
  const t = texto.replace(/\n{3,}/g, '\n\n').trim();
  return t.length > max ? `${t.slice(0, max)}\n…(datos recortados por longitud)` : t;
}

async function intentar(modelo: string, mensajes: MensajeModelo[], opciones: OpcionesModelo, ms: number, clave: string): Promise<string | null> {
  try {
    const r = await fetch(URL_HF, {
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
      console.warn(`[ia/hf] ${modelo} respondió HTTP ${r.status}: ${detalle}`);
      opciones.fallos?.push(`${modelo.split('/').pop()}: HTTP ${r.status}${r.status === 401 || r.status === 403 ? ' (revisa HF_TOKEN y su permiso de Inference Providers)' : r.status === 402 ? ' (crédito gratuito agotado)' : ''}`);
      return null;
    }
    const json = (await r.json().catch(() => null)) as { choices?: { message?: { content?: unknown } }[] } | null;
    const texto = json?.choices?.[0]?.message?.content;
    if (typeof texto === 'string' && texto.trim()) return texto.trim();
    opciones.fallos?.push(`${modelo.split('/').pop()}: respuesta vacía`);
    return null;
  } catch (e) {
    const motivo = e instanceof Error ? (e.name === 'TimeoutError' ? `sin respuesta en ${ms} ms` : e.message) : String(e);
    console.warn(`[ia/hf] ${modelo} no disponible: ${motivo}`);
    opciones.fallos?.push(`${modelo.split('/').pop()}: ${e instanceof Error && e.name === 'TimeoutError' ? 'tiempo de espera agotado' : 'error de red'}`);
    return null;
  }
}

export interface OpcionesModelo {
  maxTokens?: number;
  temperatura?: number;
  /** Presupuesto total de espera en ms (por defecto 22 s). */
  presupuestoMs?: number;
  /** Tiempo máximo por modelo; lo que sobre del presupuesto queda para el respaldo. */
  intentoMs?: number;
  /** Si se pasa, recibe el motivo breve de cada intento fallido (para diagnóstico). */
  fallos?: string[];
}

/**
 * Envía la conversación al modelo principal y, si falla, al de respaldo,
 * dentro de un presupuesto de tiempo total. Devuelve null si no hay respuesta útil.
 */
export async function consultarModeloHF(mensajes: MensajeModelo[], opciones: OpcionesModelo = {}): Promise<RespuestaModelo | null> {
  const clave = token();
  if (!clave) {
    if (!avisoSinToken) {
      console.info('[ia/hf] HF_TOKEN no configurado: se usa el motor analítico interno.');
      avisoSinToken = true;
    }
    return null;
  }
  const limite = Date.now() + (opciones.presupuestoMs ?? PRESUPUESTO_MS);
  const preferido = process.env.HF_MODELO?.trim();
  const modelos = [...new Set([preferido || MODELO_PRINCIPAL, MODELO_PRINCIPAL, MODELO_RESPALDO])];
  for (const modelo of modelos) {
    const restante = limite - Date.now();
    if (restante < MIN_INTENTO_MS) break;
    const ms = Math.min(restante, opciones.intentoMs ?? restante);
    const texto = await intentar(modelo, mensajes, opciones, ms, clave);
    if (texto) return { texto, modelo };
  }
  return null;
}
