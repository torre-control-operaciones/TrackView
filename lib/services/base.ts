import type { PostgrestError } from '@supabase/supabase-js';

/** Nombres exactos de las tablas en cada proyecto. */
export const TABLAS = {
  // supabaseOperacion
  incidencias: 'INCIDENCIAS',
  seguimientos: 'SEGUIMIENTOS',
  avances: 'incidencia_avances',
  material: 'MATERIAL',
  operadores: 'OPERADORES',
  perfiles: 'PERFILES',
  catOpciones: 'cat_opciones',
  catTiposIncidencia: 'cat_tipos_incidencia',
  viajes: 'viajes',
  bitacora: 'bitacora_eventos',
  entregasTurno: 'entregas_turno',
  auditoria: 'auditoria_eventos',
  plantillasReporte: 'plantillas_reporte',
  // supabaseFlotaStorage
  unidades: 'UNIDADES',
  remolques: 'REMOLQUES',
  estadias: 'ESTADIAS',
  velocidades: 'VELOCIDADES',
  camaras: 'CAMARAS'
} as const;

/**
 * Identificador para filtros/orden de PostgREST. Los nombres con mayúsculas,
 * espacios, acentos, puntos o signos (p. ej. "NO. EMPLEADO", "¿OP CONTESTO?")
 * se envían entre comillas dobles; sin ellas PostgREST interpreta el punto
 * como relación embebida.
 */
export function col(nombre: string): string {
  return /^[a-z_][a-z0-9_]*$/.test(nombre) ? nombre : `"${nombre.replace(/"/g, '""')}"`;
}

export type CodigoError =
  | 'NO_AUTENTICADO'
  | 'SIN_PERMISO'
  | 'NO_ENCONTRADO'
  | 'DATOS_INVALIDOS'
  | 'BASE_DE_DATOS';

export class ErrorServicio extends Error {
  constructor(
    public readonly codigo: CodigoError,
    mensaje: string,
    public readonly detalle?: unknown
  ) {
    super(mensaje);
    this.name = 'ErrorServicio';
  }
}

/** Convierte un error de PostgREST en ErrorServicio con contexto. */
export function verificar<T>(
  resultado: { data: T; error: PostgrestError | null },
  contexto: string
): T {
  if (resultado.error) {
    throw new ErrorServicio(
      'BASE_DE_DATOS',
      `${contexto}: ${resultado.error.message}`,
      { code: resultado.error.code, hint: resultado.error.hint }
    );
  }
  return resultado.data;
}

type Pagina<T> = PromiseLike<{ data: T[] | null; error: PostgrestError | null }>;

/** Lee todas las filas superando el límite de 1000 filas por petición de PostgREST. */
export async function leerTodo<T>(
  consulta: (desde: number, hasta: number) => Pagina<T>,
  contexto: string,
  tamano = 1000,
  maximo = 50_000
): Promise<T[]> {
  const salida: T[] = [];
  for (let desde = 0; desde < maximo; desde += tamano) {
    const { data, error } = await consulta(desde, Math.min(desde + tamano, maximo) - 1);
    if (error) throw new ErrorServicio('BASE_DE_DATOS', `${contexto}: ${error.message}`, error);
    const filas = data ?? [];
    salida.push(...filas);
    if (filas.length < tamano) break;
  }
  return salida;
}

/** Texto limpio o null. */
export function texto(valor: unknown): string | null {
  if (valor === null || valor === undefined) return null;
  const t = String(valor).trim();
  return t ? t : null;
}

/** Elimina llaves con undefined para no sobrescribir columnas en un UPDATE parcial. */
export function sinIndefinidos<T extends Record<string, unknown>>(obj: T): Partial<T> {
  return Object.fromEntries(Object.entries(obj).filter(([, v]) => v !== undefined)) as Partial<T>;
}
