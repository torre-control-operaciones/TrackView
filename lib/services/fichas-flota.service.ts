import 'server-only';

import type { FichaRemolque, FichaUnidad } from '@/lib/types/dominio';
import { claveEco, claveEmpleado } from '@/lib/utils/claves';
import { requerirContexto } from './contexto';
import { cargarIndiceFlota, conFotos } from './flota.service';
import { listarIncidencias } from './incidencias.service';
import { cargarIndiceOperadores } from './operadores.service';
import { elegirViajeActual, listarViajes } from './viajes.service';

async function secundario<T, D>(nombre: string, p: Promise<T>, defecto: D): Promise<T | D> {
  try {
    return await p;
  } catch (e) {
    console.error(`[ficha unidad] No se pudo leer ${nombre}:`, e);
    return defecto;
  }
}

/**
 * Ficha de unidad: UNIDADES (Flota) + operador asignado (OPERADORES por
 * operador_no_empleado) + viaje vinculado (viajes.unidad_eco) + incidencias
 * cuyo UNIDAD coincide con el ECO.
 */
export async function obtenerFichaUnidad(eco: string): Promise<FichaUnidad | null> {
  await requerirContexto();
  const clave = claveEco(eco);
  const flota = await cargarIndiceFlota();
  const unidad = flota.unidadPorEco.get(clave);
  if (!unidad) return null;

  // Datos cruzados de supabaseOperacion: si alguno falla, la ficha se muestra
  // igual con la información de UNIDADES (no se tumba la página completa).
  const [ops, viajes, incidencias] = await Promise.all([
    secundario('operadores', cargarIndiceOperadores(), null),
    secundario('viajes', listarViajes({ unidadEco: unidad.eco, limite: 50 }), []),
    secundario('incidencias', listarIncidencias({ unidad: unidad.eco, estatus: 'todas', limite: 2000 }), [])
  ]);
  const viajeActual = elegirViajeActual(viajes);
  const noEmpleado = unidad.operadorNoEmpleado ?? viajeActual?.noEmpleado ?? null;

  return {
    unidad: await conFotos(unidad),
    operador: noEmpleado && ops ? ops.porClave.get(claveEmpleado(noEmpleado)) ?? null : null,
    viajeActual,
    incidencias: incidencias.filter((i) => claveEco(i.unidad) === clave)
  };
}

/** Ficha de remolque: REMOLQUES + incidencias donde aparece en REMOLQUE 1 o 2. */
export async function obtenerFichaRemolque(eco: string): Promise<FichaRemolque | null> {
  await requerirContexto();
  const clave = claveEco(eco);
  const remolque = (await cargarIndiceFlota()).remolquePorEco.get(clave);
  if (!remolque) return null;
  const incidencias = await listarIncidencias({ unidad: remolque.eco, estatus: 'todas', limite: 2000 });
  return {
    remolque,
    incidencias: incidencias.filter((i) => claveEco(i.remolque1) === clave || claveEco(i.remolque2) === clave)
  };
}
