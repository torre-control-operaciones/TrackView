import type { SupabaseClient } from '@supabase/supabase-js';
import {
  getSupabaseIncidencias, getSupabaseKPI, supabaseConfigurado
} from './auth';
import {
  demoCamaras, demoIncidencias, demoOperadores, demoSeguimientos, demoUnidades,
  demoVelocidades
} from './demoData';
import { AREAS_ESCALAMIENTO, ESTATUS_FINAL_VALORES, TODAS_LAS_SECCIONES } from './types';
import type {
  Camara, DatosUnidad, Estadia, EstatusPrestamo, EventoVelocidad, Incidencia, NuevoSeguimiento,
  Operador, Perfil, PrestamoMaterial, Rol, Scorecard90, Seguimiento, Semaforo,
  TipoIncidencia, Unidad
} from './types';
import {
  claveOperador, indexarOperadores, resolverOperadorIncidencia
} from './vinculacion';
import type { ResultadoVinculacion, VinculacionIncidencia } from './vinculacion';

/**
 * Capa de datos. Las pantallas SOLO usan esta interfaz.
 *
 * Proyecto KPI:        Camaras, Estadias, Unidades y Velocidades.
 * Proyecto Incidencias: Operadores, Manivelas, Incidencias, perfiles,
 *                       seguimientos y cat_tipos_incidencia.
 *
 * Modo demostración cuando no están las variables NEXT_PUBLIC_* de los dos
 * proyectos de Supabase.
 */

export type Fila = Record<string, unknown>;
export interface TablaCSV { nombre: string; filas: Fila[] }
export interface ResultadoImportacion {
  insertados: number;
  ignorados: number;
  /** Filas existentes que sí tenían cambios y se actualizaron. */
  actualizados?: number;
}

/** Tablas que se pueden cargar directo desde la app con un CSV. */
export type TablaCarga = 'Incidencias' | 'Estadias' | 'Unidades' | 'Remolques' | 'Camaras' | 'Velocidades';
export type TablaImportable = TablaCarga;

const SEMANAS_CAMARAS = Array.from({ length: 9 }, (_, i) => 'Visibilidad S' + (40 + i));

/** Columnas reales de las tablas de la app (se comparan sin acentos ni mayúsculas). */
const COLUMNAS_IMP: Record<TablaCarga, string[]> = {
  Incidencias: [
    'OPERADOR', 'NO. EMPLEADO', 'FECHA', 'HORA', 'INCIDENCIA', 'UNIDAD',
    'REMOLQUE 1', 'REMOLQUE 2', 'UBICACION', 'COORDENADAS', 'TIPO DE CONTACTO',
    '¿OP CONTESTO?', 'QUIEN DETECTA', 'COMENTARIOS', 'NO. DE SINIESTRO', 'AJUSTADOR',
    'RESPONSABILIDAD', 'CARGO A CUENTA DE', 'estatus',
    'area_escalamiento', 'escalada_en', 'atendida_en', 'estatus_final'
  ],
  Estadias: [
    'Unidad', 'Operador', 'Estado', 'Latitud', 'Longitud',
    'Fecha Inicio', 'Hora Inicio', 'Fecha Fin', 'Hora Fin',
    'Duracion (h:mm)', 'Duracion (min)', '% Autorizadas', '% No Autorizadas'
  ],
  Unidades: [
    'ECO', 'PROVEEDOR', 'MARCA', 'MODELO', 'PLACAS', 'POLIZA',
    'No. DE SERIE', 'No. MOTOR', 'T.P', 'Estatus', 'URL IMAGEN', 'URL DOCUMENTOS'
  ],
  Remolques: [
    'ECO', 'PROVEEDOR', 'MARCA', 'MODELO', 'PLACAS', 'POLIZA',
    'No. DE SERIE', 'No. MOTOR', 'T.P', 'Estatus', 'URL IMAGEN', 'URL DOCUMENTOS'
  ],
  Camaras: ['Unidad', 'Conductor principal', ...SEMANAS_CAMARAS],
  Velocidades: ['Fecha', 'Hora', 'Operador', 'Unidad', 'Velocidad', 'Latitud', 'Longitud']
};

/** Datos que se capturan desde el modal de incidencias de Bitácoras. */
export interface DatosNuevaIncidencia {
  id_operador: string;
  operador: string;
  no_empleado?: string;
  unidad: string;
  remolque_1?: string;
  remolque_2?: string;
  fecha: string;
  hora?: string;
  tipo: string;
  ubicacion?: string;
  coordenadas?: string;
  lat: number;
  lng: number;
  tipo_contacto?: string;
  contesto?: string;
  quien_detecta?: string;
  comentarios?: string;
  no_siniestro?: string;
  ajustador?: string;
  corredor?: string;
  region?: string;
  responsabilidad?: string;
  genera_costo?: string;
}

/** Datos del préstamo de material (8 campos operativos de Manivelas). */
export interface DatosPrestamo {
  operador: string;
  no_empleado: string;
  fecha_prestamo: string;
  condiciones_prestamo: string;
  fecha_entrega: string;
  condiciones_entrega: string;
  estatus: EstatusPrestamo;
  comentario: string;
}

export interface DatosPerfil {
  id?: string;
  nombre: string;
  usuario?: string;
  email?: string;
  rol: Rol;
  region: string;
  regiones?: string[];
  /** Apartados visibles para el usuario. */
  secciones?: string[];
  activo: boolean;
  puede_editar: boolean;
  puede_respaldar: boolean;
  puede_administrar: boolean;
}

/** Datos opcionales que se guardan al cerrar una incidencia. */
export interface DatosCierreIncidencia {
  area_escalamiento?: string;
  estatus_final?: string;
  no_siniestro?: string;
  ajustador?: string;
  genera_costo?: string;
}

/** Catálogos editables desde Usuarios y permisos. */
export type CatalogoOpciones = 'areas_escalamiento' | 'estatus_final';

export function opcionesCatalogoPorDefecto(catalogo: CatalogoOpciones): string[] {
  return catalogo === 'areas_escalamiento'
    ? [...AREAS_ESCALAMIENTO]
    : [...ESTATUS_FINAL_VALORES];
}

export type TablaUnidad = 'Unidades' | 'Remolques';

export interface DataService {
  getPerfiles(): Promise<Perfil[]>;
  getOperadores(): Promise<Operador[]>;
  getUnidades(): Promise<Unidad[]>;
  getRemolques(): Promise<Unidad[]>;
  getIncidencias(desde?: string, hasta?: string): Promise<Incidencia[]>;
  getSeguimientos(idIncidencia?: string): Promise<Seguimiento[]>;
  getEstadias(): Promise<Estadia[]>;
  getCamaras(): Promise<Camara[]>;
  getVelocidades(): Promise<EventoVelocidad[]>;
  getTiposIncidencia(): Promise<TipoIncidencia[]>;
  getScorecard(idOperador: string): Promise<Scorecard90 | null>;
  crearOperador(datos: { id: string; nombre: string }): Promise<Operador>;
  actualizarOperador(id: string, datos: { telefono: string; contacto: string; parentesco: string }): Promise<void>;
  getPrestamos(idOperador: string): Promise<PrestamoMaterial[]>;
  crearPrestamo(datos: DatosPrestamo): Promise<void>;
  crearIncidencia(datos: DatosNuevaIncidencia): Promise<Incidencia>;
  guardarSeguimiento(s: NuevoSeguimiento): Promise<Seguimiento>;
  cerrarIncidencia(id: string, causa: string, accion: string, validacion: string, extra?: DatosCierreIncidencia): Promise<void>;
  marcarAtendida(id: string): Promise<void>;
  actualizarEstatusFinalEscalamiento(id: string, estatus: string): Promise<void>;
  actualizarSiniestroIncidencia(id: string, datos: { no_siniestro?: string; ajustador?: string }): Promise<void>;
  vincularIncidencias(actualizaciones: VinculacionIncidencia[]): Promise<ResultadoVinculacion>;
  guardarFotoUnidad(id: string, dataUrl: string, tabla?: TablaUnidad): Promise<void>;
  guardarUnidad(datos: DatosUnidad, tabla?: TablaUnidad): Promise<void>;
  guardarTipoIncidencia(tipo: TipoIncidencia, original?: string): Promise<void>;
  eliminarTipoIncidencia(codigo: string): Promise<void>;
  getOpcionesCatalogo(catalogo: CatalogoOpciones): Promise<string[]>;
  guardarOpcionCatalogo(catalogo: CatalogoOpciones, valor: string, original?: string): Promise<void>;
  eliminarOpcionCatalogo(catalogo: CatalogoOpciones, valor: string): Promise<void>;
  crearPerfil(datos: DatosPerfil & { id: string }): Promise<void>;
  actualizarPerfil(id: string, datos: Partial<DatosPerfil>): Promise<void>;
  eliminarPerfil(id: string): Promise<void>;
  exportarTablas(): Promise<TablaCSV[]>;
  importarCarga(tabla: TablaCarga, texto: string): Promise<ResultadoImportacion>;
  ultimoRespaldo(): Promise<string | null>;
  registrarRespaldo(): Promise<string>;
}

const LATENCIA_MS = 4000;
const RESPALDO_KEY = 'sp_ultimo_respaldo';

export const TIPOS_FORMULARIO = [
  'Percance', 'Robo consumado', 'Robo parcial', 'Robo Frustrado',
  'Cristalazo', 'Volcadura', 'Vandalismo'
];

async function medir<T>(accion: string, fn: () => Promise<T>): Promise<T> {
  const inicio = Date.now();
  try {
    return await fn();
  } finally {
    const ms = Date.now() - inicio;
    if (ms > LATENCIA_MS && typeof window !== 'undefined') {
      window.dispatchEvent(new CustomEvent('sp-latencia', { detail: { accion, ms } }));
    }
  }
}

function leerRespaldo(): string | null {
  if (typeof window === 'undefined') return null;
  return window.localStorage.getItem(RESPALDO_KEY);
}

function escribirRespaldo(): string {
  const iso = new Date().toISOString();
  if (typeof window !== 'undefined') window.localStorage.setItem(RESPALDO_KEY, iso);
  return iso;
}

/** Evento que avisa a las pantallas cuando una captura cambió los datos. */
export const DATOS_CAMBIADOS = 'sp-datos-cambiados';

function notificarDatos(tabla: string) {
  if (typeof window !== 'undefined') {
    window.dispatchEvent(new CustomEvent(DATOS_CAMBIADOS, { detail: { tabla } }));
  }
}

async function mutar<T>(accion: string, tabla: string, fn: () => Promise<T>): Promise<T> {
  const resultado = await medir(accion, fn);
  notificarDatos(tabla);
  return resultado;
}

/** Divide un CSV en filas crudas. Detecta coma, punto y coma o tabulador y respeta comillas. */
export function leerFilasCSV(texto: string): string[][] {
  const limpio = texto.replace(/^\uFEFF/, '');
  const filas: string[][] = [];
  let fila: string[] = [];
  let campo = '';
  let enComillas = false;

  const primeraLinea = limpio.split(/\r?\n/, 1)[0] || '';
  let comas = 0;
  let puntoYComa = 0;
  let tabs = 0;
  let dentroComillas = false;
  for (const ch of primeraLinea) {
    if (ch === '"') dentroComillas = !dentroComillas;
    else if (!dentroComillas) {
      if (ch === ',') comas += 1;
      else if (ch === ';') puntoYComa += 1;
      else if (ch === '\t') tabs += 1;
    }
  }
  const delim = puntoYComa > comas && puntoYComa >= tabs ? ';'
    : tabs > comas && tabs > puntoYComa ? '\t'
      : ',';

  for (let i = 0; i < limpio.length; i += 1) {
    const ch = limpio[i];
    if (enComillas) {
      if (ch === '"') {
        if (limpio[i + 1] === '"') { campo += '"'; i += 1; }
        else enComillas = false;
      } else campo += ch;
    } else if (ch === '"') {
      enComillas = true;
    } else if (ch === delim) {
      fila.push(campo); campo = '';
    } else if (ch === '\n') {
      fila.push(campo); filas.push(fila); fila = []; campo = '';
    } else if (ch !== '\r') {
      campo += ch;
    }
  }
  if (campo.length > 0 || fila.length > 0) { fila.push(campo); filas.push(fila); }
  return filas;
}

