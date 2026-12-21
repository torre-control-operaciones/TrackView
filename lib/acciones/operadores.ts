'use server';

import { revalidatePath } from 'next/cache';
import { ErrorServicio, crearOperador, importarOperadores } from '@/lib/services';
import type { FilaArchivoOperador, ResumenImportacion } from '@/lib/utils/operadores-import';

/**
 * Acciones de servidor de "Nuevo operador / Importar archivo" (Bitácoras).
 * Permisos y validación de duplicados: lib/services/operadores.service.ts.
 */

type Resultado<T = undefined> = { ok: true; datos: T } | { ok: false; error: string };

function mensajeDe(error: unknown): string {
  if (error instanceof ErrorServicio) {
    if (error.codigo === 'BASE_DE_DATOS') {
      console.error('[operadores]', error.message, error.detalle);
      return 'No se pudo guardar en la base de datos. Intenta de nuevo.';
    }
    return error.message;
  }
  console.error('[operadores] Error inesperado:', error);
  return 'Ocurrió un error inesperado. Intenta de nuevo.';
}

async function ejecutar<T>(fn: () => Promise<T>): Promise<Resultado<T>> {
  try {
    const datos = await fn();
    revalidatePath('/', 'layout');
    return { ok: true, datos };
  } catch (error) {
    return { ok: false, error: mensajeDe(error) };
  }
}

export async function registrarOperadorAccion(nombre: unknown, noEmpleado: unknown): Promise<Resultado> {
  return ejecutar(async () => {
    if (typeof nombre !== 'string' || (noEmpleado != null && typeof noEmpleado !== 'string')) {
      throw new ErrorServicio('DATOS_INVALIDOS', 'Datos del operador no válidos.');
    }
    await crearOperador({ nombre, noEmpleado: noEmpleado as string | null });
    return undefined;
  });
}

export async function importarOperadoresAccion(filas: unknown): Promise<Resultado<ResumenImportacion>> {
  return ejecutar(async () => {
    if (!Array.isArray(filas) || filas.some((f) => !f || typeof f !== 'object' || Array.isArray(f))) {
      throw new ErrorServicio('DATOS_INVALIDOS', 'El archivo no tiene un formato válido.');
    }
    // Solo texto: el cliente ya mapeó los encabezados a columnas de OPERADORES.
    const limpias = (filas as Record<string, unknown>[]).map((f) => Object.fromEntries(
      Object.entries(f).filter(([, v]) => typeof v === 'string').map(([k, v]) => [k, (v as string).slice(0, 300)])
    ) as FilaArchivoOperador);
    return importarOperadores(limpias);
  });
}
