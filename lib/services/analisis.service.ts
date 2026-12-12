import 'server-only';

import type { FilaIncidencia } from '@/lib/types/operacion';
import type { FilaAnalisis } from '@/lib/types/flota';
import { claveMes, leerFecha } from '@/components/ficha-360/comunes';
import { TABLAS, col, leerTodo } from './base';
import { requerirContexto } from './contexto';
import { listarOpciones } from './catalogos.service';
import { leerTablaAnalisis } from './flota.service';

/**
 * Módulo Análisis: indicadores operativos de TODA la flota.
 *
 *   INCIDENCIAS (Operación)  -> KPIs, tendencia, tipo, área, siniestralidad
 *   SEGUIMIENTOS (Operación) -> tiempos de atención
 *   ESTADIAS / VELOCIDADES (Flota) -> telemetría del período
 *
 * Todo se calcula en el servidor; la pantalla solo recibe agregados.
 */

export const SIN_AREA = 'Sin asignar';
export const PERIODOS_ANALISIS = [
  { clave: '30', nombre: 'Últimos 30 días', dias: 30 },
  { clave: '90', nombre: 'Últimos 90 días', dias: 90 },
  { clave: '180', nombre: 'Últimos 6 meses', dias: 180 },
  { clave: '365', nombre: 'Último año', dias: 365 },
  { clave: 'todo', nombre: 'Todo el histórico', dias: null }
] as const;
export type ClavePeriodo = (typeof PERIODOS_ANALISIS)[number]['clave'];

export interface FiltrosAnalisis {
  periodo: ClavePeriodo;
  /** null = todas las áreas; SIN_AREA = incidencias sin área asignada. */
  area: string | null;
}

export interface Rebanada {
  etiqueta: string;
  valor: number;
}

export interface TiempoAtencion {
  /** Mediana en minutos (null si no hay muestras). */
  medianaMin: number | null;
  promedioMin: number | null;
  muestras: number;
}

export interface ResumenEstadias {
  total: number;
  noAutorizadas: number;
  duracionPromedioMin: number | null;
  horasTotales: number;
}

export interface ResumenVelocidades {
  total: number;
  sobre120: number;
  maxima: number | null;
  promedio: number | null;
}

export interface Analisis {
  filtros: FiltrosAnalisis;
  /** Inicio del período (ISO) o null en "Todo el histórico". */
  desde: string | null;
  hasta: string;
  areas: string[];
  kpis: {
    total: number;
    criticas: number;
    abiertas: number;
    cerradas: number;
    conCosto: number;
    /** Números de siniestro distintos. */
    siniestros: number;
    incidenciasConSiniestro: number;
    primeraAtencion: TiempoAtencion;
    resolucion: TiempoAtencion;
  };
  tendencia: { mes: string; valor: number }[];
  porTipo: Rebanada[];
  porArea: Rebanada[];
  responsabilidad: Rebanada[];
  dictamenCosto: Rebanada[];
  /** Incidencias excluidas porque su FECHA no se pudo interpretar. */
  sinFecha: number;
  estadias: ResumenEstadias | null;
  velocidades: ResumenVelocidades | null;
  avisos: string[];
}

const DIA = 86_400_000;

/* ───────── Normalización ───────── */

export const sinAcentos = (s: string) => s.normalize('NFD').replace(/[̀-ͯ]/g, '');
export const claveTexto = (v: unknown) => sinAcentos(String(v ?? '')).replace(/\s+/g, ' ').trim().toUpperCase();
export const VACIOS = new Set(['', 'ND', 'N/D', 'NA', 'N/A', 'NULL', '-', '--', '0', 'SIN', 'S/N', 'NINGUNO']);

/** "PERCANCE" -> "Percance"; respeta valores ya capitalizados ("Cámara cubierta"). */
export function legible(v: string): string {
  const t = v.replace(/\s+/g, ' ').trim();
  if (t !== t.toUpperCase()) return t[0].toUpperCase() + t.slice(1);
  return t.charAt(0) + t.slice(1).toLowerCase();
}

