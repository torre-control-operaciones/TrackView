/**
 * Alta rápida e importación de OPERADORES: normalización de nombre y número
 * de empleado y reconocimiento de columnas del archivo. Funciones puras
 * (se usan en el cliente para leer el archivo y en el servidor para validar).
 */
import { claveEmpleado, normalizarNumeroEmpleado } from './claves';
import { formatearNombreOperador } from './nombres';

/** Nombre a guardar en OPERADORES."OPERADOR": mayúsculas, sin comas ni espacios de más. */
export function limpiarNombreOperador(nombre: unknown): string {
  return (formatearNombreOperador(String(nombre ?? '')) ?? '').toUpperCase();
}

/** Llave de comparación del nombre: además sin acentos ("Peña, José" = "PENA JOSE"). */
export function claveNombreOperador(nombre: unknown): string {
  return limpiarNombreOperador(nombre).normalize('NFD').replace(/[\u0300-\u036f]/g, '');
}

/** "NO. EMPLEADO" es entero en la base: '' -> null; no numérico -> undefined (inválido). */
export function numeroEmpleadoValido(valor: unknown): number | null | undefined {
  const v = normalizarNumeroEmpleado(valor);
  if (!v) return null;
  if (!/^\d{1,9}$/.test(v)) return undefined;
  return Number(claveEmpleado(v));
}

/** Columnas opcionales de OPERADORES que se aceptan en el archivo. */
export type ColumnaOperador =
  | 'NO. EMPLEADO' | 'OPERADOR' | 'TEL' | 'FECHA DE INGRESO SODISA' | 'FECHA DE NACIMIENTO' | 'EDAD'
  | 'LICENCIA FEDERAL' | 'VIGENCIA DE LA LICENCIA' | 'NSS' | 'CONTACTO DE EMERGENCIA' | 'PARENTESCO' | 'TELEFONO';

const SINONIMOS: Record<string, ColumnaOperador> = {
  NOEMPLEADO: 'NO. EMPLEADO', EMPLEADO: 'NO. EMPLEADO', NUMEMPLEADO: 'NO. EMPLEADO', NUMERODEEMPLEADO: 'NO. EMPLEADO',
  NUMEROEMPLEADO: 'NO. EMPLEADO', NODEEMPLEADO: 'NO. EMPLEADO', NOEMP: 'NO. EMPLEADO',
  OPERADOR: 'OPERADOR', NOMBRE: 'OPERADOR', NOMBREDELOPERADOR: 'OPERADOR', NOMBRECOMPLETO: 'OPERADOR',
  TEL: 'TEL', TELEFONO: 'TEL', CELULAR: 'TEL', TELEFONODELOPERADOR: 'TEL',
  FECHADEINGRESO: 'FECHA DE INGRESO SODISA', FECHADEINGRESOSODISA: 'FECHA DE INGRESO SODISA', INGRESO: 'FECHA DE INGRESO SODISA',
  FECHADENACIMIENTO: 'FECHA DE NACIMIENTO', EDAD: 'EDAD',
  LICENCIA: 'LICENCIA FEDERAL', LICENCIAFEDERAL: 'LICENCIA FEDERAL',
  VIGENCIA: 'VIGENCIA DE LA LICENCIA', VIGENCIADELALICENCIA: 'VIGENCIA DE LA LICENCIA', VIGENCIALICENCIA: 'VIGENCIA DE LA LICENCIA',
  NSS: 'NSS', CONTACTODEEMERGENCIA: 'CONTACTO DE EMERGENCIA', PARENTESCO: 'PARENTESCO',
  TELEFONODEEMERGENCIA: 'TELEFONO', TELEFONOEMERGENCIA: 'TELEFONO'
};

/** Encabezado del archivo -> columna de OPERADORES (null si no se reconoce). */
export function columnaDe(encabezado: string): ColumnaOperador | null {
  const k = encabezado.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toUpperCase().replace(/[^A-Z0-9]/g, '');
  return SINONIMOS[k] ?? null;
}

/** Fila del archivo con las columnas reconocidas (texto tal cual). */
export type FilaArchivoOperador = Partial<Record<ColumnaOperador, string>>;

/** Celda -> texto; fechas de Excel como yyyy-mm-dd (fecha local, como se ve en la hoja). */
function textoCelda(valor: unknown): string {
  if (valor instanceof Date) {
    if (Number.isNaN(valor.getTime())) return '';
    const p = (n: number) => String(n).padStart(2, '0');
    return `${valor.getFullYear()}-${p(valor.getMonth() + 1)}-${p(valor.getDate())}`;
  }
  return String(valor ?? '').trim();
}

/** Filas crudas (encabezado -> valor) -> filas con columnas de OPERADORES; omite filas vacías. */
export function mapearFilasArchivo(filas: Record<string, unknown>[]): FilaArchivoOperador[] {
  return filas.map((f) => {
    const r: FilaArchivoOperador = {};
    for (const [enc, valor] of Object.entries(f)) {
      const c = columnaDe(enc);
      const v = textoCelda(valor);
      if (c && v && !r[c]) r[c] = v;
    }
    return r;
  }).filter((r) => Object.keys(r).length);
}

/** Operador en base que no apareció en el archivo (reporte descargable). */
export interface OperadorAusente {
  noEmpleado: string;
  operador: string;
  estatus: string;
  fechaIngreso: string | null;
}

export interface ResumenImportacion {
  agregados: number;
  omitidos: { fila: number; operador: string; noEmpleado: string; motivo: string }[];
  ausentes: OperadorAusente[];
}
