/**
 * Llaves de cruce entre los dos proyectos de Supabase.
 * Rescatado y simplificado de la versión anterior (lib/vinculacion.ts).
 *
 *  - NO. EMPLEADO (INCIDENCIAS, MATERIAL, OPERADORES, viajes, UNIDADES.operador_no_empleado)
 *  - ECO (UNIDADES/REMOLQUES) <-> UNIDAD / REMOLQUE 1 / REMOLQUE 2 (INCIDENCIAS)
 */

/** Texto en MAYÚSCULAS, sin acentos y con espacios simples. */
export function textoNormalizado(valor: unknown): string {
  return String(valor ?? '')
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toUpperCase()
    .replace(/\s+/g, ' ')
    .trim();
}

/**
 * Corrige cómo Excel suele dañar los números de empleado:
 * "'0024", "24.0", "2.4E+1", " 0024 ".
 */
export function normalizarNumeroEmpleado(valor: unknown): string {
  let v = String(valor ?? '').trim().replace(/^'+|'+$/g, '').replace(/\s+/g, '');
  if (/^\d+\.0+$/.test(v)) v = v.replace(/\.0+$/, '');
  if (/^\d+(?:\.\d+)?E\+\d+$/i.test(v)) {
    const n = Number(v);
    if (Number.isFinite(n)) v = String(Math.round(n));
  }
  return v;
}

/** Llave de NO. EMPLEADO: sin ceros a la izquierda ("0024" === "24"). */
export function claveEmpleado(valor: unknown): string {
  const v = normalizarNumeroEmpleado(valor);
  if (!v) return '';
  return /^\d+$/.test(v) ? v.replace(/^0+(?=\d)/, '') : v.toUpperCase();
}

/**
 * Llave de ECO: "T-204", "t 204", "T204" y "T-0204" producen "T204".
 * Valores vacíos o marcadores como "ND", "N/A", "-" producen ''.
 */
export function claveEco(valor: unknown): string {
  const v = textoNormalizado(valor).replace(/[\s\-_.\/]/g, '');
  if (!v || /^(ND|NA|SN|SINUNIDAD|SINREMOLQUE|0+)$/.test(v)) return '';
  // Quita ceros a la izquierda de la parte numérica: T0204 -> T204, 0204 -> 204.
  return v.replace(/^([A-Z]*)0+(?=\d)/, '$1');
}

/** Llave comparable para nombres (orden de palabras indiferente). */
export function firmaNombre(valor: unknown): string {
  return textoNormalizado(valor)
    .replace(/[^A-Z0-9 ]+/g, ' ')
    .split(' ')
    .filter(Boolean)
    .sort()
    .join(' ');
}

/** Agrupa una lista por llave, ignorando llaves vacías. */
export function indexarPor<T>(lista: T[], llave: (x: T) => string): Map<string, T[]> {
  const mapa = new Map<string, T[]>();
  for (const item of lista) {
    const k = llave(item);
    if (!k) continue;
    const grupo = mapa.get(k);
    if (grupo) grupo.push(item);
    else mapa.set(k, [item]);
  }
  return mapa;
}

/** Índice 1:1 (el primer registro gana). */
export function indexarUnico<T>(lista: T[], llave: (x: T) => string): Map<string, T> {
  const mapa = new Map<string, T>();
  for (const item of lista) {
    const k = llave(item);
    if (k && !mapa.has(k)) mapa.set(k, item);
  }
  return mapa;
}
