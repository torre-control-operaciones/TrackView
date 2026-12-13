import 'server-only';

import { cache } from 'react';
import { BUCKET_FOTOS, crearClienteFlota, urlFirmadaFlota } from '@/lib/supabase/flota';
import type { FilaAnalisis, FilaRemolque, FilaUnidad, FotoGaleria } from '@/lib/types/flota';
import type { Remolque, Unidad } from '@/lib/types/dominio';
import { claveEco, claveEmpleado, indexarUnico, normalizarNumeroEmpleado } from '@/lib/utils/claves';
import { ErrorServicio, TABLAS, col, leerTodo, sinIndefinidos, verificar } from './base';
import { requerirContexto, type Contexto } from './contexto';
import { aRemolque, aUnidad } from './mapeos';
import { CACHE, TTL_CORTO_MS, TTL_LARGO_MS, enCache, invalidarCache } from './cache';
import { registrarCambio } from './auditoria.service';
import { camposCambiados } from './auditoria-formato';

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
 * Se memoriza por petición (React cache) y entre peticiones (caché en memoria
 * de 2 min con revalidación en segundo plano; se invalida al editar unidades).
 * Valida la sesión antes de usar service_role del proyecto Flota.
 */
export const cargarIndiceFlota = cache(async (): Promise<IndiceFlota> => {
  await requerirContexto();
  return enCache(CACHE.indiceFlota, leerIndiceFlota, TTL_CORTO_MS);
});

async function leerIndiceFlota(): Promise<IndiceFlota> {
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
}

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
  const campos = camposCambiados(null, fila as Record<string, unknown>);
  await registrarCambio('unidad_editada', `Edición de la unidad ${actual.eco}${campos.length ? ` — ${campos.join(', ')}` : ''}`, {
    tabla: TABLAS.unidades, registroId: actual.eco, datos: { eco: actual.eco, campos }
  });
  invalidarCache(CACHE.indiceFlota);
  return aUnidad(data as FilaUnidad);
}

export type TablaAnalisis = 'ESTADIAS' | 'VELOCIDADES' | 'CAMARAS';

/** Igual que analisis.service › claveColumna (sin acentos, minúsculas, solo letras/números/%). */
const claveColumna = (s: string) =>
  s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9%]/g, '');

/**
 * Columnas que leen Análisis, Ficha 360 e IA en ESTADIAS / VELOCIDADES / CAMARAS
 * (con sus variantes de nombre; ver los `campo(...)` de los servicios).
 * Las columnas semanales "Visibilidad Sxx" de CAMARAS se agregan por patrón.
 */
const COLUMNAS_ANALISIS = new Set([
  'id', 'Fecha', 'fecha', 'Fecha Inicio', 'fecha_inicio', 'fecha_hora',
  'Operador', 'operador', 'Conductor', 'Conductor principal', 'conductor_principal',
  'NO. EMPLEADO', 'No Empleado', 'no_empleado', 'Numero de empleado', 'operador_no_empleado',
  'Unidad', 'unidad', 'unidad_eco', 'ECO', 'Eco', 'Economico', 'Vehiculo', 'Nombre',
  'Latitud', 'latitud', 'lat', 'Longitud', 'longitud', 'lng', 'lon',
  'Estado', 'estado', 'Entidad', 'estatus',
  'Velocidad', 'velocidad_max', 'Velocidad maxima', 'Velocidad Máxima',
  'Sitio', 'sitio', 'Lugar', 'lugar', 'Ubicacion', 'Ubicación', 'Tramo', 'Geocerca', 'Direccion', 'Dirección', 'Zona',
  'Tipo de Zona', 'tipo_zona',
  'Duracion', 'Duracion (h:mm)', 'Duracion (min)', 'duracion_min',
  'Distancia al sitio', 'Distancia al sitio (m)', 'distancia_sitio_m',
  'Total', 'Autorizadas', 'No Autorizadas', 'no_autorizadas', '% Autorizadas', 'pct_autorizadas',
  '% No Autorizadas', 'pct_no_autorizadas'
].map(claveColumna));
const RE_VISIBILIDAD = /^visibilidad\s*s(?:em(?:ana)?)?\.?\s*\d{1,2}$/i;

/**
 * Lista de columnas reales a pedir (en lugar de `select('*')`): se lee una
 * fila de muestra y se conservan solo las que usa la aplicación. Si la tabla
 * está vacía o la muestra falla se usa '*' como respaldo.
 */
async function columnasAnalisis(ctx: Contexto, tabla: TablaAnalisis): Promise<{ columnas: string; conId: boolean }> {
  const { data, error } = await ctx.flota.from(tabla).select('*').limit(1);
  const muestra = (data?.[0] ?? null) as Record<string, unknown> | null;
  if (error || !muestra) return { columnas: '*', conId: false };
  const claves = Object.keys(muestra);
  const elegidas = claves.filter((k) =>
    COLUMNAS_ANALISIS.has(claveColumna(k)) ||
    (tabla === 'CAMARAS' && RE_VISIBILIDAD.test(k.normalize('NFD').replace(/[\u0300-\u036f]/g, '').trim()))
  );
  return { columnas: elegidas.length ? elegidas.map(col).join(',') : '*', conId: claves.includes('id') };
}

const TAMANO_PAGINA = 1000;
const PAGINAS_EN_PARALELO = 5;

/**
 * Lectura (solo lectura) para Análisis, Ficha 360 e IA. VELOCIDADES
 * (20 000+ filas) y ESTADIAS (6 700+) se descargan una sola vez, solo con las
 * columnas necesarias y con varias páginas en paralelo, y se guardan 3 min en
 * memoria del servidor: cambiar de pestaña, de filtro o de vista no vuelve a
 * descargar la tabla.
 */
export async function leerTablaAnalisis(tabla: TablaAnalisis, maximo = 60_000): Promise<FilaAnalisis[]> {
  const ctx: Contexto = await requerirContexto();
  return enCache(`${CACHE.analisisFlota}${tabla}:${maximo}`, async () => {
    const { columnas, conId } = await columnasAnalisis(ctx, tabla);
    const pagina = (a: number, b: number) => {
      const q = ctx.flota.from(tabla).select(columnas);
      // Orden estable para que la paginación por rangos no repita ni omita filas.
      return (conId ? q.order('id') : q).range(a, b).returns<FilaAnalisis[]>();
    };
    if (!conId) return leerTodo<FilaAnalisis>(pagina, `Leer ${tabla}`, TAMANO_PAGINA, maximo);

    const { count, error } = await ctx.flota.from(tabla).select('id', { count: 'exact', head: true });
    if (error || count === null) return leerTodo<FilaAnalisis>(pagina, `Leer ${tabla}`, TAMANO_PAGINA, maximo);
    const total = Math.min(count, maximo);
    const inicios = Array.from({ length: Math.ceil(total / TAMANO_PAGINA) }, (_, i) => i * TAMANO_PAGINA);
    const paginas: FilaAnalisis[][] = new Array(inicios.length);
    for (let i = 0; i < inicios.length; i += PAGINAS_EN_PARALELO) {
      await Promise.all(inicios.slice(i, i + PAGINAS_EN_PARALELO).map(async (desde, j) => {
        const r = await pagina(desde, Math.min(desde + TAMANO_PAGINA, total) - 1);
        if (r.error) throw new ErrorServicio('BASE_DE_DATOS', `Leer ${tabla}: ${r.error.message}`, r.error);
        paginas[i + j] = r.data ?? [];
      }));
    }
    return paginas.flat();
  }, TTL_LARGO_MS);
}
