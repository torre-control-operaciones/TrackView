/** Semáforo de seguimientos del panel global de Alertas. Lógica pura: ver semaforo.test.mjs. */

export type ColorSemaforo = 'rojo' | 'amarillo' | 'verde';

/** Amarillo: faltan 5 min o menos para la hora límite. */
export const AVISO_MS = 5 * 60_000;

/** Tiempo restante (negativo = vencido, null = sin hora límite) y su color. */
export function semaforo(proximoSeguimiento: string | null, ahoraMs: number): { color: ColorSemaforo; ms: number | null } {
  const ms = proximoSeguimiento ? Date.parse(proximoSeguimiento) - ahoraMs : NaN;
  if (Number.isNaN(ms)) return { color: 'verde', ms: null };
  return { color: ms <= 0 ? 'rojo' : ms <= AVISO_MS ? 'amarillo' : 'verde', ms };
}

/** Un aviso por incidencia, color y hora límite: un seguimiento nuevo (otra hora límite) puede volver a avisar. */
export const claveAviso = (i: { id: string; color: ColorSemaforo; proximoSeguimiento: string | null }) =>
  `${i.id}|${i.color}|${i.proximoSeguimiento}`;

/**
 * Claves que deben lanzar aviso ahora; las anota en `vistos` para no repetirlas.
 * `inicial`: lo que ya estaba vencido al abrir no avisa (se ve en el contador rojo), solo lo que cambia después.
 */
export function avisosNuevos(
  items: { id: string; color: ColorSemaforo; proximoSeguimiento: string | null }[], vistos: Set<string>, inicial: boolean
): string[] {
  const nuevos: string[] = [];
  for (const i of items) {
    const clave = claveAviso(i);
    if (i.color === 'verde' || vistos.has(clave)) continue;
    vistos.add(clave);
    if (!(inicial && i.color === 'rojo')) nuevos.push(clave);
  }
  return nuevos;
}
