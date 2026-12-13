import 'server-only';

import { AsyncLocalStorage } from 'node:async_hooks';

/**
 * "Modo sistema": tareas automáticas sin usuario (p. ej. el análisis diario de
 * las 8:00 a.m. lanzado por Vercel Cron). Dentro de ejecutarComoSistema, la
 * capa de servicios usa la llave de servicio (crearClienteOperacion devuelve
 * el cliente admin) y una sesión técnica de solo lectura. Solo se activa desde
 * rutas que ya validaron CRON_SECRET; nunca a partir de datos del navegador.
 */
const almacen = new AsyncLocalStorage<true>();

export const enModoSistema = (): boolean => almacen.getStore() === true;

export function ejecutarComoSistema<T>(tarea: () => Promise<T>): Promise<T> {
  return almacen.run(true, tarea);
}
