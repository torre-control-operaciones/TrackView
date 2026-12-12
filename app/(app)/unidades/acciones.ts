'use server';

import { revalidatePath } from 'next/cache';
import { redirect } from 'next/navigation';
import {
  ErrorServicio, crearUnidad, editarUnidad, vistaPreviaRemolque, vistaPreviaUnidad, type DatosUnidad, type VistaPreviaUnidad
} from '@/lib/services';

export interface EstadoFormUnidad {
  error: string | null;
  /** Marca de tiempo del último guardado correcto (la edición ocurre en un modal, sin redirigir). */
  guardado?: number;
}

function leer(form: FormData): DatosUnidad {
  const v = (k: string) => {
    const x = form.get(k);
    return typeof x === 'string' ? x : undefined;
  };
  return {
    eco: v('eco'),
    proveedor: v('proveedor'),
    marca: v('marca'),
    modelo: v('modelo'),
    noSerie: v('noSerie'),
    noMotor: v('noMotor'),
    placas: v('placas'),
    capacidad: v('capacidad'),
    estatus: v('estatus'),
    poliza: v('poliza'),
    tarjetaCirculacion: v('tarjetaCirculacion'),
    urlDocumentos: v('urlDocumentos')
  };
}

function mensaje(e: unknown): string {
  if (e instanceof ErrorServicio && e.codigo !== 'BASE_DE_DATOS') return e.message;
  console.error('[unidades]', e);
  return 'No se pudo guardar la unidad. Intenta de nuevo.';
}

export async function registrarUnidadAccion(_: EstadoFormUnidad, form: FormData): Promise<EstadoFormUnidad> {
  let eco: string;
  try {
    eco = (await crearUnidad(leer(form))).eco;
  } catch (e) {
    return { error: mensaje(e) };
  }
  revalidatePath('/unidades');
  // Ya no hay pantalla de ficha: se vuelve al listado con la unidad nueva filtrada.
  redirect(`/unidades?tipo=tractos&q=${encodeURIComponent(eco)}`);
}

export async function editarUnidadAccion(
  ecoActual: string,
  _: EstadoFormUnidad,
  form: FormData
): Promise<EstadoFormUnidad> {
  try {
    await editarUnidad(ecoActual, leer(form));
  } catch (e) {
    return { error: mensaje(e) };
  }
  revalidatePath('/unidades');
  return { error: null, guardado: Date.now() };
}

/** Foto y documentos (URLs firmadas) para el panel lateral del listado. */
export async function vistaPreviaUnidadAccion(
  eco: string,
  tipo: 'tracto' | 'remolque' = 'tracto'
): Promise<VistaPreviaUnidad | null> {
  if (typeof eco !== 'string' || !eco.trim() || eco.length > 40) return null;
  try {
    return tipo === 'remolque' ? await vistaPreviaRemolque(eco) : await vistaPreviaUnidad(eco);
  } catch (e) {
    console.error('[unidades] vista previa', e);
    return null;
  }
}