/** Momento de la incidencia: FECHA (+ HORA, hora de México) o, si no hay FECHA, creado_en. */
export function momentoIncidencia(f: Pick<FilaIncidencia, 'FECHA' | 'HORA' | 'creado_en'>): number | null {
  const l = leerFecha(f['FECHA']);
  if (l) {
    if (l.conHora) return l.fecha.getTime();
    const h = String(f['HORA'] ?? '').trim().match(/^(\d{1,2}):(\d{2})/);
    const d = l.fecha;
    // México centro: UTC-6 todo el año desde 2022.
    return h && +h[1] < 24
      ? Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate(), +h[1] + 6, +h[2])
      : d.getTime();
  }
  return f['FECHA'] ? null : (leerFecha(f.creado_en)?.fecha.getTime() ?? null);
}

export function siniestroValido(v: unknown): string | null {
  const k = claveTexto(v).replace(/\s/g, '');
  return k && !VACIOS.has(k) ? k : null;
}

export function responsabilidad(v: unknown): string {
  const k = claveTexto(v);
  if (VACIOS.has(k)) return 'Sin dictamen';
  if (k === 'RESPONSABLE') return 'Responsable';
  if (k === 'NO RESPONSABLE') return 'No responsable';
  if (k === 'AFECTADO') return 'Afectado';
  if (k === 'COMPARTIDA' || k === 'CORRESPONSABLE') return 'Compartida';
  return legible(String(v));
}

export function dictamenCosto(v: unknown): string {
  const k = claveTexto(v);
  if (VACIOS.has(k)) return 'Sin dato';
  if (k === 'CON COSTO') return 'Con costo';
  if (k === 'SIN COSTO') return 'Sin costo';
  return legible(String(v));
}

export const esCritica = (p: unknown) => claveTexto(p) === 'CRITICA';
export const esCerrada = (e: unknown) => {
  const k = claveTexto(e);
  return k.startsWith('CERRAD') || k === 'ATENDIDA' || k === 'ATENDIDO';
};

/** Cuenta por etiqueta (insensible a mayúsculas/acentos) y ordena de mayor a menor. */
export function contar(valores: string[], limite?: number, resto = 'Otros'): Rebanada[] {
  const mapa = new Map<string, Rebanada>();
  for (const v of valores) {
    const k = claveTexto(v);
    const r = mapa.get(k);
    if (r) r.valor += 1;
    else mapa.set(k, { etiqueta: v, valor: 1 });
  }
  const lista = [...mapa.values()].sort((a, b) => b.valor - a.valor || a.etiqueta.localeCompare(b.etiqueta, 'es'));
  if (!limite || lista.length <= limite) return lista;
  const visibles = lista.slice(0, limite - 1);
  const otros = lista.slice(limite - 1).reduce((s, r) => s + r.valor, 0);
  const existente = visibles.find((r) => claveTexto(r.etiqueta) === claveTexto(resto));
  if (existente) existente.valor += otros;
  else visibles.push({ etiqueta: resto, valor: otros });
  return visibles;
}

export function estadistica(muestras: number[]): TiempoAtencion {
  if (!muestras.length) return { medianaMin: null, promedioMin: null, muestras: 0 };
  const o = [...muestras].sort((a, b) => a - b);
  const m = o.length >> 1;
  return {
    medianaMin: o.length % 2 ? o[m] : (o[m - 1] + o[m]) / 2,
    promedioMin: o.reduce((s, x) => s + x, 0) / o.length,
    muestras: o.length
  };
}

/* ───────── Tablas de Flota (columnas heredadas de CSV) ───────── */

const claveColumna = (s: string) => sinAcentos(s).toLowerCase().replace(/[^a-z0-9%]/g, '');

/**
 * Valor de la columna buscada (sin importar mayúsculas, acentos ni espacios).
 * Respeta el orden de `nombres`: el primero que exista con valor gana, aunque
 * en la fila aparezca después (p. ej. "Velocidad" antes que "Velocidad maxima").
 */
export function campo(f: FilaAnalisis, ...nombres: string[]): unknown {
  const porClave = new Map<string, unknown>();
  for (const [k, v] of Object.entries(f)) {
    const c = claveColumna(k);
    if (v !== null && v !== '' && !porClave.has(c)) porClave.set(c, v);
  }
  for (const n of nombres) {
    const v = porClave.get(claveColumna(n));
    if (v !== undefined) return v;
  }
  return null;
}