/** Parser CSV propio: respeta comillas, comas internas y saltos de línea. */
export function parsearCSV(texto: string): Fila[] {
  const [cabecera, ...resto] = leerFilasCSV(texto);
  if (!cabecera) return [];
  const norm = (h: string) => h.trim().toLowerCase().replace(/\s+/g, '_');
  return resto
    .filter((r) => r.some((v) => String(v).trim() !== ''))
    .map((r) => {
      const out: Fila = {};
      cabecera.forEach((h, i) => { out[norm(h)] = r[i] ?? ''; });
      return out;
    });
}

/** Normaliza encabezados para comparar columnas reales sin acentos ni mayúsculas. */
function claveColumna(s: string) {
  return s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase()
    .replace(/[–—]/g, '-').replace(/\s+/g, ' ').trim();
}

/** Encabezados anteriores que se siguen aceptando sin crear tablas nuevas. */
const ALIAS_COLUMNAS: Record<string, string> = {
  '¿contesto?': '¿OP CONTESTO?',
  'op contesto': '¿OP CONTESTO?',
  'op. contesto': '¿OP CONTESTO?',
  'quien detecta': 'QUIEN DETECTA',
  'quien reporta': 'QUIEN DETECTA',
  'reporta': 'QUIEN DETECTA',
  'reportante': 'QUIEN DETECTA',
  'genera costo': 'CARGO A CUENTA DE',
  'id eco': 'ECO',
  'no empleado': 'NO. EMPLEADO',
  'numero empleado': 'NO. EMPLEADO',
  'no. de empleado': 'NO. EMPLEADO',
  'url de imagen': 'URL IMAGEN',
  'foto': 'URL IMAGEN',
  'operador principal': 'Operador',
  'conductor': 'Conductor principal'
};

/** Convierte un CSV en filas con los nombres exactos de columnas de la tabla destino. */
function prepararFilasImportacion(tabla: TablaCarga, texto: string): Fila[] {
  const [cabecera, ...resto] = leerFilasCSV(texto);
  if (!cabecera) return [];
  const columnas = COLUMNAS_IMP[tabla];
  const destinos = cabecera.map((h) => {
    const clave = claveColumna(h);
    const directa = columnas.find((c) => claveColumna(c) === clave);
    if (directa) return directa;
    const alias = ALIAS_COLUMNAS[clave];
    if (alias && columnas.includes(alias)) return alias;
    const semana = clave.match(/^visibilidad\s+s(\d+)/);
    if (semana) {
      const canonica = 'Visibilidad S' + semana[1];
      if (columnas.includes(canonica)) return canonica;
    }
    return '';
  });
  return resto
    .filter((r) => r.some((v) => String(v).trim() !== ''))
    .map((r) => {
      const out: Fila = {};
      destinos.forEach((col, i) => {
        if (col) out[col] = r[i] ?? '';
      });
      return out;
    });
}

/** Columnas que identifican una fila de negocio (sin id ni auditoría). */
const CLAVES_IMPORTACION: Record<TablaCarga, string[]> = {
  Incidencias: [
    'OPERADOR', 'NO. EMPLEADO', 'FECHA', 'HORA', 'INCIDENCIA', 'UNIDAD',
    'UBICACION', 'COORDENADAS'
  ],
  Estadias: ['Unidad', 'Operador', 'Fecha Inicio', 'Hora Inicio', 'Fecha Fin', 'Hora Fin'],
  Unidades: ['ECO'],
  Remolques: ['ECO'],
  Camaras: ['Unidad'],
  Velocidades: ['Fecha', 'Hora', 'Operador', 'Unidad', 'Velocidad', 'Latitud', 'Longitud']
};

/** Clave estable para comparar filas sin distinguir mayúsculas, acentos ni espacios. */
function claveFila(fila: Fila, columnas: string[]): string {
  return columnas.map((c) => claveColumna(valorTexto(fila[c]))).join('|');
}

/** Normaliza fechas, horas y estatus antes de comparar o guardar. */
function normalizarFilaCarga(tabla: TablaCarga, fila: Fila): Fila {
  const out: Fila = { ...fila };
  if (tabla === 'Incidencias') {
    if (valorTexto(out['FECHA'])) out['FECHA'] = fechaDia(out['FECHA']);
    if (out['HORA'] !== undefined && valorTexto(out['HORA'])) out['HORA'] = horaTexto(out['HORA']);
    const est = valorTexto(out['estatus']).toLowerCase();
    // Sin columna de estatus no se toca: una carga parcial no debe reabrir cierres.
    if (est) out['estatus'] = est === 'cerrada' || est === 'cancelada' ? est : 'abierta';
    else delete out['estatus'];
  }
  if (tabla === 'Estadias') {
    ['Fecha Inicio', 'Fecha Fin', 'Fecha'].forEach((k) => {
      if (valorTexto(out[k])) out[k] = fechaDia(out[k]);
    });
    ['Hora Inicio', 'Hora Fin', 'Hora'].forEach((k) => {
      if (out[k] !== undefined && valorTexto(out[k])) out[k] = horaTexto(out[k]);
    });
  }
  if (tabla === 'Velocidades') {
    if (valorTexto(out['Fecha'])) out['Fecha'] = fechaDia(out['Fecha']);
    if (out['Hora'] !== undefined && valorTexto(out['HORA'])) out['HORA'] = horaTexto(out['HORA']);
    if (out['Hora'] !== undefined && valorTexto(out['Hora'])) out['Hora'] = horaTexto(out['Hora']);
  }
  return out;
}

/** Quita filas idénticas repetidas para que un tablero no infle sus conteos. */
function sinDuplicados<T>(items: T[], clave: (item: T) => string): T[] {
  const vistos = new Set<string>();
  return items.filter((item) => {
    const k = clave(item);
    if (!k || !k.replace(/\|/g, '').trim()) return true;
    if (vistos.has(k)) return false;
    vistos.add(k);
    return true;
  });
}

/** Firma de negocio de una incidencia; dos filas idénticas se consideran la misma. */
export function claveUnicaIncidencia(i: Incidencia): string {
  return claveFila({
    'OPERADOR': i.operador,
    'NO. EMPLEADO': i.no_empleado || '',
    'FECHA': (i.fecha || '').slice(0, 10),
    'HORA': i.hora || '',
    'INCIDENCIA': i.tipo,
    'UNIDAD': i.unidad,
    'UBICACION': i.ubicacion || i.corredor || '',
    'COORDENADAS': i.coordenadas || '',
    'COMENTARIOS': i.comentarios || '',
    'NO. DE SINIESTRO': i.no_siniestro || ''
  }, CLAVES_IMPORTACION.Incidencias);
}

function claveUnicaEstadia(e: Estadia): string {
  return claveFila({
    'Unidad': e.unidad,
    'Operador': e.operador,
    'Fecha Inicio': e.fecha_inicio || e.fecha || '',
    'Hora Inicio': e.hora_inicio || e.hora || '',
    'Fecha Fin': e.fecha_fin || '',
    'Hora Fin': e.hora_fin || ''
  }, CLAVES_IMPORTACION.Estadias);
}

function claveUnicaVelocidad(v: EventoVelocidad): string {
  return claveFila({
    'Fecha': (v.fecha || '').slice(0, 10),
    'Hora': (v.fecha || '').slice(11, 16),
    'Operador': v.operador,
    'Unidad': v.unidad,
    'Velocidad': v.velocidad_max,
    'Latitud': v.lat,
    'Longitud': v.lng
  }, CLAVES_IMPORTACION.Velocidades);
}

