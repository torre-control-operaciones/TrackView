import 'server-only';

/**
 * Caché en memoria del servidor con TTL y revalidación en segundo plano
 * (stale-while-revalidate).
 *
 *  - Dentro del TTL la lectura se sirve desde memoria (≈ 0 ms).
 *  - Vencido el TTL se espera la lectura nueva: `invalidarCache` solo limpia el proceso
 *    que guardó, y otro no debe seguir mostrando el dato viejo.
 *  - Excepción: las tablas de telemetría (`flota:analisis:`, grandes y que la app no
 *    escribe) devuelven el dato anterior, hasta MAX_STALE_MS, y se releen en segundo plano.
 *  - Peticiones simultáneas a la misma clave comparten una sola consulta.
 *  - Las mutaciones (incidencias, seguimientos, préstamos, entregas de turno,
 *    unidades, operadores) llaman a `invalidarCache` para no servir datos viejos.
 *
 * Claves:
 *   flota:*         supabaseFlotaStorage (service_role): igual para todos los usuarios.
 *   op:<usuario>:*  supabaseOperacion con la sesión del usuario (RLS): una por usuario.
 */

export const TTL_CORTO_MS = 2 * 60_000;
export const TTL_LARGO_MS = 3 * 60_000;
/** Más allá de este tiempo el dato ya no se sirve "viejo": se espera la lectura nueva. */
const MAX_STALE_MS = 10 * 60_000;
const MAX_ENTRADAS = 300;

interface Entrada {
  valor?: unknown;
  guardado: number;
  enCurso?: Promise<unknown>;
  /** Se incrementa en cada invalidación: descarta lecturas iniciadas antes. */
  generacion: number;
}

// En globalThis para sobrevivir a la recarga de módulos de `next dev`.
const global = globalThis as unknown as { __cacheTrackView?: { mapa: Map<string, Entrada>; generacion: number } };
const almacen = (global.__cacheTrackView ??= { mapa: new Map(), generacion: 0 });

const DEPURAR = process.env.NODE_ENV !== 'production' || process.env.TRACKVIEW_LOG_TIEMPOS === '1';
let consecutivo = 0;

/**
 * Mide una operación con console.time/console.timeEnd (etiqueta única para
 * que no choquen las llamadas concurrentes).
 */
export async function medir<T>(etiqueta: string, fn: () => Promise<T>): Promise<T> {
  if (!DEPURAR) return fn();
  const id = `⏱ ${etiqueta} #${(consecutivo = (consecutivo + 1) % 1_000_000)}`;
  console.time(id);
  try {
    return await fn();
  } finally {
    console.timeEnd(id);
  }
}

function leerNuevo<T>(clave: string, cargar: () => Promise<T>): Promise<T> {
  const previa = almacen.mapa.get(clave);
  if (previa?.enCurso) return previa.enCurso as Promise<T>;
  const generacion = almacen.generacion;
  const soltar = () => {
    const e = almacen.mapa.get(clave);
    if (e?.enCurso !== promesa) return null;
    e.enCurso = undefined;
    return e;
  };
  const promesa: Promise<T> = medir(`supabase ${clave}`, cargar).then(
    (valor) => {
      soltar();
      // Si se invalidó mientras se leía, no se guarda un dato potencialmente viejo.
      if (almacen.generacion === generacion) almacen.mapa.set(clave, { valor, guardado: Date.now(), generacion });
      return valor;
    },
    (error: unknown) => {
      const e = soltar();
      if (e && !('valor' in e)) almacen.mapa.delete(clave);
      throw error;
    }
  );
  const entrada: Entrada = previa ?? { guardado: 0, generacion };
  entrada.enCurso = promesa;
  almacen.mapa.set(clave, entrada);
  podar();
  return promesa;
}

function podar() {
  if (almacen.mapa.size <= MAX_ENTRADAS) return;
  // Se eliminan las más antiguas (Map conserva el orden de inserción).
  for (const [k, e] of almacen.mapa) {
    if (almacen.mapa.size <= MAX_ENTRADAS) break;
    if (!e.enCurso) almacen.mapa.delete(k);
  }
}

/**
 * Devuelve el valor de `clave` desde memoria o lo carga con `cargar`.
 * El llamador debe validar la sesión ANTES (requerirContexto) y, para datos
 * leídos con la sesión del usuario, incluir su id en la clave.
 */
export async function enCache<T>(clave: string, cargar: () => Promise<T>, ttlMs = TTL_LARGO_MS): Promise<T> {
  const e = almacen.mapa.get(clave);
  if (e && 'valor' in e) {
    const edad = Date.now() - e.guardado;
    if (edad < ttlMs) return e.valor as T;
    if (edad < MAX_STALE_MS && clave.startsWith(CACHE.analisisFlota)) {
      // Stale-while-revalidate: respuesta inmediata y relectura en segundo plano.
      if (!e.enCurso) leerNuevo(clave, cargar).catch((err) => console.error(`[cache] ${clave}`, err instanceof Error ? err.message : err));
      return e.valor as T;
    }
  }
  return leerNuevo(clave, cargar);
}

/**
 * Invalida las entradas cuya clave empieza con alguno de los prefijos
 * (sin prefijos: todo). Las lecturas en curso no guardarán su resultado.
 */
export function invalidarCache(...prefijos: string[]): void {
  almacen.generacion += 1;
  for (const k of [...almacen.mapa.keys()]) {
    if (!prefijos.length || prefijos.some((p) => k.startsWith(p))) almacen.mapa.delete(k);
  }
}

/** Prefijos de invalidación usados por las mutaciones. */
export const CACHE = {
  /** Todo lo leído de supabaseOperacion (todas las sesiones). */
  operacion: 'op:',
  /** UNIDADES y REMOLQUES. */
  indiceFlota: 'flota:indice',
  /** Tablas de análisis (VELOCIDADES, ESTADIAS, CAMARAS). */
  analisisFlota: 'flota:analisis:'
} as const;