export function numero(v: unknown): number | null {
  if (typeof v === 'number') return Number.isFinite(v) ? v : null;
  let s = String(v ?? '').replace(/[%\s]/g, '').replace(/km\/?h$/i, '');
  // Coma decimal ("95,4") vs. separador de miles ("1,250").
  s = /^-?\d+,\d{1,2}$/.test(s) ? s.replace(',', '.') : s.replace(/,/g, '');
  if (!s) return null;
  const n = Number(s);
  return Number.isFinite(n) ? n : null;
}

/** Fecha de CSV/Excel: ISO, dd/mm/aaaa o número de serie de Excel. */
export function fechaFlexible(v: unknown): number | null {
  const n = typeof v === 'number' ? v : /^\d{5}(\.\d+)?$/.test(String(v ?? '').trim()) ? Number(v) : null;
  if (n !== null && n > 20_000 && n < 80_000) return Date.UTC(1899, 11, 30) + Math.round(n * DIA);
  const s = String(v ?? '').trim();
  return leerFecha(s.length > 10 && /^\d{1,2}\/\d{1,2}\/\d{2,4}\s/.test(s) ? s.split(/\s+/)[0] : s)?.fecha.getTime() ?? null;
}

export function minutosDuracion(v: unknown): number | null {
  const s = String(v ?? '').trim();
  const hm = s.match(/^(\d+):([0-5]?\d)(?::[0-5]?\d)?$/);
  if (hm) return +hm[1] * 60 + +hm[2];
  return numero(s);
}

export function porcentaje(v: unknown): number | null {
  const s = String(v ?? '').trim();
  const n = numero(s);
  if (n === null) return null;
  return !s.includes('%') && n > 0 && n < 1 ? n * 100 : n;
}

/** Misma regla que usaba el tablero anterior de Estadías. */
export function estadiaNoAutorizada(f: FilaAnalisis): boolean {
  const estado = sinAcentos(String(campo(f, 'Estado', 'estatus') ?? '')).toLowerCase();
  if (/no[\s-]?autoriz/.test(estado)) return true;
  const noAut = numero(campo(f, 'No Autorizadas', 'no_autorizadas'));
  if (noAut !== null && noAut > 0) return true;
  const pctNo = porcentaje(campo(f, '% No Autorizadas', 'pct_no_autorizadas'));
  if (pctNo !== null && pctNo > 0.5) return true;
  const pctSi = porcentaje(campo(f, '% Autorizadas', 'pct_autorizadas'));
  if (pctSi !== null && pctSi < 99.5) return true;
  const total = numero(campo(f, 'Total'));
  const aut = numero(campo(f, 'Autorizadas'));
  return total !== null && aut !== null && total > aut;
}

function resumirEstadias(filas: FilaAnalisis[], enPeriodo: (t: number | null) => boolean): ResumenEstadias {
  let total = 0, noAutorizadas = 0, suma = 0, conDuracion = 0;
  for (const f of filas) {
    if (!enPeriodo(fechaFlexible(campo(f, 'Fecha Inicio', 'fecha_inicio', 'Fecha', 'fecha')))) continue;
    total += 1;
    if (estadiaNoAutorizada(f)) noAutorizadas += 1;
    const min = numero(campo(f, 'Duracion (min)', 'duracion_min')) ?? minutosDuracion(campo(f, 'Duracion (h:mm)', 'Duracion'));
    if (min !== null && min >= 0) { suma += min; conDuracion += 1; }
  }
  return {
    total, noAutorizadas,
    duracionPromedioMin: conDuracion ? suma / conDuracion : null,
    horasTotales: suma / 60
  };
}

