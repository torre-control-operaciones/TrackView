import 'server-only';

import { cache } from 'react';
import { BUCKET_FOTOS, crearClienteFlota, urlFirmadaFlota } from '@/lib/supabase/flota';
import type { FilaAnalisis, FilaRemolque, FilaUnidad, FotoGaleria } from '@/lib/types/flota';
import type { Remolque, Unidad } from '@/lib/types/dominio';
import { claveEco, claveEmpleado, indexarUnico, normalizarNumeroEmpleado } from '@/lib/utils/claves';
import { ErrorServicio, TABLAS, col, leerTodo, sinIndefinidos, verificar } from './base';
import { requerirContexto, type Contexto } from './contexto';
import { aRemolque, aUnidad } from './mapeos';

export interface IndiceFlota {
  unidades: Unidad[];
  remolques: Remolque[];
  /** claveEco(ECO) -> unidad */
  unidadPorEco: Map<string, Unidad>;
  /** claveEco(ECO) -> remolque */
  remolquePorEco: Map<string, Remolque>;
  /** claveEmpleado(operador_no_empleado) -> unidad asignada */
  unidadPorOperador: Map<string, Unidad>;
}

/**
 * Catálogo completo de UNIDADES y REMOLQUES indexado para los cruces.
 * Se memoriza por petición (React cache). Valida la sesión antes de usar
 * service_role del proyecto Flota.
 */
export const cargarIndiceFlota = cache(async (): Promise<IndiceFlota> => {
  await requerirContexto();
  const flota = crearClienteFlota();
  const [filasU, filasR] = await Promise.all([
    leerTodo<FilaUnidad>(
      (a, b) => flota.from(TABLAS.unidades).select('*').order(col('ECO')).range(a, b),
      'Leer UNIDADES'
    ),
    leerTodo<FilaRemolque>(
      (a, b) => flota.from(TABLAS.remolques).select('*').order(col('ECO')).range(a, b),
      'Leer REMOLQUES'
    )
  ]);
  const unidades = filasU.map(aUnidad);
  const remolques = filasR.map(aRemolque);
  return {
    unidades,
    remolques,
    unidadPorEco: indexarUnico(unidades, (u) => u.clave),
    remolquePorEco: indexarUnico(remolques, (r) => r.clave),
    unidadPorOperador: indexarUnico(unidades, (u) => claveEmpleado(u.operadorNoEmpleado))
  };
});

/** Resuelve URLs firmadas de la foto principal y la galería. */
export async function conFotos(u: Unidad): Promise<Unidad> {
  const [principal, galeria] = await Promise.all([
    urlFirmadaFlota(BUCKET_FOTOS, u.urlImagen),
    Promise.all(u.fotosGaleria.map(async (g) => ({ ...g, url: await urlFirmadaFlota(BUCKET_FOTOS, g.ruta) })))
  ]);
  return { ...u, urlImagen: principal, fotosGaleria: galeria };
}

export interface FiltrosUnidades {
  busqueda?: string;
  estatus?: string;
  proveedor?: string;
}

function coincide(valor: string | null, busqueda: string) {
  return (valor ?? '').toUpperCase().includes(busqueda);
}

export async function listarUnidades(filtros: FiltrosUnidades = {}): Promise<Unidad[]> {
  await requerirContexto();
  const { unidades } = await cargarIndiceFlota();
  const q = filtros.busqueda?.trim().toUpperCase();
  return unidades.filter((u) =>
    (!filtros.estatus || (u.estatus ?? '').toLowerCase() === filtros.estatus.toLowerCase()) &&
    (!filtros.proveedor || u.proveedor === filtros.proveedor) &&
    (!q || coincide(u.eco, q) || coincide(u.placas, q) || coincide(u.proveedor, q) || u.clave.includes(claveEco(q)))
  );
}

export async function listarRemolques(filtros: Omit<FiltrosUnidades, 'estatus'> = {}): Promise<Remolque[]> {
  await requerirContexto();
  const { remolques } = await cargarIndiceFlota();
  const q = filtros.busqueda?.trim().toUpperCase();
  return remolques.filter((r) =>
    (!filtros.proveedor || r.proveedor === filtros.proveedor) &&
    (!q || coincide(r.eco, q) || coincide(r.placas, q) || coincide(r.proveedor, q))
  );
}

export async function obtenerUnidad(eco: string, firmarFotos = true): Promise<Unidad | null> {
  await requerirContexto();
  const u = (await cargarIndiceFlota()).unidadPorEco.get(claveEco(eco)) ?? null;
  return u && firmarFotos ? conFotos(u) : u;
}

export async function obtenerRemolque(eco: string): Promise<Remolque | null> {
  await requerirContexto();
  return (await cargarIndiceFlota()).remolquePorEco.get(claveEco(eco)) ?? null;
}

export interface CambiosUnidad {
  proveedor?: string | null;
  marca?: string | null;
  modelo?: string | null;
  placas?: string | null;
  poliza?: string | null;
  estatus?: string | null;
  capacidad?: string | null;
  operadorNoEmpleado?: string | null;
  urlImagen?: string | null;
  urlDocumentos?: string | null;
  fotosGaleria?: FotoGaleria[];
}

/** Edita una unidad por su ECO (requiere permiso de edición). */
export async function actualizarUnidad(eco: string, cambios: CambiosUnidad): Promise<Unidad> {
  const ctx = await requerirContexto('editar');
  const actual = (await cargarIndiceFlota()).unidadPorEco.get(claveEco(eco));
  if (!actual) throw new ErrorServicio('NO_ENCONTRADO', `No existe la unidad ${eco}.`);

  const fila = sinIndefinidos({
    PROVEEDOR: cambios.proveedor,
    MARCA: cambios.marca,
    MODELO: cambios.modelo,
    PLACAS: cambios.placas,
    POLIZA: cambios.poliza,
    Estatus: cambios.estatus,
    capacidad: cambios.capacidad,
    operador_no_empleado: cambios.operadorNoEmpleado === undefined
      ? undefined
      : (normalizarNumeroEmpleado(cambios.operadorNoEmpleado) || null),
    'URL IMAGEN': cambios.urlImagen,
    'URL DOCUMENTOS': cambios.urlDocumentos,
    fotos_galeria: cambios.fotosGaleria
  });

  const data = verificar(
    await ctx.flota.from(TABLAS.unidades).update(fila).eq('id', actual.id).select('*').single(),
    `Actualizar unidad ${eco}`
  );
  return aUnidad(data as FilaUnidad);
}

export type TablaAnalisis = 'ESTADIAS' | 'VELOCIDADES' | 'CAMARAS';

/** Lectura directa (solo lectura) para Análisis e IA. */
export async function leerTablaAnalisis(tabla: TablaAnalisis, maximo = 20_000): Promise<FilaAnalisis[]> {
  const ctx: Contexto = await requerirContexto();
  return leerTodo<FilaAnalisis>(
    (a, b) => ctx.flota.from(tabla).select('*').range(a, b),
    `Leer ${tabla}`,
    1000,
    maximo
  );
}