export function aCSV(filas: Fila[]): string {
  if (filas.length === 0) return '';
  const cols = Array.from(new Set(filas.flatMap((f) => Object.keys(f))));
  const val = (v: unknown) => {
    const s = v == null ? '' : typeof v === 'object' ? JSON.stringify(v) : String(v);
    return /[",\n\r]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s;
  };
  return [cols.join(','), ...filas.map((f) => cols.map((c) => val(f[c])).join(','))].join('\n');
}

function numeroValido(v: unknown): number | null {
  const s = String(v ?? '').trim().replace('%', '').replace(',', '.');
  if (!s) return null;
  const n = Number(s);
  return Number.isFinite(n) ? n : null;
}

/** Toma el primer valor no vacío. Busca también sin distinguir mayúsculas. */
function campo(f: Fila, ...claves: string[]): string {
  for (const k of claves) {
    const v = f[k];
    if (v !== undefined && v !== null && String(v).trim() !== '') return String(v).trim();
  }
  const entradas = Object.entries(f);
  for (const k of claves) {
    const objetivo = k.toLowerCase();
    const hit = entradas.find(([kk]) => kk.toLowerCase() === objetivo);
    if (hit && hit[1] !== undefined && hit[1] !== null && String(hit[1]).trim() !== '') {
      return String(hit[1]).trim();
    }
  }
  return '';
}

/** Convierte cualquier valor de una fila a texto visible (fechas, números, arreglos). */
function valorTexto(valor: unknown): string {
  if (valor === undefined || valor === null) return '';
  if (Array.isArray(valor)) return valor.map((v) => valorTexto(v)).filter(Boolean).join(', ');
  if (typeof valor === 'object') return JSON.stringify(valor);
  return String(valor).trim();
}

function firma(s: string): string {
  let h = 5381;
  for (let i = 0; i < s.length; i += 1) h = ((h << 5) + h + s.charCodeAt(i)) | 0;
  return Math.abs(h).toString(36);
}

/** FECHA puede venir como serial de Excel, dd/mm/aaaa o ISO; HORA como fracción o HH:MM. */
function fechaIncidencia(fecha: unknown, hora: unknown): string {
  const s = String(fecha ?? '').trim();
  const h = String(hora ?? '').trim();
  const fechaIsoTextual = /^\d{4}-\d{2}-\d{2}[T ]\d{2}:\d{2}/.test(s)
    && Number.isFinite(new Date(s).getTime());
  let d: Date | null = null;
  if (/^\d{5}(\.\d+)?$/.test(s)) {
    d = new Date(Date.UTC(1899, 11, 30) + Math.floor(Number(s)) * 86400000);
  } else if (/^\d{1,2}\/\d{1,2}\/\d{4}$/.test(s)) {
    const [dd, mm, yy] = s.split('/').map(Number);
    d = new Date(Date.UTC(yy, mm - 1, dd));
  } else {
    const sinZona = s.match(/^(\d{4})-(\d{2})-(\d{2})[T ](\d{2}):(\d{2})(?::(\d{2})(?:\.(\d+))?)?$/);
    if (sinZona) {
      d = new Date(Date.UTC(
        Number(sinZona[1]), Number(sinZona[2]) - 1, Number(sinZona[3]),
        Number(sinZona[4]), Number(sinZona[5]), Number(sinZona[6] || 0)
      ));
    } else {
      const t = new Date(s);
      if (!Number.isNaN(t.getTime())) d = t;
    }
  }
  if (!d) d = new Date();
  const fechaYaTieneHora = /[T ]\d{1,2}:\d{2}/.test(s);
  if (!fechaYaTieneHora && /^\d+(\.\d+)?$/.test(h)) {
    const n = Number(h);
    if (n > 0 && n < 1) d = new Date(d.getTime() + n * 86400000);
    else if (n >= 1) {
      const hh = Math.floor(n / 100);
      const mm = n % 100;
      if (hh < 24 && mm < 60) d = new Date(d.getTime() + hh * 3600000 + mm * 60000);
    }
  } else if (!fechaYaTieneHora && /^\d{1,2}:\d{2}/.test(h)) {
    const [hh, mm, ss] = h.split(':').map(Number);
    d = new Date(d.getTime() + (hh || 0) * 3600000 + (mm || 0) * 60000 + (ss || 0) * 1000);
  }
  if (fechaIsoTextual) {
    const iso = s.replace(' ', 'T');
    return /(?:Z|[+-]\d{2}:?\d{2})$/i.test(iso) ? iso : iso + 'Z';
  }
  return d.toISOString();
}

function fechaTexto(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso.slice(0, 10);
  const dos = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${dos(d.getMonth() + 1)}-${dos(d.getDate())}`;
}

function aIncidencia(f: Fila, indice = 0): Incidencia {
  const id = campo(f, 'id') || 'IMP-' + firma(JSON.stringify(f)) + '-' + indice;
  const operador = campo(f, 'OPERADOR', 'operador');
  const noEmpleado = campo(f, 'NO. EMPLEADO', 'no_empleado');
  const fechaTxt = campo(f, 'FECHA', 'fecha');
  const hora = campo(f, 'HORA', 'hora');
  const tipo = campo(f, 'INCIDENCIA', 'tipo') || 'No especificado';
  const unidad = campo(f, 'UNIDAD', 'unidad');
  const coordenadas = campo(f, 'COORDENADAS', 'coordenadas');
  const partes = coordenadas.match(/-?\d+(?:\.\d+)?/g) || [];
  const ubicacion = campo(f, 'UBICACION', 'ubicacion');
  const estatusTxt = campo(f, 'estatus').toLowerCase();
  const estatus = estatusTxt === 'cerrada' || estatusTxt === 'cancelada' ? estatusTxt : 'abierta';
  return {
    id,
    id_externo: campo(f, 'id_externo') || 'IMP-' + id,
    id_operador: campo(f, 'id_operador'),
    operador,
    no_empleado: noEmpleado,
    unidad,
    fecha: fechaIncidencia(fechaTxt, hora),
    hora,
    tipo,
    remolque_1: campo(f, 'REMOLQUE 1', 'remolque_1'),
    remolque_2: campo(f, 'REMOLQUE 2', 'remolque_2'),
    ubicacion,
    coordenadas,
    lat: numeroValido(partes[0]) ?? 0,
    lng: numeroValido(partes[1]) ?? 0,
    tipo_contacto: campo(f, 'TIPO DE CONTACTO', 'tipo_contacto'),
    contesto: campo(f, '¿OP CONTESTO?', '¿CONTESTO?', 'contesto'),
    quien_detecta: campo(f, 'REPORTANTE', 'REPORTA SIS', 'QUIEN DETECTA', 'QUIEN REPORTA', 'REPORTA', 'quien_detecta'),
    comentarios: campo(f, 'COMENTARIOS', 'comentarios'),
    no_siniestro: campo(f, 'NO. DE SINIESTRO', 'no_siniestro'),
    ajustador: campo(f, 'AJUSTADOR', 'ajustador'),
    responsabilidad: campo(f, 'RESPONSABILIDAD', 'responsabilidad'),
    genera_costo: campo(f, 'CARGO A CUENTA DE', 'GENERA COSTO', 'genera_costo'),
    corredor: ubicacion,
    region: campo(f, 'region') || 'Todas',
    estatus,
    causa_raiz: campo(f, 'causa_raiz'),
    accion_correctiva: campo(f, 'accion_correctiva'),
    validacion_supervisor: campo(f, 'validacion_supervisor'),
    area_escalamiento: campo(f, 'area_escalamiento', 'ÁREA DE ESCALAMIENTO', 'AREA DE ESCALAMIENTO'),
    escalada_en: campo(f, 'escalada_en'),
    atendida_en: campo(f, 'atendida_en'),
    tiempo_atencion_ms: numeroValido(campo(f, 'tiempo_atencion_ms')) ?? undefined,
    estatus_final: campo(f, 'estatus_final', 'ESTATUS FINAL'),
    creado_por: campo(f, 'creado_por')
  };
}

function aUnidad(f: Fila, conservarEstatus = false): Unidad {
  const estatusRaw = campo(f, 'Estatus', 'ESTATUS', 'estatus');
  const est = claveColumna(estatusRaw);
  const estatus = !estatusRaw ? 'Sin estatus'
    : est.includes('inac') || est.includes('perdida') || est.includes('corral')
      ? 'Inactiva'
      : est.includes('taller') ? 'En taller'
        : estatusRaw;
  return {
    id_eco: campo(f, 'ECO', 'ID ECO', 'id_eco'),
    proveedor: campo(f, 'PROVEEDOR', 'proveedor'),
    marca: campo(f, 'MARCA', 'marca'),
    modelo: campo(f, 'MODELO', 'modelo'),
    n_serie: campo(f, 'No. DE SERIE', 'N° DE SERIE', 'n_serie', 'NO. DE SERIE'),
    n_motor: campo(f, 'No. MOTOR', 'N° MOTOR', 'n_motor', 'NO. DE MOTOR'),
    placas: campo(f, 'PLACAS', 'placas'),
    poliza: campo(f, 'POLIZA', 'poliza'),
    tipo: campo(f, 'T.P', 'TIPO', 'tipo'),
    estatus: conservarEstatus ? estatusRaw || 'Sin estatus' : estatus,
    foto: campo(f, 'URL IMAGEN', 'URL_IMAGEN', 'url_imagen', 'foto', 'imagen'),
    documentos: campo(f, 'URL DOCUMENTOS', 'URL_DOCUMENTOS', 'url_documentos', 'documentos')
  };
}

/** Convierte los datos capturados en la app a las columnas reales de "Unidades". */
function aFilaUnidad(datos: DatosUnidad): Fila {
  const fila: Fila = {
    'ECO': datos.id_eco.trim(),
    'PROVEEDOR': datos.proveedor,
    'MARCA': datos.marca,
    'MODELO': datos.modelo,
    'PLACAS': datos.placas,
    'POLIZA': datos.poliza,
    'No. DE SERIE': datos.n_serie,
    'No. MOTOR': datos.n_motor,
    'T.P': datos.tipo,
    'Estatus': datos.estatus,
    'URL DOCUMENTOS': datos.documentos
  };
  if (datos.foto !== undefined) fila['URL IMAGEN'] = datos.foto;
  return fila;
}

/** Día ISO (aaaa-mm-dd) desde serial de Excel, dd/mm/aaaa o ISO. */
function fechaDia(fecha: unknown): string {
  const s = String(fecha ?? '').trim();
  if (!s) return '';
  if (/^\d{4}-\d{2}-\d{2}/.test(s)) return s.slice(0, 10);
  let d: Date | null = null;
  if (/^\d{5}(\.\d+)?$/.test(s)) {
    d = new Date(Date.UTC(1899, 11, 30) + Math.floor(Number(s)) * 86400000);
    return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, '0')}-${String(d.getUTCDate()).padStart(2, '0')}`;
  }
  if (/^\d{1,2}\/\d{1,2}\/\d{4}$/.test(s)) {
    const [dd, mm, yy] = s.split('/').map(Number);
    d = new Date(Date.UTC(yy, mm - 1, dd));
    return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, '0')}-${String(d.getUTCDate()).padStart(2, '0')}`;
  }
  const t = new Date(s);
  if (Number.isNaN(t.getTime())) return '';
  return `${t.getFullYear()}-${String(t.getMonth() + 1).padStart(2, '0')}-${String(t.getDate()).padStart(2, '0')}`;
}

/** Hora HH:MM desde fracción de Excel, número HHMM o texto HH:MM[:SS]. */
function horaTexto(hora: unknown): string {
  const s = String(hora ?? '').trim();
  if (!s) return '';
  const dos = (n: number) => String(n).padStart(2, '0');
  const hm = s.match(/^(\d{1,2}):(\d{2})/);
  if (hm && Number(hm[1]) < 24 && Number(hm[2]) < 60) return dos(Number(hm[1])) + ':' + hm[2];
  const n = numeroValido(s);
  if (n === null) return s;
  let total: number | null = null;
  if (n > 0 && n < 1) total = Math.round(n * 1440);
  else if (n >= 100 && n <= 2359) {
    const hh = Math.floor(n / 100);
    const mm = n % 100;
    if (hh < 24 && mm < 60) total = hh * 60 + mm;
  } else if (n >= 0 && n < 24) total = Math.round(n * 60);
  if (total === null) return s;
  return dos(Math.floor(total / 60) % 24) + ':' + dos(total % 60);
}

/** Minutos desde "h:mm" (puede pasar de 24 h) o un número de minutos. */
function minutosDuracion(valor: unknown): number | null {
  const s = String(valor ?? '').trim();
  if (!s) return null;
  const hm = s.match(/^(\d+):([0-5]?\d)(?::[0-5]?\d)?$/);
  if (hm) return Number(hm[1]) * 60 + Number(hm[2]);
  return numeroValido(s);
}

/** Porcentaje 0–100 convirtiendo fracciones como 0.25 a 25. */
function porcentaje(valor: unknown): number | null {
  const s = String(valor ?? '').trim();
  const n = numeroValido(s);
  if (n === null) return null;
  if (!s.includes('%') && n > 0 && n < 1) return n * 100;
  return n;
}

function aEstadia(f: Fila, indice = 0): Estadia {
  const lat = numeroValido(campo(f, 'Latitud', 'LATITUD', 'lat'));
  const lng = numeroValido(campo(f, 'Longitud', 'LONGITUD', 'lng'));
  const fechaInicio = fechaDia(campo(f, 'Fecha Inicio', 'Fecha inicio', 'fecha_inicio', 'Fecha', 'fecha'));
  const horaInicio = horaTexto(campo(f, 'Hora Inicio', 'Hora inicio', 'hora_inicio', 'Hora', 'hora'));
  const fechaFin = fechaDia(campo(f, 'Fecha Fin', 'Fecha fin', 'fecha_fin'));
  const horaFin = horaTexto(campo(f, 'Hora Fin', 'Hora fin', 'hora_fin'));
  const durHM = minutosDuracion(campo(f, 'Duracion (h:mm)', 'Duración (h:mm)'));
  const durMin = numeroValido(campo(f, 'Duracion (min)', 'Duración (min)', 'duracion_min'));
  const duracion = durMin !== null ? durMin : durHM;
  const autorizadas = numeroValido(campo(f, 'Autorizadas', 'autorizadas'));
  const noAutorizadas = numeroValido(campo(f, 'No Autorizadas', 'no_autorizadas'));
  return {
    id: campo(f, 'id', 'ID') || 'EST-' + firma(JSON.stringify(f)) + '-' + indice,
    fecha: fechaInicio || undefined,
    hora: horaInicio || undefined,
    fecha_inicio: fechaInicio || undefined,
    hora_inicio: horaInicio || undefined,
    fecha_fin: fechaFin || undefined,
    hora_fin: horaFin || undefined,
    duracion_min: duracion === null ? undefined : duracion,
    unidad: campo(f, 'Unidad', 'UNIDAD', 'unidad'),
    operador: campo(f, 'Operador', 'Operador principal', 'OPERADOR', 'operador'),
    estado: campo(f, 'Estado', 'ESTADO', 'estado'),
    lat: lat === null ? undefined : lat,
    lng: lng === null ? undefined : lng,
    autorizadas: autorizadas === null ? undefined : autorizadas,
    pct_autorizadas: porcentaje(campo(f, '% Autorizadas', 'pct_autorizadas')) ?? undefined,
    no_autorizadas: noAutorizadas === null ? undefined : noAutorizadas,
    pct_no_autorizadas: porcentaje(campo(f, '% No Autorizadas', 'pct_no_autorizadas')) ?? undefined,
    total: numeroValido(campo(f, 'Total', 'total')) ?? undefined
  };
}

/**
 * Estado semanal de una cámara. Solo "Destapada" (o sinónimos de visible)
 * cuenta como semana visible; "Obstruida", "En taller / Corralón",
 * "Necesita revisión", "Sin dato" y cualquier valor desconocido no lo son.
 */
function estadoSemana(valor: string): 'Cubierta' | 'Obstruida' | 'Sin dato' {
  const v = claveColumna(valor).replace(/\s+/g, ' ').trim();
  if (!v) return 'Sin dato';
  const n = Number(v.replace('%', '').replace(',', '.'));
  if (Number.isFinite(n) && /^-?\d+(\.\d+)?%?$/.test(v)) {
    return n > 0 ? 'Cubierta' : 'Obstruida';
  }
  if (v === 'si' || v === 'sí' || v === 'true' || v === 'ok' || v === 'x-ok') return 'Cubierta';
  if (/^(destapad|descubiert|visible|cubiert|con visibilidad|buena|funciona)/.test(v)) return 'Cubierta';
  return 'Obstruida';
}

function aCamara(f: Fila): Camara {
  const entradas = Object.entries(f)
    .filter(([k]) => /^visibilidad\s+s\d+/i.test(k.trim()))
    .sort((a, b) => {
      const na = Number((a[0].match(/s(\d+)/i) || [])[1] || 0);
      const nb = Number((b[0].match(/s(\d+)/i) || [])[1] || 0);
      return na - nb;
    });
  const etiquetas = entradas.map(([k]) => {
    const m = k.match(/s(\d+)/i);
    return m ? 'S' + m[1] : k.trim();
  });
  const semanas = entradas.map(([, v]) => estadoSemana(String(v ?? '')));
  const cubiertas = semanas.filter((s) => s === 'Cubierta').length;
  const porcentaje = semanas.length ? Math.round((cubiertas / semanas.length) * 100) : 0;
  const unidad = campo(f, 'Unidad', 'UNIDAD', 'ECO');
  return {
    id: campo(f, 'id') || unidad || 'CAM-' + firma(JSON.stringify(f)),
    id_eco: unidad,
    operador: campo(f, 'Conductor principal', 'Conductor Principal', 'Operador', 'operador'),
    semanas,
    etiquetas,
    porcentaje
  };
}

function aVelocidad(f: Fila): EventoVelocidad {
  return {
    id: campo(f, 'id') || 'VEL-' + firma(JSON.stringify(f)),
    id_operador: '',
    operador: campo(f, 'Operador', 'OPERADOR', 'operador'),
    unidad: campo(f, 'Unidad', 'UNIDAD', 'unidad'),
    region: campo(f, 'region') || '',
    fecha: fechaIncidencia(campo(f, 'Fecha', 'FECHA', 'fecha'), campo(f, 'Hora', 'HORA', 'hora')),
    tipo: 'Velocidad',
    velocidad_max: numeroValido(campo(f, 'Velocidad', 'VELOCIDAD', 'velocidad')) ?? 0,
    lat: numeroValido(campo(f, 'Latitud', 'LATITUD', 'lat')) ?? 0,
    lng: numeroValido(campo(f, 'Longitud', 'LONGITUD', 'lng')) ?? 0
  };
}

function aPrestamo(f: Fila): PrestamoMaterial {
  const est = campo(f, 'ESTATUS', 'estatus');
  const estatus: EstatusPrestamo = est === 'Entregado' || est === 'Reposicion' ? est : 'Prestamo';
  return {
    id: campo(f, 'id') || firma(JSON.stringify(f)),
    operador: campo(f, 'OPERADOR', 'operador'),
    no_empleado: campo(f, 'NO. EMPLEADO', 'no_empleado', 'id_operador'),
    fecha_prestamo: campo(f, 'FECHA DE PRESTAMO', 'fecha_prestamo', 'entrega') || null,
    condiciones_prestamo: campo(f, 'CONDICIONES DEL PRESTAMO', 'condiciones_prestamo'),
    fecha_entrega: campo(f, 'FECHA DE ENTREGA', 'fecha_entrega', 'compromiso') || null,
    condiciones_entrega: campo(f, 'CONDICIONES DE LA ENTREGA', 'condiciones_entrega', 'devolucion'),
    estatus,
    comentario: campo(f, 'COMENTARIOS', 'comentario')
  };
}

function aScorecard(f: Fila): Scorecard90 {
  const n = (k: string) => Number(f[k]) || 0;
  return {
    id_operador: String(f.id_operador ?? ''),
    nombre: String(f.nombre ?? ''),
    total_90: n('total_90'),
    camara_tapada: n('camara_tapada'),
    paradas_no_aut: n('paradas_no_aut'),
    desvios: n('desvios'),
    percance: n('percance'),
    robo_consumado: n('robo_consumado'),
    robo_parcial: n('robo_parcial'),
    cristalazo: n('cristalazo'),
    volcadura: n('volcadura'),
    vandalismo: n('vandalismo')
  };
}

const PERMISOS_POR_ROL: Record<Rol, { e: boolean; r: boolean; a: boolean }> = {
  desarrollador: { e: true, r: true, a: true },
  coordinador: { e: true, r: false, a: false },
  gerencia: { e: false, r: false, a: false },
  jefe: { e: false, r: false, a: false },
  supervisor: { e: false, r: false, a: false }
};

const CAMPOS_OPERADOR_OCULTOS = new Set([
  'NO. EMPLEADO', 'OPERADOR', 'TELEFONO', 'CONTACTO', 'PARENTESCO',
  'MATERIAL', 'UNIDAD', 'UNIDAD ACTUAL', 'BASE', 'ID',
  'CREADO EN', 'ACTUALIZADO EN'
].map(claveColumna));

function aOperador(f: Fila): Operador {
  const extras = Object.entries(f)
    .map(([campo, valor]) => ({ campo: campo.trim(), valor: valorTexto(valor) }))
    .filter(({ campo, valor }) => Boolean(valor) && !CAMPOS_OPERADOR_OCULTOS.has(claveColumna(campo)));
  return {
    id: campo(f, 'NO. EMPLEADO', 'no_empleado', 'id'),
    nombre: campo(f, 'OPERADOR', 'nombre'),
    unidad: campo(f, 'unidad', 'unidad_actual'),
    semaforo: 'verde',
    puntaje: 100,
    incidenciasMes: 0,
    ultimaIncidencia: '',
    abiertas: 0,
    material: campo(f, 'material'),
    telefono: campo(f, 'TELEFONO', 'telefono'),
    contacto: campo(f, 'CONTACTO', 'contacto'),
    parentesco: campo(f, 'PARENTESCO', 'parentesco'),
    base: campo(f, 'base'),
    extras
  };
}

function aPerfil(f: Fila): Perfil {
  const rol = (campo(f, 'rol') || 'coordinador') as Rol;
  const def = PERMISOS_POR_ROL[rol] || PERMISOS_POR_ROL.coordinador;
  const bool = (k: string) => {
    const v = f[k];
    if (v === undefined || v === null || v === '') return undefined;
    return v === true || String(v).toLowerCase() === 'true';
  };
  const regiones = Array.isArray(f.regiones)
    ? (f.regiones as unknown[]).map(String)
    : campo(f, 'regiones') ? campo(f, 'regiones').replace(/[{}"]/g, '').split(',').map((x) => x.trim()).filter(Boolean) : undefined;
  const seccionesRaw = Array.isArray(f.secciones)
    ? (f.secciones as unknown[]).map(String)
    : campo(f, 'secciones') ? campo(f, 'secciones').replace(/[{}"]/g, '').split(',').map((x) => x.trim()).filter(Boolean) : [];
  return {
    id: campo(f, 'id'),
    nombre: campo(f, 'nombre'),
    usuario: campo(f, 'usuario') || undefined,
    email: campo(f, 'email') || undefined,
    rol,
    region: campo(f, 'region') || 'Todas',
    regiones: regiones && regiones.length ? regiones : ['Todas'],
    secciones: seccionesRaw.length ? seccionesRaw : undefined,
    activo: f.activo === false ? false : String(f.activo ?? 'true').toLowerCase() !== 'false',
    puede_editar: bool('puede_editar') ?? def.e,
    puede_respaldar: bool('puede_respaldar') ?? def.r,
    puede_administrar: bool('puede_administrar') ?? def.a
  };
}

function demoPerfiles(): Perfil[] {
  const secciones = [...TODAS_LAS_SECCIONES];
  return [
    { id: 'demo-cedjose', nombre: 'Jose Cedillo', usuario: 'CEDJOSE', email: 'coordinador@josecedillo.com', rol: 'coordinador', region: 'Todas', regiones: ['Todas'], secciones, activo: true, puede_editar: true, puede_respaldar: false, puede_administrar: false },
    { id: 'demo-yairco', nombre: 'Yair Cortes', usuario: 'YAIRCO', email: 'coordinador@yaircortes.com', rol: 'coordinador', region: 'Todas', regiones: ['Todas'], secciones, activo: true, puede_editar: true, puede_respaldar: false, puede_administrar: false },
    { id: 'demo-gilmonreal', nombre: 'Gilberto Monreal', usuario: 'GILMONREAL', email: 'coordinador@gilbertomonreal.com', rol: 'jefe', region: 'Todas', regiones: ['Todas'], secciones, activo: true, puede_editar: false, puede_respaldar: false, puede_administrar: false },
    { id: 'demo-melortega', nombre: 'Melany Ortega', usuario: 'MELORTEGA', email: 'desarrollador@melanyortega.com', rol: 'desarrollador', region: 'Todas', regiones: ['Todas'], secciones, activo: true, puede_editar: true, puede_respaldar: true, puede_administrar: true }
  ];
}

let perfilesDemo: Perfil[] = demoPerfiles();
let tiposDemo: TipoIncidencia[] = TIPOS_FORMULARIO.map((t, i) => ({
  codigo: 'tipo_' + (i + 1),
  descripcion: t,
  critica: /robo|volcadura|percance/i.test(t),
  severidad: /robo|volcadura|percance/i.test(t) ? 'critico' : i % 2 === 0 ? 'medio' : 'bajo'
}));
const opcionesDemo: Record<CatalogoOpciones, string[]> = {
  areas_escalamiento: opcionesCatalogoPorDefecto('areas_escalamiento'),
  estatus_final: opcionesCatalogoPorDefecto('estatus_final')
};

const demoPrestamos: PrestamoMaterial[] = demoOperadores.slice(0, 3).map((o, i) => ({
  id: 'PREST-' + (i + 1),
  operador: o.nombre,
  no_empleado: o.id,
  fecha_prestamo: '2026-10-15',
  condiciones_prestamo: 'Manivela en buen estado',
  fecha_entrega: '2026-11-20',
  condiciones_entrega: i === 2 ? '' : 'Devuelta completa',
  estatus: i === 2 ? 'Prestamo' : 'Entregado',
  comentario: ''
}));

function demoEstadias(): Estadia[] {
  const dos = (n: number) => String(n).padStart(2, '0');
  const dia = (d: Date) => `${d.getFullYear()}-${dos(d.getMonth() + 1)}-${dos(d.getDate())}`;
  const hora = (d: Date) => `${dos(d.getHours())}:${dos(d.getMinutes())}`;
  const ahora = new Date();
  return Array.from({ length: 160 }, (_, i) => {
    const inicio = new Date(
      ahora.getFullYear(), ahora.getMonth(), ahora.getDate() - ((i * 3) % 150),
      (i * 5) % 24, (i * 17) % 60
    );
    const duracion = 15 + ((i * 53) % 320);
    const fin = new Date(inicio.getTime() + duracion * 60000);
    const noAut = i % 4 === 0 ? 100 : i % 11 === 0 ? 40 : 0;
    const lat = 19.2 + ((i * 7) % 90) / 100 + (i % 6 === 0 ? 0.001 : 0.005);
    const lng = -99.1 - ((i * 11) % 120) / 100 - (i % 6 === 0 ? 0.001 : 0.005);
    return {
      id: 'EST-' + (i + 1),
      fecha: dia(inicio),
      hora: hora(inicio),
      fecha_inicio: dia(inicio),
      hora_inicio: hora(inicio),
      fecha_fin: dia(fin),
      hora_fin: hora(fin),
      duracion_min: duracion,
      unidad: demoUnidades[i % demoUnidades.length]?.id_eco || '',
      operador: demoOperadores[i % demoOperadores.length]?.nombre || '',
      estado: ['Puebla', 'Querétaro', 'Nuevo León', 'Jalisco'][i % 4],
      lat,
      lng,
      autorizadas: noAut === 0 ? 1 : 0,
      pct_autorizadas: 100 - noAut,
      no_autorizadas: noAut > 0 ? 1 : 0,
      pct_no_autorizadas: noAut,
      total: 1
    };
  });
}

let estadiasDemo: Estadia[] | null = null;
function listaEstadiasDemo(): Estadia[] {
  if (!estadiasDemo) estadiasDemo = demoEstadias();
  return estadiasDemo;
}

class DemoDataService implements DataService {
  async getPerfiles() { return perfilesDemo.map((p) => ({ ...p })); }
  async getOperadores() { return demoOperadores; }
  async getUnidades() { return demoUnidades; }
  async getRemolques() {
    return demoUnidades.filter((u) =>
      /remolq/i.test(u.tipo || '') || /^R[\s-]/i.test((u.id_eco || '').trim()));
  }
  async getIncidencias(desde?: string, hasta?: string) {
    const lista = sinDuplicados(demoIncidencias, claveUnicaIncidencia);
    if (!desde && !hasta) return lista;
    return lista.filter((i) => {
      const f = i.fecha.slice(0, 10);
      return (!desde || f >= desde) && (!hasta || f <= hasta);
    });
  }
  async getSeguimientos(idIncidencia?: string) {
    return idIncidencia
      ? demoSeguimientos.filter((s) => s.id_incidencia === idIncidencia)
      : demoSeguimientos;
  }
  async getEstadias() { return sinDuplicados(listaEstadiasDemo(), claveUnicaEstadia); }
  async getCamaras() { return demoCamaras; }
  async getVelocidades() { return sinDuplicados(demoVelocidades, claveUnicaVelocidad); }
  async getTiposIncidencia() { return tiposDemo.map((t) => ({ ...t })); }
  async getScorecard(idOperador: string) {
    const op = demoOperadores.find((o) => o.id === idOperador);
    if (!op) return null;
    const ahora = new Date();
    const desde = new Date(ahora.getFullYear(), ahora.getMonth(), 1).getTime();
    const rec = demoIncidencias.filter((i) => i.id_operador === idOperador && new Date(i.fecha).getTime() >= desde);
    const c = (t: string) => rec.filter((i) => i.tipo === t).length;
    return {
      id_operador: op.id, nombre: op.nombre, total_90: rec.length,
      camara_tapada: c('Cám. tapada'), paradas_no_aut: c('Parada no autorizada'),
      desvios: c('Desvío'), percance: c('Percance'), robo_consumado: c('Robo consumado'),
      robo_parcial: c('Robo parcial'), cristalazo: c('Cristalazo'),
      volcadura: c('Volcadura'), vandalismo: c('Vandalismo')
    };
  }
  async crearOperador(datos: { id: string; nombre: string }) {
    const op: Operador = {
      id: datos.id, nombre: datos.nombre, unidad: '', semaforo: 'verde', puntaje: 100,
      incidenciasMes: 0, ultimaIncidencia: '', abiertas: 0, material: 'Al corriente',
      telefono: '', contacto: '', parentesco: '', base: ''
    };
    demoOperadores.unshift(op);
    return op;
  }
  async actualizarOperador(id: string, datos: { telefono: string; contacto: string; parentesco: string }) {
    const op = demoOperadores.find((o) => o.id === id);
    if (!op) throw new Error('No se encontro el operador.');
    op.telefono = datos.telefono;
    op.contacto = datos.contacto;
    op.parentesco = datos.parentesco;
  }
  async getPrestamos(idOperador: string) {
    return demoPrestamos.filter((p) => p.no_empleado === idOperador).map((p) => ({ ...p }));
  }
  async crearPrestamo(datos: DatosPrestamo) {
    demoPrestamos.unshift({ id: 'PREST-LOCAL-' + (demoPrestamos.length + 1), ...datos });
  }
  async crearIncidencia(datos: DatosNuevaIncidencia) {
    const n = demoIncidencias.length + 1;
    const inc: Incidencia = {
      id: 'INC-LOCAL-' + n, id_externo: 'LOCAL-' + n, corredor: '', region: 'Todas',
      ...datos, estatus: 'abierta', causa_raiz: '', accion_correctiva: '', validacion_supervisor: ''
    };
    demoIncidencias.unshift(inc);
    return inc;
  }
  async guardarSeguimiento(s: NuevoSeguimiento) {
    const guardado: Seguimiento = {
      ...s, id: 'SEG-' + String(demoSeguimientos.length + 1).padStart(4, '0'),
      creado_por: 'demo', creado_en: new Date().toISOString()
    };
    demoSeguimientos.unshift(guardado);
    return guardado;
  }
  async cerrarIncidencia(
    id: string,
    causa: string,
    accion: string,
    validacion: string,
    extra: DatosCierreIncidencia = {}
  ) {
    const inc = demoIncidencias.find((x) => x.id === id);
    if (!inc) return;
    inc.causa_raiz = causa;
    inc.accion_correctiva = accion;
    inc.validacion_supervisor = validacion;
    inc.estatus = 'cerrada';
    if (extra.area_escalamiento) {
      inc.area_escalamiento = extra.area_escalamiento;
      inc.escalada_en = new Date().toISOString();
      inc.atendida_en = '';
    }
    if (extra.estatus_final) inc.estatus_final = extra.estatus_final;
    if (extra.no_siniestro) inc.no_siniestro = extra.no_siniestro;
    if (extra.ajustador) inc.ajustador = extra.ajustador;
    if (extra.genera_costo) inc.genera_costo = extra.genera_costo;
    demoSeguimientos.unshift({
      id: 'SEG-CIERRE-' + id, id_incidencia: id, fecha_hora: new Date().toISOString(),
      coordinador: 'Demo', canal: 'Cierre', contesto: true, version_operador: '',
      paso_protocolo: 'Cierre de incidencia', cumple: true, validacion: 'coincide',
      siguiente_paso: accion, responsable: 'Demo', fecha_limite: new Date().toISOString(),
      creado_por: 'demo', creado_en: new Date().toISOString(), tipo: 'cierre',
      causa_raiz: causa, accion_correctiva: accion, validacion_supervisor: validacion,
      area_escalamiento: extra.area_escalamiento,
      estatus_final: extra.estatus_final
    });
  }
  async marcarAtendida(id: string) {
    const inc = demoIncidencias.find((x) => x.id === id);
    if (inc) {
      const atendida = new Date();
      const escalada = Date.parse(inc.escalada_en || '');
      inc.atendida_en = atendida.toISOString();
      inc.tiempo_atencion_ms = Number.isFinite(escalada)
        ? Math.max(0, atendida.getTime() - escalada)
        : 0;
    }
  }
  async actualizarEstatusFinalEscalamiento(id: string, estatus: string) {
    const inc = demoIncidencias.find((x) => x.id === id);
    if (!inc || !inc.area_escalamiento || !Number.isFinite(Date.parse(inc.escalada_en || ''))) {
      throw new Error('La incidencia no tiene un escalamiento registrado.');
    }
    inc.estatus_final = estatus;
  }
  async actualizarSiniestroIncidencia(id: string, datos: { no_siniestro?: string; ajustador?: string }) {
    const inc = demoIncidencias.find((x) => x.id === id);
    if (!inc) return;
    if (datos.no_siniestro !== undefined) inc.no_siniestro = datos.no_siniestro;
    if (datos.ajustador !== undefined) inc.ajustador = datos.ajustador;
  }
  async vincularIncidencias(actualizaciones: VinculacionIncidencia[]) {
    const resultado: ResultadoVinculacion = { vinculadas: 0, errores: 0, primerError: '', primerCodigo: '' };
    actualizaciones.forEach(({ id, id_operador }) => {
      const inc = demoIncidencias.find((x) => x.id === id);
      if (!inc) return;
      inc.id_operador = id_operador;
      resultado.vinculadas += 1;
    });
    return resultado;
  }
  async guardarFotoUnidad(id: string, dataUrl: string) {
    const u = demoUnidades.find((x) => x.id_eco === id);
    if (u) u.foto = dataUrl;
  }
  async guardarUnidad(datos: DatosUnidad) {
    const eco = datos.id_eco.trim();
    if (!eco) throw new Error('El ECO es obligatorio.');
    const i = demoUnidades.findIndex((x) => claveColumna(x.id_eco) === claveColumna(eco));
    const base: Unidad = {
      ...datos,
      id_eco: eco,
      foto: datos.foto ?? (i >= 0 ? demoUnidades[i].foto : '')
    };
    if (i >= 0) demoUnidades[i] = base;
    else demoUnidades.unshift(base);
  }
  async guardarTipoIncidencia(tipo: TipoIncidencia, original?: string) {
    const i = tiposDemo.findIndex((t) => t.codigo === (original || tipo.codigo));
    if (i >= 0) tiposDemo[i] = { ...tipo };
    else tiposDemo.push({ ...tipo });
  }
  async eliminarTipoIncidencia(codigo: string) {
    tiposDemo = tiposDemo.filter((t) => t.codigo !== codigo);
  }
  async getOpcionesCatalogo(catalogo: CatalogoOpciones) {
    return [...opcionesDemo[catalogo]];
  }
  async guardarOpcionCatalogo(catalogo: CatalogoOpciones, valor: string, original?: string) {
    const limpio = valor.trim();
    if (!limpio) return;
    const lista = opcionesDemo[catalogo];
    const previo = (original || limpio).trim();
    const i = lista.findIndex((v) => v.toLowerCase() === previo.toLowerCase());
    if (i >= 0) lista[i] = limpio;
    else if (!lista.some((v) => v.toLowerCase() === limpio.toLowerCase())) lista.push(limpio);
  }
  async eliminarOpcionCatalogo(catalogo: CatalogoOpciones, valor: string) {
    const objetivo = valor.trim().toLowerCase();
    opcionesDemo[catalogo] = opcionesDemo[catalogo].filter((v) => v.toLowerCase() !== objetivo);
  }
  async crearPerfil(datos: DatosPerfil & { id: string }) {
    const i = perfilesDemo.findIndex((p) => p.id === datos.id);
    if (i >= 0) perfilesDemo[i] = { ...perfilesDemo[i], ...datos, id: datos.id };
    else perfilesDemo.push({ ...datos, id: datos.id });
  }
  async actualizarPerfil(id: string, datos: Partial<DatosPerfil>) {
    perfilesDemo = perfilesDemo.map((p) => p.id === id ? { ...p, ...datos, id } : p);
  }
  async eliminarPerfil(id: string) {
    perfilesDemo = perfilesDemo.map((p) => p.id === id ? { ...p, activo: false } : p);
  }
  async exportarTablas(): Promise<TablaCSV[]> {
    return [
      { nombre: 'perfiles', filas: perfilesDemo.map((p) => ({ ...p })) },
      { nombre: 'Operadores', filas: demoOperadores.map((x) => ({ ...x })) },
      { nombre: 'Incidencias', filas: demoIncidencias.map((x) => ({ ...x })) },
      { nombre: 'Unidades', filas: demoUnidades.map((x) => ({ ...x })) },
      { nombre: 'Estadias', filas: demoEstadias().map((x) => ({ ...x })) },
      { nombre: 'Manivelas', filas: demoPrestamos.map((x) => ({ ...x })) },
      { nombre: 'seguimientos', filas: demoSeguimientos.map((x) => ({ ...x })) },
      { nombre: 'cat_tipos_incidencia', filas: tiposDemo.map((x) => ({ ...x })) },
      {
        nombre: 'cat_opciones',
        filas: (Object.keys(opcionesDemo) as CatalogoOpciones[]).flatMap((catalogo) =>
          opcionesDemo[catalogo].map((valor) => ({ catalogo, valor })))
      },
      { nombre: 'Camaras', filas: demoCamaras.map((x) => ({ ...x })) },
      { nombre: 'Velocidades', filas: demoVelocidades.map((x) => ({ ...x })) }
    ];
  }
  async importarCarga(tabla: TablaCarga, texto: string) {
    const filas = prepararFilasImportacion(tabla, texto).map((f) => normalizarFilaCarga(tabla, f));
    let insertados = 0;
    let actualizados = 0;
    let ignorados = 0;

    const actualizar = <T extends object>(lista: T[], clave: (x: T) => string, nuevo: T) => {
      const k = clave(nuevo);
      if (!k || !k.replace(/\|/g, '').trim()) { ignorados += 1; return; }
      const i = lista.findIndex((x) => clave(x) === k);
      if (i >= 0) {
        lista[i] = { ...lista[i], ...nuevo };
        actualizados += 1;
      } else {
        lista.unshift(nuevo);
        insertados += 1;
      }
    };

    filas.forEach((fila, i) => {
      if (tabla === 'Incidencias') {
        const nueva = aIncidencia(fila, i);
        if (!('estatus' in fila)) {
          const existente = (demoIncidencias as Incidencia[]).find(
            (x) => claveUnicaIncidencia(x) === claveUnicaIncidencia(nueva)
          );
          if (existente) nueva.estatus = existente.estatus;
        }
        actualizar(demoIncidencias as Incidencia[], claveUnicaIncidencia, nueva);
      } else if (tabla === 'Estadias') {
        actualizar(listaEstadiasDemo(), claveUnicaEstadia, aEstadia(fila, i));
      } else if (tabla === 'Velocidades') {
        actualizar(demoVelocidades as EventoVelocidad[], claveUnicaVelocidad, aVelocidad(fila));
      } else if (tabla === 'Camaras') {
        actualizar(demoCamaras as Camara[], (c) => claveColumna(c.id_eco), aCamara(fila));
      } else {
        actualizar(demoUnidades as Unidad[], (u) => claveColumna(u.id_eco), aUnidad(fila));
      }
    });

    return { insertados, ignorados, actualizados };
  }
  async ultimoRespaldo() { return leerRespaldo(); }
  async registrarRespaldo() { return escribirRespaldo(); }
}

/** Proyecto donde vive cada tabla. */
const PROYECTO_TABLA: Record<string, 'kpi' | 'inc'> = {
  Camaras: 'kpi',
  Estadias: 'kpi',
  Unidades: 'kpi',
  Remolques: 'kpi',
  Velocidades: 'kpi',
  Operadores: 'inc',
  Manivelas: 'inc',
  Incidencias: 'inc',
  perfiles: 'inc',
  cat_tipos_incidencia: 'inc',
  seguimientos: 'inc'
};

function normalizarTipo(valor: string) {
  return (valor || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '')
    .toLowerCase().trim().replace(/\s+/g, ' ');
}

class SupabaseDataService implements DataService {
  private inc() {
    const c = getSupabaseIncidencias();
    if (!c) throw new Error('El proyecto Incidencias no está configurado.');
    return c;
  }

  private kpi() {
    const c = getSupabaseKPI();
    if (!c) throw new Error('El proyecto KPI no está configurado.');
    return c;
  }

  private cliente(proyecto: 'kpi' | 'inc'): SupabaseClient {
    return proyecto === 'kpi' ? this.kpi() : this.inc();
  }

  private async paginar(tabla: string, select = '*', tam = 500): Promise<Fila[]> {
    const proyecto = PROYECTO_TABLA[tabla] || 'inc';
    const sb = this.cliente(proyecto);
    const out: Fila[] = [];
    let desde = 0;
    while (true) {
      const { data, error } = await sb.from(tabla).select(select).range(desde, desde + tam - 1);
      if (error) throw error;
      const lote = (data || []) as unknown as Fila[];
      out.push(...lote);
      if (lote.length < tam) break;
      desde += tam;
    }
    return out;
  }

  async getPerfiles() {
    return (await this.paginar('perfiles')).map(aPerfil);
  }

  async getOperadores() {
    const ops = (await this.paginar('Operadores')).map(aOperador).filter((o) => o.id);
    const incs = await this.getIncidencias().catch(() => [] as Incidencia[]);
    const prestamos = await this.paginar('Manivelas').catch(() => [] as Fila[]);
    const indice = indexarOperadores(ops);
    const porOperador = new Map<string, Incidencia[]>();
    incs.forEach((i) => {
      const op = resolverOperadorIncidencia(i, indice);
      if (!op) return;
      const lista = porOperador.get(op.id);
      if (lista) lista.push(i); else porOperador.set(op.id, [i]);
    });

    const materialPor = new Map<string, string>();
    prestamos.forEach((p) => {
      const clave = claveOperador(campo(p, 'NO. EMPLEADO', 'no_empleado', 'id_operador'));
      if (!clave) return;
      const est = campo(p, 'ESTATUS', 'estatus').toLowerCase();
      const actual = materialPor.get(clave);
      if (est === 'reposicion') materialPor.set(clave, '1 vencido');
      else if (!actual) materialPor.set(clave, est === 'prestamo' ? 'Prestado' : 'Al corriente');
    });

    const ahora = new Date();
    return ops.map((o) => {
      const lista = porOperador.get(o.id) || [];
      const delMes = lista.filter((i) => {
        const d = new Date(i.fecha);
        return d.getFullYear() === ahora.getFullYear() && d.getMonth() === ahora.getMonth();
      });
      const abiertas = lista.filter((i) => i.estatus === 'abierta').length;
      const reciente = lista.reduce<Incidencia | null>((ult, i) => {
        if (!ult) return i;
        const t = new Date(i.fecha).getTime();
        const tu = new Date(ult.fecha).getTime();
        return Number.isFinite(t) && (!Number.isFinite(tu) || t > tu) ? i : ult;
      }, null);
      const ultima = reciente ? new Date(reciente.fecha).getTime() : 0;
      const incidenciasMes = delMes.length;
      const puntaje = Math.max(0, 100 - incidenciasMes * 10 - abiertas * 5);
      const semaforo: Semaforo = puntaje < 60 ? 'rojo' : puntaje < 85 ? 'amarillo' : 'verde';
      return {
        ...o,
        unidad: reciente?.unidad || o.unidad || '',
        incidenciasMes,
        abiertas,
        puntaje,
        semaforo,
        ultimaIncidencia: reciente?.fecha || '',
        material: materialPor.get(claveOperador(o.id)) || o.material || 'Al corriente'
      };
    });
  }

  async getUnidades() {
    const filas = await this.paginar('Unidades');
    const unidades = filas.map((f) => aUnidad(f));
    await Promise.all(unidades.map(async (u) => {
      if (u.foto && !/^https?:|^data:/.test(u.foto)) {
        try {
          const { data } = await this.kpi().storage.from('fotos-unidades').createSignedUrl(u.foto, 3600);
          if (data?.signedUrl) u.foto = data.signedUrl;
        } catch { /* sin foto visible */ }
      }
    }));
    return unidades;
  }

  async getRemolques() {
    const filas = await this.paginar('Remolques');
    const remolques = filas.map((f) => aUnidad(f, true));
    await Promise.all(remolques.map(async (u) => {
      if (u.foto && !/^https?:|^data:/.test(u.foto)) {
        try {
          const { data } = await this.kpi().storage.from('fotos-unidades').createSignedUrl(u.foto, 3600);
          if (data?.signedUrl) u.foto = data.signedUrl;
        } catch { /* sin foto visible */ }
      }
    }));
    return sinDuplicados(remolques, (u) => claveColumna(u.id_eco));
  }

  async getIncidencias(desde?: string, hasta?: string) {
    const filas = await this.paginar('Incidencias');
    const incidencias = sinDuplicados(
      filas.map((f, i) => aIncidencia(f, i)).sort(
        (a, b) => new Date(b.fecha).getTime() - new Date(a.fecha).getTime()
      ),
      claveUnicaIncidencia
    );
    if (!desde && !hasta) return incidencias;
    return incidencias.filter((i) => {
      const f = i.fecha.slice(0, 10);
      return (!desde || f >= desde) && (!hasta || f <= hasta);
    });
  }

  async getSeguimientos(idIncidencia?: string) {
    let q = this.inc().from('seguimientos').select('*');
    if (idIncidencia) q = q.eq('id_incidencia', idIncidencia);
    const { data, error } = await q.order('fecha_hora', { ascending: false }).range(0, 999);
    if (error) throw error;
    return (data || []) as unknown as Seguimiento[];
  }

  async getEstadias() {
    return sinDuplicados((await this.paginar('Estadias')).map((f, i) => aEstadia(f, i)), claveUnicaEstadia);
  }

  async getCamaras() {
    const filas = (await this.paginar('Camaras')).map(aCamara);
    const vistas = new Set<string>();
    return filas.filter((c) => {
      const k = claveColumna(c.id_eco || '');
      if (!k) return true;
      if (vistas.has(k)) return false;
      vistas.add(k);
      return true;
    });
  }

  async getVelocidades() {
    return sinDuplicados((await this.paginar('Velocidades')).map(aVelocidad), claveUnicaVelocidad);
  }

  async getTiposIncidencia() {
    const sb = this.inc();
    let data: Fila[] | null = null;
    let error: unknown = null;
    const conSeveridad = await sb
      .from('cat_tipos_incidencia')
      .select('codigo,descripcion,critica,severidad')
      .order('descripcion');
    data = (conSeveridad.data || null) as unknown as Fila[] | null;
    error = conSeveridad.error;
    if (error || !data) {
      const base = await sb
        .from('cat_tipos_incidencia')
        .select('codigo,descripcion,critica')
        .order('descripcion');
      if (base.error) return [];
      data = (base.data || []) as unknown as Fila[];
    }
    return data.map((t) => {
      const sev = claveColumna(campo(t, 'severidad'));
      const severidad: TipoIncidencia['severidad'] =
        sev === 'bajo' || sev === 'medio' || sev === 'critico' ? sev : (t.critica ? 'critico' : 'medio');
      return {
        codigo: String(t.codigo ?? ''),
        descripcion: String(t.descripcion ?? ''),
        critica: severidad === 'critico' || t.critica === true,
        severidad
      } as TipoIncidencia;
    });
  }

  async getScorecard(idOperador: string) {
    const incs = await this.getIncidencias().catch(() => [] as Incidencia[]);
    const ahora = new Date();
    const desde = new Date(ahora.getFullYear(), ahora.getMonth(), 1).getTime();
    const rec = incs.filter((i) => {
      const enlazado = (i.id_operador || '').trim() || (i.no_empleado || '').trim();
      return claveOperador(enlazado) === claveOperador(idOperador)
        && new Date(i.fecha).getTime() >= desde;
    });
    if (rec.length === 0) {
      const { data: op } = await this.inc()
        .from('Operadores')
        .select('OPERADOR')
        .eq('"NO. EMPLEADO"', idOperador)
        .maybeSingle();
      if (!op) return null;
    }
    let nombre = rec[0]?.operador || '';
    if (!nombre) {
      const { data: op } = await this.inc()
        .from('Operadores')
        .select('OPERADOR')
        .eq('"NO. EMPLEADO"', idOperador)
        .maybeSingle();
      nombre = String(op?.OPERADOR ?? '');
    }
    const c = (t: string) => rec.filter((i) => normalizarTipo(i.tipo) === normalizarTipo(t)).length;
    return {
      id_operador: idOperador,
      nombre,
      total_90: rec.length,
      camara_tapada: c('Cám. tapada'),
      paradas_no_aut: c('Parada no autorizada'),
      desvios: c('Desvío'),
      percance: c('Percance'),
      robo_consumado: c('Robo consumado'),
      robo_parcial: c('Robo parcial'),
      cristalazo: c('Cristalazo'),
      volcadura: c('Volcadura'),
      vandalismo: c('Vandalismo')
    } satisfies Scorecard90;
  }

  async crearOperador(datos: { id: string; nombre: string }) {
    const { error } = await this.inc()
      .from('Operadores')
      .insert({
        'NO. EMPLEADO': datos.id,
        'OPERADOR': datos.nombre,
        'TELEFONO': '',
        'CONTACTO': '',
        'PARENTESCO': ''
      } as never);
    if (error) throw error;
    return {
      id: datos.id, nombre: datos.nombre, unidad: '', semaforo: 'verde', puntaje: 100,
      incidenciasMes: 0, ultimaIncidencia: '', abiertas: 0, material: 'Al corriente',
      telefono: '', contacto: '', parentesco: '', base: ''
    } satisfies Operador;
  }

  async actualizarOperador(id: string, datos: { telefono: string; contacto: string; parentesco: string }) {
    const { error } = await this.inc()
      .from('Operadores')
      .update({
        'TELEFONO': datos.telefono,
        'CONTACTO': datos.contacto,
        'PARENTESCO': datos.parentesco
      } as never)
      .eq('"NO. EMPLEADO"', id);
    if (error) throw error;
  }

  async getPrestamos(idOperador: string) {
    const { data, error } = await this.inc()
      .from('Manivelas')
      .select('*')
      .eq('"NO. EMPLEADO"', idOperador);
    if (error) throw error;
    return (data || []).map((f) => aPrestamo(f as Fila)).sort((a, b) => {
      const ta = a.fecha_entrega ? new Date(a.fecha_entrega).getTime() : (a.fecha_prestamo ? new Date(a.fecha_prestamo).getTime() : 0);
      const tb = b.fecha_entrega ? new Date(b.fecha_entrega).getTime() : (b.fecha_prestamo ? new Date(b.fecha_prestamo).getTime() : 0);
      return tb - ta;
    });
  }

  async crearPrestamo(datos: DatosPrestamo) {
    const { error } = await this.inc().from('Manivelas').insert({
      'OPERADOR': datos.operador,
      'NO. EMPLEADO': datos.no_empleado,
      'FECHA DE PRESTAMO': datos.fecha_prestamo || null,
      'CONDICIONES DEL PRESTAMO': datos.condiciones_prestamo,
      'FECHA DE ENTREGA': datos.fecha_entrega || null,
      'CONDICIONES DE LA ENTREGA': datos.condiciones_entrega,
      'ESTATUS': datos.estatus,
      'COMENTARIOS': datos.comentario
    } as never);
    if (error) throw error;
  }

  async crearIncidencia(datos: DatosNuevaIncidencia) {
    const fecha = new Date(datos.fecha);
    const dos = (n: number) => String(n).padStart(2, '0');
    const fechaTxt = Number.isNaN(fecha.getTime())
      ? fechaTexto(datos.fecha)
      : `${fecha.getFullYear()}-${dos(fecha.getMonth() + 1)}-${dos(fecha.getDate())}`;
    const horaTxt = datos.hora || (Number.isNaN(fecha.getTime())
      ? ''
      : `${dos(fecha.getHours())}:${dos(fecha.getMinutes())}`);
    const coordenadas = datos.coordenadas
      || (datos.lat || datos.lng ? `${datos.lat}, ${datos.lng}` : '');
    const { data: authData } = await this.inc().auth.getUser();
    const { data, error } = await this.inc().from('Incidencias').insert({
      'OPERADOR': datos.operador,
      'NO. EMPLEADO': datos.no_empleado || datos.id_operador,
      'FECHA': fechaTxt,
      'HORA': horaTxt,
      'INCIDENCIA': datos.tipo,
      'UNIDAD': datos.unidad,
      'REMOLQUE 1': datos.remolque_1 || '',
      'REMOLQUE 2': datos.remolque_2 || '',
      'UBICACION': datos.ubicacion || datos.corredor || '',
      'COORDENADAS': coordenadas,
      'TIPO DE CONTACTO': datos.tipo_contacto || '',
      '¿OP CONTESTO?': datos.contesto || '',
      'COMENTARIOS': datos.comentarios || '',
      'NO. DE SINIESTRO': datos.no_siniestro || '',
      'AJUSTADOR': datos.ajustador || '',
      'RESPONSABILIDAD': datos.responsabilidad || '',
      'CARGO A CUENTA DE': datos.genera_costo || '',
      'estatus': 'abierta',
      'causa_raiz': '',
      'accion_correctiva': '',
      'validacion_supervisor': '',
      'creado_por': authData.user?.id || null
    } as never).select('*').single();
    if (error || !data) throw error || new Error('No se pudo guardar la incidencia.');
    return aIncidencia(data as Fila);
  }

  async guardarSeguimiento(s: NuevoSeguimiento) {
    const { data, error } = await this.inc()
      .from('seguimientos')
      .insert({ ...s, tipo: s.tipo || 'seguimiento' } as never)
      .select()
      .single();
    if (error) throw error;
    return data as unknown as Seguimiento;
  }

  async cerrarIncidencia(
    id: string,
    causa: string,
    accion: string,
    validacion: string,
    extra: DatosCierreIncidencia = {}
  ) {
    const sb = this.inc();
    const { data: authData } = await sb.auth.getUser();
    const actor = authData.user?.id || null;
    let coordinador = authData.user?.email || 'Coordinador';
    if (actor) {
      const { data: perfil } = await sb.from('perfiles').select('nombre').eq('id', actor).maybeSingle();
      if (perfil?.nombre) coordinador = String(perfil.nombre);
    }
    const ahora = new Date().toISOString();
    const payload: Record<string, unknown> = {
      'estatus': 'cerrada',
      'causa_raiz': causa,
      'accion_correctiva': accion,
      'validacion_supervisor': validacion,
      'actualizado_en': ahora,
      'actualizado_por': actor
    };
    if (extra.area_escalamiento) {
      payload['area_escalamiento'] = extra.area_escalamiento;
      payload['escalada_en'] = ahora;
      payload['atendida_en'] = null;
      payload['tiempo_atencion_ms'] = null;
    }
    if (extra.estatus_final) payload['estatus_final'] = extra.estatus_final;
    if (extra.no_siniestro) payload['NO. DE SINIESTRO'] = extra.no_siniestro;
    if (extra.ajustador) payload['AJUSTADOR'] = extra.ajustador;
    if (extra.genera_costo) payload['CARGO A CUENTA DE'] = extra.genera_costo;
    const { error } = await sb.from('Incidencias').update(payload as never).eq('id', id);
    if (error) throw error;
    const { error: errSeg } = await sb.from('seguimientos').insert({
      id_incidencia: id,
      fecha_hora: ahora,
      coordinador,
      canal: 'Cierre',
      contesto: true,
      version_operador: '',
      paso_protocolo: 'Cierre de incidencia',
      cumple: true,
      validacion: 'coincide',
      siguiente_paso: accion,
      responsable: coordinador,
      fecha_limite: ahora,
      tipo: 'cierre',
      causa_raiz: causa,
      accion_correctiva: accion,
      validacion_supervisor: validacion,
      area_escalamiento: extra.area_escalamiento || null,
      estatus_final: extra.estatus_final || null
    } as never);
    if (errSeg) {
      throw new Error('La incidencia se cerró, pero no se pudo guardar el seguimiento de cierre: '
        + errSeg.message + '. Ejecuta supabase/2_proyectos/inc_04_seguimientos.sql.');
    }
  }

  async marcarAtendida(id: string) {
    const sb = this.inc();
    const { data, error: lecturaError } = await sb
      .from('Incidencias')
      .select('escalada_en')
      .eq('id', id)
      .single();
    if (lecturaError) throw lecturaError;
    const escalada = Date.parse(String(data?.escalada_en || ''));
    if (!Number.isFinite(escalada)) {
      throw new Error('La incidencia no tiene una fecha de escalamiento válida.');
    }
    const atendida = new Date();
    const { error } = await sb
      .from('Incidencias')
      .update({
        'atendida_en': atendida.toISOString(),
        'tiempo_atencion_ms': Math.max(0, atendida.getTime() - escalada)
      } as never)
      .eq('id', id);
    if (error) throw error;
  }

  async actualizarEstatusFinalEscalamiento(id: string, estatus: string) {
    const sb = this.inc();
    const { data, error: lecturaError } = await sb
      .from('Incidencias')
      .select('area_escalamiento,escalada_en')
      .eq('id', id)
      .single();
    if (lecturaError) throw lecturaError;
    if (!data?.area_escalamiento || !Number.isFinite(Date.parse(String(data.escalada_en || '')))) {
      throw new Error('La incidencia no tiene un escalamiento registrado.');
    }
    const { error } = await sb
      .from('Incidencias')
      .update({ estatus_final: estatus, actualizado_en: new Date().toISOString() } as never)
      .eq('id', id);
    if (error) throw error;
  }

  async actualizarSiniestroIncidencia(id: string, datos: { no_siniestro?: string; ajustador?: string }) {
    const { data: authData } = await this.inc().auth.getUser();
    const payload: Record<string, unknown> = {
      'actualizado_en': new Date().toISOString(),
      'actualizado_por': authData.user?.id || null
    };
    if (datos.no_siniestro !== undefined) payload['NO. DE SINIESTRO'] = datos.no_siniestro;
    if (datos.ajustador !== undefined) payload['AJUSTADOR'] = datos.ajustador;
    const { error } = await this.inc().from('Incidencias').update(payload as never).eq('id', id);
    if (error) throw error;
  }

  async vincularIncidencias(actualizaciones: VinculacionIncidencia[]) {
    const resultado: ResultadoVinculacion = { vinculadas: 0, errores: 0, primerError: '', primerCodigo: '' };
    if (actualizaciones.length === 0) return resultado;
    const porOperador = new Map<string, string[]>();
    actualizaciones.forEach(({ id, id_operador }) => {
      const ids = porOperador.get(id_operador);
      if (ids) ids.push(id); else porOperador.set(id_operador, [id]);
    });
    for (const [idOperador, ids] of porOperador) {
      for (let i = 0; i < ids.length; i += 100) {
        const lote = ids.slice(i, i + 100);
        const { error } = await this.inc()
          .from('Incidencias')
          .update({ 'NO. EMPLEADO': idOperador } as never)
          .in('id', lote);
        if (error) {
          resultado.errores += lote.length;
          if (!resultado.primerError) {
            resultado.primerError = error.message;
            resultado.primerCodigo = (error as { code?: string }).code || '';
          }
        } else {
          resultado.vinculadas += lote.length;
        }
      }
    }
    return resultado;
  }

  async guardarFotoUnidad(id: string, dataUrl: string, tabla: TablaUnidad = 'Unidades') {
    const sb = this.kpi();
    const blob = await (await fetch(dataUrl)).blob();
    const ext = blob.type.includes('png') ? 'png' : 'jpg';
    const path = id + '.' + ext;
    const { error } = await sb.storage
      .from('fotos-unidades')
      .upload(path, blob, { upsert: true, contentType: blob.type });
    if (error) throw error;
    const { data: publica } = sb.storage.from('fotos-unidades').getPublicUrl(path);
    const url = publica.publicUrl;
    const { error: errFila } = await sb.from(tabla).update({ 'URL IMAGEN': url } as never).eq('ECO', id);
    if (errFila) throw errFila;
  }

  async guardarUnidad(datos: DatosUnidad, tabla?: TablaUnidad) {
    const eco = datos.id_eco.trim();
    if (!eco) throw new Error('El ECO es obligatorio.');
    const destino: TablaUnidad = tabla
      || (/remolq/i.test(datos.tipo || '') || /^R[\s-]/i.test(eco) ? 'Remolques' : 'Unidades');
    const sb = this.kpi();
    const fila = aFilaUnidad(datos);
    // Compara el ECO sin distinguir mayúsculas ni espacios para no duplicar.
    const existentes = await this.paginar(destino);
    const actual = existentes.find((f) =>
      claveColumna(valorTexto(f['ECO'])) === claveColumna(eco));
    if (actual) {
      const { error } = await sb.from(destino)
        .update(fila as never)
        .eq('ECO', valorTexto(actual['ECO']));
      if (error) throw error;
      return;
    }
    const { error: errInsert } = await sb.from(destino).insert(fila as never);
    if (errInsert) throw errInsert;
  }

  async guardarTipoIncidencia(tipo: TipoIncidencia, original?: string) {
    const sb = this.inc();
    const fila = {
      codigo: tipo.codigo,
      descripcion: tipo.descripcion,
      critica: tipo.severidad === 'critico',
      severidad: tipo.severidad
    };
    if (original && original !== tipo.codigo) {
      const { error } = await sb.from('cat_tipos_incidencia').update(fila as never).eq('codigo', original);
      if (error) throw error;
      return;
    }
    const { error } = await sb.from('cat_tipos_incidencia').upsert(fila as never, { onConflict: 'codigo' });
    if (error) throw error;
  }

  async eliminarTipoIncidencia(codigo: string) {
    const { error } = await this.inc().from('cat_tipos_incidencia').delete().eq('codigo', codigo);
    if (error) throw error;
  }

  async getOpcionesCatalogo(catalogo: CatalogoOpciones) {
    const { data, error } = await this.inc()
      .from('cat_opciones')
      .select('valor')
      .eq('catalogo', catalogo)
      .order('valor');
    if (error || !data || data.length === 0) return opcionesCatalogoPorDefecto(catalogo);
    const vistos = new Set<string>();
    const salida: string[] = [];
    (data as Fila[]).forEach((f) => {
      const valor = String(f.valor ?? '').trim();
      const clave = valor.toLowerCase();
      if (!valor || vistos.has(clave)) return;
      vistos.add(clave);
      salida.push(valor);
    });
    return salida.length ? salida : opcionesCatalogoPorDefecto(catalogo);
  }

  async guardarOpcionCatalogo(catalogo: CatalogoOpciones, valor: string, original?: string) {
    const limpio = valor.trim();
    if (!limpio) return;
    const sb = this.inc();
    if (original && original.trim().toLowerCase() !== limpio.toLowerCase()) {
      const { error } = await sb.from('cat_opciones')
        .update({ valor: limpio } as never)
        .eq('catalogo', catalogo)
        .eq('valor', original.trim());
      if (error) throw error;
      return;
    }
    const { error } = await sb.from('cat_opciones')
      .upsert({ catalogo, valor: limpio } as never, { onConflict: 'catalogo,valor' });
    if (error) throw error;
  }

  async eliminarOpcionCatalogo(catalogo: CatalogoOpciones, valor: string) {
    const { error } = await this.inc().from('cat_opciones')
      .delete()
      .eq('catalogo', catalogo)
      .eq('valor', valor);
    if (error) throw error;
  }

  async crearPerfil(datos: DatosPerfil & { id: string }) {
    const { error } = await this.inc()
      .from('perfiles')
      .upsert(datos as never, { onConflict: 'id' });
    if (error) throw error;
  }

  async actualizarPerfil(id: string, datos: Partial<DatosPerfil>) {
    const { error } = await this.inc().from('perfiles').update(datos as never).eq('id', id);
    if (error) throw error;
  }

  /** No se borra la cuenta de Auth: solo se inactiva el perfil. */
  async eliminarPerfil(id: string) {
    const { error } = await this.inc().from('perfiles').update({ activo: false } as never).eq('id', id);
    if (error) throw error;
  }

  async exportarTablas(): Promise<TablaCSV[]> {
    const kpi = ['Camaras', 'Estadias', 'Unidades', 'Velocidades'];
    const inc = [
      'perfiles', 'Operadores', 'Manivelas', 'Incidencias', 'seguimientos',
      'cat_tipos_incidencia', 'cat_opciones'
    ];
    const salida: TablaCSV[] = [];
    for (const nombre of kpi) {
      const filas = await this.paginar(nombre);
      salida.push({ nombre, filas });
    }
    for (const nombre of inc) {
      const filas = await this.paginar(nombre);
      salida.push({ nombre, filas });
    }
    return salida;
  }

  /**
   * Unidades: nunca duplica. Inserta solo ECO nuevos y actualiza únicamente
   * las columnas que realmente cambiaron en el CSV.
   */
  private async importarUnidades(filas: Fila[]): Promise<ResultadoImportacion> {
    const sb = this.kpi();
    const existentes = await this.paginar('Unidades');
    const porEco = new Map<string, Fila>();
    existentes.forEach((f) => {
      const eco = valorTexto(f['ECO']);
      if (eco) porEco.set(claveColumna(eco), f);
    });

    let insertados = 0;
    let actualizados = 0;
    let ignorados = 0;
    const vistos = new Set<string>();

    for (const fila of filas) {
      const eco = valorTexto(fila['ECO']);
      if (!eco) { ignorados += 1; continue; }
      const clave = claveColumna(eco);
      if (vistos.has(clave)) { ignorados += 1; continue; }
      vistos.add(clave);

      const actual = porEco.get(clave);
      if (!actual) {
        const { error } = await sb.from('Unidades')
          .insert({ ...fila, 'ECO': eco } as never);
        if (error) throw error;
        insertados += 1;
        continue;
      }

      const cambios: Fila = {};
      Object.keys(fila).forEach((columna) => {
        if (columna === 'ECO') return;
        if (valorTexto(fila[columna]) !== valorTexto(actual[columna])) cambios[columna] = fila[columna];
      });
      if (Object.keys(cambios).length === 0) { ignorados += 1; continue; }

      const { error } = await sb.from('Unidades')
        .update(cambios as never)
        .eq('ECO', valorTexto(actual['ECO']));
      if (error) throw error;
      actualizados += 1;
    }

    return { insertados, ignorados, actualizados };
  }

  /**
   * Importa sin duplicar: usa la firma de negocio de cada tabla para decidir
   * entre actualizar una fila existente o insertar una nueva. También descarta
   * filas repetidas dentro del mismo archivo.
   */
  private async importarConClave(
    tabla: TablaCarga,
    filas: Fila[]
  ): Promise<ResultadoImportacion> {
    const claves = CLAVES_IMPORTACION[tabla];
    const sb = this.cliente(PROYECTO_TABLA[tabla] || 'inc');
    const existentes = await this.paginar(tabla);
    const mapa = new Map<string, Fila>();
    existentes.forEach((f) => {
      const k = claveFila(normalizarFilaCarga(tabla, f), claves);
      if (k.replace(/\|/g, '').trim() && !mapa.has(k)) mapa.set(k, f);
    });

    let insertados = 0;
    let actualizados = 0;
    let ignorados = 0;
    const nuevas: Fila[] = [];
    const vistas = new Set<string>();

    for (const fila of filas) {
      const k = claveFila(fila, claves);
      if (!k.replace(/\|/g, '').trim()) { ignorados += 1; continue; }
      if (vistas.has(k)) { ignorados += 1; continue; }
      vistas.add(k);

      const actual = mapa.get(k);
      if (!actual) { nuevas.push(fila); continue; }

      const cambios: Fila = {};
      Object.keys(fila).forEach((col) => {
        if (col === 'id') return;
        if (valorTexto(fila[col]) !== valorTexto(actual[col])) cambios[col] = fila[col];
      });
      if (Object.keys(cambios).length === 0) { ignorados += 1; continue; }

      let q = sb.from(tabla).update(cambios as never);
      if (valorTexto(actual['id'])) {
        q = q.eq('id', actual['id'] as never);
      } else {
        for (const c of claves) {
          q = actual[c] === null || actual[c] === undefined
            ? q.is(c, null)
            : q.eq(c, actual[c] as never);
        }
      }
      const { error } = await q;
      if (error) throw error;
      actualizados += 1;
    }

    for (let i = 0; i < nuevas.length; i += 200) {
      const lote = nuevas.slice(i, i + 200);
      const { error } = await sb.from(tabla).insert(lote as never);
      if (error) throw error;
      insertados += lote.length;
    }

    return { insertados, ignorados, actualizados };
  }

  async importarCarga(tabla: TablaCarga, texto: string) {
    let filas = prepararFilasImportacion(tabla, texto)
      .map((f) => normalizarFilaCarga(tabla, f));
    if (filas.length === 0) return { insertados: 0, ignorados: 0, actualizados: 0 };

    if (tabla === 'Unidades') {
      filas = filas
        .map((f) => ({ ...f, 'ECO': String(f['ECO'] ?? '').trim() }))
        .filter((f) => f['ECO'] !== '');
      return this.importarUnidades(filas);
    }

    if (tabla === 'Camaras') {
      filas = filas
        .map((f) => ({ ...f, 'Unidad': String(f['Unidad'] ?? '').trim() }))
        .filter((f) => f['Unidad'] !== '');
    }

    return this.importarConClave(tabla, filas);
  }

  async ultimoRespaldo() { return leerRespaldo(); }
  async registrarRespaldo() { return escribirRespaldo(); }
}

const impl: DataService = supabaseConfigurado ? new SupabaseDataService() : new DemoDataService();

/** Todas las operaciones pasan por medir() para avisar de latencia del plan gratuito. */
export const dataService: DataService = {
  getPerfiles: () => medir('Perfiles', () => impl.getPerfiles()),
  getOperadores: () => medir('Operadores', () => impl.getOperadores()),
  getUnidades: () => medir('Unidades', () => impl.getUnidades()),
  getRemolques: () => medir('Remolques', () => impl.getRemolques()),
  getIncidencias: (desde, hasta) => medir('Incidencias', () => impl.getIncidencias(desde, hasta)),
  getSeguimientos: (idIncidencia) => medir('Seguimientos', () => impl.getSeguimientos(idIncidencia)),
  getEstadias: () => medir('Estadías', () => impl.getEstadias()),
  getCamaras: () => medir('Cámaras', () => impl.getCamaras()),
  getVelocidades: () => medir('Velocidades', () => impl.getVelocidades()),
  getTiposIncidencia: () => medir('Tipos', () => impl.getTiposIncidencia()),
  getScorecard: (idOperador) => medir('Scorecard', () => impl.getScorecard(idOperador)),
  crearOperador: (datos) => mutar('Nuevo operador', 'Operadores', () => impl.crearOperador(datos)),
  actualizarOperador: (id, datos) => mutar('Editar operador', 'Operadores', () => impl.actualizarOperador(id, datos)),
  getPrestamos: (idOperador) => medir('Prestamos', () => impl.getPrestamos(idOperador)),
  crearPrestamo: (datos) => mutar('Prestamo material', 'Manivelas', () => impl.crearPrestamo(datos)),
  crearIncidencia: (datos) => mutar('Nueva incidencia', 'Incidencias', () => impl.crearIncidencia(datos)),
  guardarSeguimiento: (s) => mutar('Guardar seguimiento', 'seguimientos', () => impl.guardarSeguimiento(s)),
  cerrarIncidencia: (id, causa, accion, validacion, extra) => mutar('Cerrar incidencia', 'seguimientos', () => impl.cerrarIncidencia(id, causa, accion, validacion, extra)),
  marcarAtendida: (id) => mutar('Marcar atendida', 'Incidencias', () => impl.marcarAtendida(id)),
  actualizarEstatusFinalEscalamiento: (id, estatus) => mutar('Actualizar estatus final', 'Incidencias', () => impl.actualizarEstatusFinalEscalamiento(id, estatus)),
  actualizarSiniestroIncidencia: (id, datos) => mutar('Actualizar siniestro', 'Incidencias', () => impl.actualizarSiniestroIncidencia(id, datos)),
  vincularIncidencias: (actualizaciones) => mutar('Vincular incidencias', 'Incidencias', () => impl.vincularIncidencias(actualizaciones)),
  guardarFotoUnidad: (id, dataUrl, tabla) => medir('Guardar foto', () => impl.guardarFotoUnidad(id, dataUrl, tabla)),
  guardarUnidad: (datos, tabla) => mutar('Guardar unidad', tabla || 'Unidades', () => impl.guardarUnidad(datos, tabla)),
  guardarTipoIncidencia: (tipo, original) => mutar('Guardar tipo', 'cat_tipos_incidencia', () => impl.guardarTipoIncidencia(tipo, original)),
  eliminarTipoIncidencia: (codigo) => mutar('Eliminar tipo', 'cat_tipos_incidencia', () => impl.eliminarTipoIncidencia(codigo)),
  getOpcionesCatalogo: (catalogo) => medir('Catálogo', () => impl.getOpcionesCatalogo(catalogo)),
  guardarOpcionCatalogo: (catalogo, valor, original) => mutar('Guardar opción', 'cat_opciones', () => impl.guardarOpcionCatalogo(catalogo, valor, original)),
  eliminarOpcionCatalogo: (catalogo, valor) => mutar('Eliminar opción', 'cat_opciones', () => impl.eliminarOpcionCatalogo(catalogo, valor)),
  crearPerfil: (datos) => mutar('Nuevo perfil', 'perfiles', () => impl.crearPerfil(datos)),
  actualizarPerfil: (id, datos) => mutar('Editar perfil', 'perfiles', () => impl.actualizarPerfil(id, datos)),
  eliminarPerfil: (id) => mutar('Eliminar perfil', 'perfiles', () => impl.eliminarPerfil(id)),
  exportarTablas: () => medir('Respaldo', () => impl.exportarTablas()),
  importarCarga: (tabla, texto) => mutar('Cargar CSV', tabla, () => impl.importarCarga(tabla, texto)),
  ultimoRespaldo: () => medir('Último respaldo', () => impl.ultimoRespaldo()),
  registrarRespaldo: () => medir('Registrar respaldo', () => impl.registrarRespaldo())
};

export const modoDemo = !supabaseConfigurado;