function resumirVelocidades(filas: FilaAnalisis[], enPeriodo: (t: number | null) => boolean): ResumenVelocidades {
  let total = 0, sobre120 = 0, suma = 0, conValor = 0, maxima: number | null = null;
  for (const f of filas) {
    if (!enPeriodo(fechaFlexible(campo(f, 'Fecha', 'fecha', 'Fecha Inicio')))) continue;
    total += 1;
    const v = numero(campo(f, 'Velocidad', 'velocidad_max', 'Velocidad maxima'));
    if (v === null || v <= 0) continue;
    suma += v; conValor += 1;
    if (v >= 120) sobre120 += 1;
    maxima = maxima === null ? v : Math.max(maxima, v);
  }
  return { total, sobre120, maxima, promedio: conValor ? suma / conValor : null };
}

/* ───────── Servicio ───────── */

const COLUMNAS_INCIDENCIA = [
  'id', 'FECHA', 'HORA', 'INCIDENCIA', 'NO. DE SINIESTRO', 'RESPONSABILIDAD', 'GENERO COSTO',
  'estatus', 'prioridad', 'area_escalamiento', 'creado_en'
] as const;
type FilaIncAnalisis = Pick<FilaIncidencia, (typeof COLUMNAS_INCIDENCIA)[number]>;

export function normalizarFiltros(periodo: unknown, area: unknown): FiltrosAnalisis {
  const p = PERIODOS_ANALISIS.find((x) => x.clave === periodo)?.clave ?? '90';
  const a = typeof area === 'string' ? area.trim().slice(0, 80) : '';
  return { periodo: p, area: a && a !== 'todas' ? a : null };
}

