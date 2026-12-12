import 'server-only';

import { buscarLugar, dentroDeMexico, estadoMasCercano, type Punto } from '@/lib/utils/geo-mexico';

/**
 * Ubicación aproximada de un texto libre ("UBICACION" de INCIDENCIAS):
 *
 *   1. Diccionario local de ciudades, municipios y tramos (sin red, inmediato).
 *   2. Nominatim de OpenStreetMap (gratuito, sin llave), con caché en memoria.
 *
 * Política de uso de Nominatim: máximo 1 petición por segundo, User-Agent que
 * identifique la aplicación y resultados cacheados. Las consultas se hacen en
 * cola desde el servidor; la página solo espera un presupuesto corto y lo que
 * quede pendiente se resuelve en segundo plano para la siguiente carga.
 */

export interface PuntoAproximado extends Punto {
  estado: string;
  origen: 'diccionario' | 'nominatim';
}

const ENDPOINT = 'https://nominatim.openstreetmap.org/search';
const AGENTE = 'TrackView-SeguridadPatrimonial/1.0 (analisis operativo)';
const INTERVALO_MS = 1100;
const MAX_CACHE = 5000;

/** null = Nominatim no encontró el lugar (no se vuelve a preguntar). */
const cache = new Map<string, PuntoAproximado | null>();
const enCurso = new Map<string, Promise<PuntoAproximado | null>>();
let cola: Promise<unknown> = Promise.resolve();
let ultima = 0;
let deshabilitadoHasta = 0;

const clave = (t: string) => t.normalize('NFD').replace(/[̀-ͯ]/g, '').toUpperCase().replace(/\s+/g, ' ').trim();

/** Quita ruido frecuente en capturas manuales antes de geocodificar. */
function consulta(texto: string): string {
  return texto
    .replace(/\b(KM|KILOMETRO)\.?\s*\d+([+.,]\d+)?/gi, ' ')
    .replace(/\b(CARRETERA|CARR|AUT|AUTOPISTA|TRAMO|CASETA|ENTRONQUE)\b\.?/gi, ' ')
    .replace(/[^\p{L}\p{N}, -]/gu, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 120);
}

async function nominatim(texto: string): Promise<PuntoAproximado | null> {
  const q = consulta(texto);
  if (q.length < 4 || Date.now() < deshabilitadoHasta) return null;
  const espera = Math.max(0, ultima + INTERVALO_MS - Date.now());
  if (espera) await new Promise((r) => setTimeout(r, espera));
  ultima = Date.now();
  const url = `${ENDPOINT}?${new URLSearchParams({ q, format: 'jsonv2', countrycodes: 'mx', limit: '1', 'accept-language': 'es' })}`;
  try {
    const r = await fetch(url, { headers: { 'User-Agent': AGENTE }, signal: AbortSignal.timeout(6000), cache: 'no-store' });
    if (r.status === 429 || r.status === 403) {
      // Se respeta el bloqueo: 10 minutos sin consultar.
      deshabilitadoHasta = Date.now() + 10 * 60_000;
      return null;
    }
    if (!r.ok) return null;
    const [primero] = (await r.json()) as { lat?: string; lon?: string }[];
    const p = { lat: Number(primero?.lat), lng: Number(primero?.lon) };
    if (!Number.isFinite(p.lat) || !Number.isFinite(p.lng) || !dentroDeMexico(p)) return null;
    return { ...p, estado: estadoMasCercano(p), origen: 'nominatim' };
  } catch {
    return null;
  }
}

function encolar(k: string, texto: string): Promise<PuntoAproximado | null> {
  const existente = enCurso.get(k);
  if (existente) return existente;
  const p = (cola = cola.then(() => nominatim(texto))) as Promise<PuntoAproximado | null>;
  enCurso.set(k, p);
  void p.then((v) => {
    if (cache.size >= MAX_CACHE) cache.delete(cache.keys().next().value as string);
    cache.set(k, v);
    enCurso.delete(k);
  });
  return p;
}

/** Ubica un texto sin red: diccionario o caché previa de Nominatim. */
export function ubicarLocal(texto: string | null | undefined): PuntoAproximado | null | undefined {
  const t = (texto ?? '').trim();
  if (!t) return null;
  const d = buscarLugar(t);
  if (d) return { ...d, origen: 'diccionario' };
  const k = clave(t);
  return cache.has(k) ? cache.get(k)! : undefined;
}

/**
 * Resuelve varias ubicaciones. Espera como máximo `presupuestoMs` por las que
 * requieren Nominatim; las demás quedan en cola y se devuelven como null.
 */
export async function ubicarVarios(
  textos: string[],
  { presupuestoMs = 2500, maxNuevas = 40 }: { presupuestoMs?: number; maxNuevas?: number } = {}
): Promise<Map<string, PuntoAproximado | null>> {
  const salida = new Map<string, PuntoAproximado | null>();
  const pendientes: [string, Promise<PuntoAproximado | null>][] = [];
  let nuevas = 0;
  for (const t of new Set(textos)) {
    const local = ubicarLocal(t);
    if (local !== undefined) { salida.set(t, local); continue; }
    if (nuevas >= maxNuevas) { salida.set(t, null); continue; }
    nuevas += 1;
    pendientes.push([t, encolar(clave(t), t)]);
  }
  if (pendientes.length) {
    const limite = new Promise<'tiempo'>((r) => setTimeout(() => r('tiempo'), presupuestoMs));
    await Promise.race([Promise.allSettled(pendientes.map(([, p]) => p)), limite]);
    for (const [t] of pendientes) salida.set(t, cache.get(clave(t)) ?? null);
  }
  return salida;
}
