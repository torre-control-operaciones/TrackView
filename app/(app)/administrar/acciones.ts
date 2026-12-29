'use server';

import { revalidatePath } from 'next/cache';
import {
  ErrorServicio, activarPlantillaReporte, cambiarEstatusUsuario, crearEstadoIncidencia, crearSituacion, crearTipoIncidencia, crearUsuario,
  editarEstadoIncidencia, editarSituacion, editarTipoIncidencia, editarUsuario, eliminarEstadoIncidencia, eliminarPlantillaReporte, eliminarSituacion, eliminarTipoIncidencia, guardarAreaTipo, cambiarSituacionesTipo,
  guardarAreasIncidencias, guardarPlantillaReporte, guardarReglaTransferencia, guardarSecciones, type DatosEstadoIncidencia, type DatosReglaTransferencia, type DatosSituacion, type CambiosSituaciones, type DatosTipoCompleto, type DatosUsuario
} from '@/lib/services';
import type { DatosPlantilla } from '@/lib/reportes/plantillas';

/**
 * Acciones del módulo Administrar. El permiso "administrar" se valida en
 * lib/services/admin.service.ts (requerirContexto('administrar')).
 */

export type ResultadoAdmin = { ok: true } | { ok: false; error: string };

const ID = /^[A-Za-z0-9_-]{1,64}$/;

async function ejecutar(fn: () => Promise<unknown>): Promise<ResultadoAdmin> {
  try {
    await fn();
    // Menú lateral, selectores y alertas dependen de estos datos.
    revalidatePath('/', 'layout');
    return { ok: true };
  } catch (e) {
    if (e instanceof ErrorServicio) {
      if (e.codigo === 'BASE_DE_DATOS') console.error('[administrar]', e.message, e.detalle);
      return { ok: false, error: e.message };
    }
    console.error('[administrar] Error inesperado:', e);
    return { ok: false, error: 'Ocurrió un error inesperado. Intenta de nuevo.' };
  }
}

function id(v: unknown): string {
  if (typeof v !== 'string' || !ID.test(v)) throw new ErrorServicio('DATOS_INVALIDOS', 'Identificador no válido.');
  return v;
}

export async function accionCrearUsuario(d: DatosUsuario) {
  return ejecutar(() => crearUsuario(d));
}

export async function accionEditarUsuario(usuarioId: string, d: DatosUsuario) {
  return ejecutar(async () => editarUsuario(id(usuarioId), d));
}

export async function accionEstatusUsuario(usuarioId: string, activo: boolean) {
  return ejecutar(async () => cambiarEstatusUsuario(id(usuarioId), activo === true));
}

export async function accionGuardarSecciones(usuarioId: string, modulos: string[]) {
  return ejecutar(async () => guardarSecciones(id(usuarioId), modulos));
}

/** Guarda en una sola acción los módulos y/o las áreas visibles en Incidencias de un usuario. */
export async function accionGuardarAcceso(usuarioId: string, modulos: string[] | null, areas: string[] | null) {
  return ejecutar(async () => {
    const u = id(usuarioId);
    if (modulos) await guardarSecciones(u, modulos);
    if (areas) await guardarAreasIncidencias(u, areas);
  });
}

export async function accionCrearTipo(d: DatosTipoCompleto) {
  return ejecutar(() => crearTipoIncidencia(d));
}

export async function accionEditarTipo(codigo: string, d: Omit<DatosTipoCompleto, 'codigo'>) {
  return ejecutar(async () => editarTipoIncidencia(id(codigo), d));
}

export async function accionEliminarTipo(codigo: string) {
  return ejecutar(async () => eliminarTipoIncidencia(id(codigo)));
}

export async function accionGuardarAreaTipo(codigo: string, area: string | null) {
  return ejecutar(async () => guardarAreaTipo(id(codigo), area));
}

export async function accionSituacionesTipo(codigo: string, d: CambiosSituaciones) {
  return ejecutar(async () => cambiarSituacionesTipo(id(codigo), d));
}

export async function accionCrearEstado(d: DatosEstadoIncidencia) {
  return ejecutar(() => crearEstadoIncidencia(d));
}

export async function accionEditarEstado(estadoId: string, d: DatosEstadoIncidencia) {
  return ejecutar(async () => editarEstadoIncidencia(id(estadoId), d));
}

export async function accionEliminarEstado(estadoId: string) {
  return ejecutar(async () => eliminarEstadoIncidencia(id(estadoId)));
}

export async function accionCrearSituacion(d: DatosSituacion) {
  return ejecutar(() => crearSituacion(d));
}

export async function accionEditarSituacion(situacionId: string, d: DatosSituacion) {
  return ejecutar(async () => editarSituacion(id(situacionId), d));
}

export async function accionEliminarSituacion(situacionId: string) {
  return ejecutar(async () => eliminarSituacion(id(situacionId)));
}

export async function accionGuardarReglaTransferencia(codigo: string, d: DatosReglaTransferencia) {
  return ejecutar(async () => guardarReglaTransferencia(id(codigo), d));
}

/** Alta (plantillaId null) o edición. */
export async function accionGuardarPlantilla(plantillaId: string | null, d: DatosPlantilla) {
  return ejecutar(async () => guardarPlantillaReporte(plantillaId === null ? null : id(plantillaId), d));
}

export async function accionActivarPlantilla(plantillaId: string, activa: boolean) {
  return ejecutar(async () => activarPlantillaReporte(id(plantillaId), activa === true));
}

export async function accionEliminarPlantilla(plantillaId: string) {
  return ejecutar(async () => eliminarPlantillaReporte(id(plantillaId)));
}