export async function obtenerAnalisis(filtros: FiltrosAnalisis): Promise<Analisis> {
  const ctx = await requerirContexto();
  const ahora = Date.now();
  const dias = PERIODOS_ANALISIS.find((p) => p.clave === filtros.periodo)?.dias ?? null;
  const desde = dias === null ? null : ahora - dias * DIA;
  // Las fechas sin hora se guardan a mediodía: se tolera hasta el fin del día de hoy.
  const enPeriodo = (t: number | null) => t !== null && (desde === null || t >= desde) && t <= ahora + DIA;

  const [filasInc, filasSeg, catalogoAreas, estadias, velocidades] = await Promise.all([
    leerTodo<FilaIncAnalisis>(
      (a, b) => ctx.op.from(TABLAS.incidencias).select(COLUMNAS_INCIDENCIA.map(col).join(',')).order('id').range(a, b)
        .returns<FilaIncAnalisis[]>(),
      'Leer INCIDENCIAS'
    ),
    leerTodo<{ id_incidencia: string; fecha_hora: string }>(
      (a, b) => ctx.op.from(TABLAS.seguimientos).select('id_incidencia,fecha_hora').order('fecha_hora').range(a, b),
      'Leer SEGUIMIENTOS'
    ),
    listarOpciones('areas_escalamiento'),
    leerTablaAnalisis('ESTADIAS').then((f) => ({ ok: true as const, f }), (e: unknown) => ({ ok: false as const, e })),
    leerTablaAnalisis('VELOCIDADES').then((f) => ({ ok: true as const, f }), (e: unknown) => ({ ok: false as const, e }))
  ]);

  const areaDe = (f: FilaIncAnalisis) => f.area_escalamiento?.trim() || SIN_AREA;
  const areas = [...new Set([...catalogoAreas, ...filasInc.map(areaDe).filter((a) => a !== SIN_AREA)])]
    .sort((a, b) => a.localeCompare(b, 'es'));

  // Incidencias del período (y del área elegida).
  const conMomento = filasInc.map((f) => ({ f, t: momentoIncidencia(f) }));
  const delArea = conMomento.filter(({ f }) => !filtros.area || claveTexto(areaDe(f)) === claveTexto(filtros.area));
  const sinFechaLista = delArea.filter(({ t }) => t === null);
  const periodo = delArea.filter(({ t }) => t !== null && enPeriodo(t));
  // En "Todo el histórico" se cuentan también las que no tienen FECHA legible.
  const incluidas = desde === null ? [...periodo, ...sinFechaLista] : periodo;
  const sinFecha = desde === null ? 0 : sinFechaLista.length;

  // Tiempos de atención con SEGUIMIENTOS: 1º seguimiento y último (cerradas).
  const segPor = new Map<string, { primero: number; ultimo: number }>();
  for (const s of filasSeg) {
    const t = Date.parse(s.fecha_hora);
    if (Number.isNaN(t)) continue;
    const k = String(s.id_incidencia);
    const r = segPor.get(k);
    if (!r) segPor.set(k, { primero: t, ultimo: t });
    else { r.primero = Math.min(r.primero, t); r.ultimo = Math.max(r.ultimo, t); }
  }
  const primera: number[] = [];
  const resolucion: number[] = [];
  for (const { f, t } of periodo) {
    const s = segPor.get(String(f.id));
    if (!s || t === null) continue;
    const p = (s.primero - t) / 60_000;
    if (p >= 0) primera.push(p);
    if (esCerrada(f.estatus)) {
      const r = (s.ultimo - t) / 60_000;
      if (r >= 0) resolucion.push(r);
    }
  }

  const siniestros = new Set<string>();
  let incidenciasConSiniestro = 0;
  const filasConSiniestro: FilaIncAnalisis[] = [];
  for (const { f } of incluidas) {
    const s = siniestroValido(f['NO. DE SINIESTRO']);
    if (!s) continue;
    siniestros.add(s);
    incidenciasConSiniestro += 1;
    filasConSiniestro.push(f);
  }

  // Tendencia: meses del período (mínimo 4 para que sea legible).
  const fechas = periodo.map(({ t }) => t as number);
  const inicio = desde ?? (fechas.length ? Math.min(...fechas) : ahora);
  const cursor = new Date(Math.min(inicio, ahora - 95 * DIA));
  cursor.setUTCDate(15);
  const fin = claveMes(new Date(ahora));
  const meses: string[] = [];
  while (claveMes(cursor) <= fin && meses.length < 120) {
    const k = claveMes(cursor);
    if (!meses.includes(k)) meses.push(k);
    cursor.setUTCMonth(cursor.getUTCMonth() + 1);
  }
  const porMes = new Map(meses.map((m) => [m, 0]));
  for (const t of fechas) {
    const k = claveMes(new Date(t));
    if (porMes.has(k)) porMes.set(k, (porMes.get(k) ?? 0) + 1);
  }

  const avisos: string[] = [];
  if (!estadias.ok) {
    console.error('[analisis] ESTADIAS', estadias.e);
    avisos.push('No se pudo consultar la información de estadías.');
  }
  if (!velocidades.ok) {
    console.error('[analisis] VELOCIDADES', velocidades.e);
    avisos.push('No se pudo consultar la información de velocidad.');
  }

  return {
    filtros,
    desde: desde === null ? null : new Date(desde).toISOString(),
    hasta: new Date(ahora).toISOString(),
    areas,
    kpis: {
      total: incluidas.length,
      criticas: incluidas.filter(({ f }) => esCritica(f.prioridad)).length,
      abiertas: incluidas.filter(({ f }) => !esCerrada(f.estatus) && !claveTexto(f.estatus).startsWith('CANCELAD')).length,
      cerradas: incluidas.filter(({ f }) => esCerrada(f.estatus)).length,
      conCosto: incluidas.filter(({ f }) => dictamenCosto(f['GENERO COSTO']) === 'Con costo').length,
      siniestros: siniestros.size,
      incidenciasConSiniestro,
      primeraAtencion: estadistica(primera),
      resolucion: estadistica(resolucion)
    },
    tendencia: meses.map((m) => ({ mes: m, valor: porMes.get(m) ?? 0 })),
    porTipo: contar(incluidas.map(({ f }) => {
      const k = claveTexto(f['INCIDENCIA']);
      return VACIOS.has(k) ? 'Sin tipo' : legible(String(f['INCIDENCIA']));
    }), 8),
    porArea: contar(incluidas.map(({ f }) => areaDe(f))),
    responsabilidad: contar(filasConSiniestro.map((f) => responsabilidad(f['RESPONSABILIDAD']))),
    dictamenCosto: contar(incluidas.map(({ f }) => dictamenCosto(f['GENERO COSTO'])), 7, 'Otros dictámenes'),
    sinFecha,
    estadias: estadias.ok ? resumirEstadias(estadias.f, enPeriodo) : null,
    velocidades: velocidades.ok ? resumirVelocidades(velocidades.f, enPeriodo) : null,
    avisos
  };
}
