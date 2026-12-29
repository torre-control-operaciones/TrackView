import 'server-only';

import type { FilaIncidencia, FilaSeguimiento } from '@/lib/types/operacion';
import type { FilaAnalisis } from '@/lib/types/flota';
import type { EstatusIncidencia } from '@/lib/types/dominio';
import { claveEmpleado, firmaNombre } from '@/lib/utils/claves';
import { MESES_CORTOS, claveMes, leerFecha, mesesEntre, nombreMes, partesFecha } from '@/lib/utils/fechas';
import { formatearNombreOperador } from '@/lib/utils/nombres';
import {
  ZONAS, estadoMasCercano, estadoPorNombre, leerCoordenadas, nombreEstado, punto, zonaDeEstado, type Zona
} from '@/lib/utils/geo-mexico';
import {
  SIN_AREA, VACIOS, campo, claveTexto, contar, dictamenCosto, esCerrada, esCritica, estadiaNoAutorizada, estadistica,
  fechaFlexible, legible, minutosDuracion, momentoIncidencia, numero, responsabilidad, sinAcentos,
  siniestroValido, type Rebanada
} from './analisis.service';
import { TABLAS, col, leerTodo } from './base';
import { requerirContexto } from './contexto';
import { CACHE, TTL_CORTO_MS, enCache, medir } from './cache';
import { listarOpciones, listarSituaciones, listarTiposIncidencia } from './catalogos.service';
import { esSinSeguimiento, minutosDeSituacion } from './catalogos-reglas';
import { leerTablaAnalisis, type TablaAnalisis } from './flota.service';
import { ubicarVarios } from './geocodificacion.service';
import { cargarIndiceOperadores, type IndiceOperadores } from './operadores.service';
import { FECHA_CORTE_OPERACION } from '@/lib/config/operacion';
import { areaPermitida } from '@/lib/auth/areas';
import { estadoVisual } from './reglas';
import { metasVencidas, tiemposArea, type MedicionArea } from './transferencia-reglas';

/**
 * Análisis operativo: cinco pestañas con datos reales de ambos proyectos.
 *
 *   Incidencias  INCIDENCIAS + SEGUIMIENTOS (Operación)
 *   Cámaras      CAMARAS (Flota)
 *   Velocidad    VELOCIDADES (Flota)
 *   Estadías     ESTADIAS (Flota)
 *   Seguimiento  INCIDENCIAS + SEGUIMIENTOS en vivo, sin filtros
 *
 * Todo se agrega en el servidor; el navegador recibe solo series y puntos.
 */

const DIA = 86_400_000;
/** México centro: UTC-6 todo el año desde 2022. */
const DESFASE_MX = 6 * 3_600_000;

export const PESTANAS_ANALISIS = [
  { clave: 'incidencias', nombre: 'Incidencias' },
  { clave: 'camaras', nombre: 'Cámaras' },
  { clave: 'velocidad', nombre: 'Velocidad' },
  { clave: 'estadias', nombre: 'Estadías' },
  { clave: 'seguimiento', nombre: 'Seguimiento' }
] as const;
export type PestanaAnalisis = (typeof PESTANAS_ANALISIS)[number]['clave'];

export const META_VISIBILIDAD = 80;
export const UMBRAL_VELOCIDAD = 120;
export const DISTANCIA_CERCANA_M = 500;

export { ZONAS, type Zona };
export type Conteo = Rebanada;

export interface FiltrosOperativos {
  /** AAAA-MM-DD (hora de México). */
  desde: string;
  hasta: string;
  zona: Zona | null;
  /** Área de escalamiento (solo INCIDENCIAS). */
  area: string | null;
  /** Nombre del operador ya limpio de comas. */
  operador: string | null;
  /** Tipos de incidencia, en conjunto; vacío = todos (solo INCIDENCIAS). */
  tipos: string[];
}

export interface PuntoMapa {
  lat: number;
  lng: number;
  peso: number;
}

export interface MarcadorMapa {
  lat: number;
  lng: number;
  titulo: string;
  lineas: string[];
  /** Color propio del marcador (si no, el del mapa). */
  color?: string;
  /** Punto crítico: se dibuja más grande y siempre encima de los demás. */
  critico?: boolean;
  /** Duración de la estadía en minutos, para ubicar la más larga entre las visibles. */
  duracionMin?: number | null;
  /** Parada de mayor duración: se dibuja con estrella y resplandor. */
  destacado?: boolean;
}

export interface FilaRanking {
  operador: string;
  valor: number;
  /** Desglose secundario (críticas, excesos > 120, etc.). */
  extra?: number;
  detalle?: string;
  /** Total de referencia (p. ej. semanas válidas en Cámaras). */
  total?: number;
}

/* ───────── Filtros ───────── */

const RE_FECHA = /^\d{4}-\d{2}-\d{2}$/;

function hoyMx(desplazamientoDias = 0): string {
  const p = partesFecha(new Date(Date.now() + desplazamientoDias * DIA));
  return `${p.anio}-${String(p.mes).padStart(2, '0')}-${String(p.dia).padStart(2, '0')}`;
}

const inicioDia = (f: string) => {
  const [a, m, d] = f.split('-').map(Number);
  return Date.UTC(a, m - 1, d) + DESFASE_MX;
};

export function normalizarPestana(v: unknown): PestanaAnalisis {
  return PESTANAS_ANALISIS.find((p) => p.clave === v)?.clave ?? 'incidencias';
}

/**
 * Inicio del rango por defecto (hora de México):
 * Incidencias = mes en curso (día 1 del mes a hoy); Cámaras, Velocidad y Estadías = últimos 90 días.
 */
const desdePorDefecto = (pestana: PestanaAnalisis) =>
  pestana === 'incidencias' ? `${hoyMx().slice(0, 8)}01` : hoyMx(-89);

export function normalizarFiltrosOperativos(
  sp: Partial<Record<'desde' | 'hasta' | 'zona' | 'area' | 'operador', string>> & { tipo?: string | string[] }, pestana: PestanaAnalisis = 'incidencias'
): FiltrosOperativos {
  let desde = RE_FECHA.test(sp.desde ?? '') ? sp.desde! : desdePorDefecto(pestana);
  let hasta = RE_FECHA.test(sp.hasta ?? '') ? sp.hasta! : hoyMx();
  if (Number.isNaN(inicioDia(desde))) desde = desdePorDefecto(pestana);
  if (Number.isNaN(inicioDia(hasta))) hasta = hoyMx();
  if (desde > hasta) [desde, hasta] = [hasta, desde];
  const zona = ZONAS.find((z) => z === sp.zona) ?? null;
  const area = (sp.area ?? '').trim().slice(0, 80);
  const operador = formatearNombreOperador((sp.operador ?? '').slice(0, 120));
  const tipos = [sp.tipo ?? []].flat().map((t) => t.trim().slice(0, 80)).filter((t) => t && t.toLowerCase() !== 'todas');
  return {
    desde, hasta, zona, area: area && area !== 'todas' ? area : null, operador,
    tipos: [...new Set(tipos)]
  };
}

function rango(f: FiltrosOperativos) {
  const ini = inicioDia(f.desde);
  const fin = inicioDia(f.hasta) + DIA - 1;
  return { ini, fin, dentro: (t: number | null): t is number => t !== null && t >= ini && t <= fin };
}

/* ───────── Operadores ───────── */

type Resolver = (nombre: unknown, empleado?: unknown) => { clave: string; nombre: string } | null;

/** Nombre limpio (sin comas) y llave estable; "Operador" puede traer el NO. EMPLEADO. */
function crearResolver(ops: IndiceOperadores | null): Resolver {
  return (nombre, empleado) => {
    let n = nombre == null ? '' : String(nombre).trim();
    const e = empleado != null && String(empleado).trim() ? claveEmpleado(empleado) : '';
    if (/^'?\d+(\.0+)?$/.test(n)) n = ops?.porClave.get(claveEmpleado(n))?.nombre ?? '';
    // Manda el catálogo: el nombre guardado en el registro puede ser anterior a una corrección.
    if (e) n = ops?.porClave.get(e)?.nombre ?? n;
    const limpio = formatearNombreOperador(n);
    if (!limpio) return e ? { clave: `#${e}`, nombre: `No. empleado ${e}` } : null;
    return { clave: firmaNombre(limpio), nombre: limpio };
  };
}

function filtroOperador(f: FiltrosOperativos, resolver: Resolver) {
  const firma = f.operador ? firmaNombre(f.operador) : null;
  return (nombre: unknown, empleado?: unknown) => !firma || resolver(nombre, empleado)?.clave === firma;
}

/** Agrupa por operador y ordena. */
class Ranking {
  private mapa = new Map<string, { operador: string; valor: number; extra: number; detalle?: string }>();
  sumar(op: { clave: string; nombre: string } | null, valor = 1, extra = 0) {
    if (!op) return;
    const r = this.mapa.get(op.clave);
    if (r) { r.valor += valor; r.extra += extra; } else this.mapa.set(op.clave, { operador: op.nombre, valor, extra });
  }
  maximo(op: { clave: string; nombre: string } | null, valor: number, detalle: string) {
    if (!op) return;
    const r = this.mapa.get(op.clave);
    if (!r) this.mapa.set(op.clave, { operador: op.nombre, valor, extra: 1, detalle });
    else { r.extra += 1; if (valor > r.valor) { r.valor = valor; r.detalle = detalle; } }
  }
  top(n = 10): FilaRanking[] {
    return [...this.mapa.values()]
      .sort((a, b) => b.valor - a.valor || b.extra - a.extra || a.operador.localeCompare(b.operador, 'es'))
      .slice(0, n);
  }
  get tamano() { return this.mapa.size; }
}

/** Puntos de calor agregados a ~100 m para no enviar miles de duplicados. */
class Calor {
  private mapa = new Map<string, PuntoMapa>();
  sumar(p: { lat: number; lng: number }, peso = 1) {
    const k = `${p.lat.toFixed(3)},${p.lng.toFixed(3)}`;
    const r = this.mapa.get(k);
    if (r) r.peso += peso; else this.mapa.set(k, { lat: +p.lat.toFixed(4), lng: +p.lng.toFixed(4), peso });
  }
  lista() { return [...this.mapa.values()]; }
}

const fechaHora = (t: number | null) => {
  if (t === null) return '—';
  const p = partesFecha(new Date(t));
  return `${String(p.dia).padStart(2, '0')}/${String(p.mes).padStart(2, '0')}/${p.anio} ${p.hora}:${p.minuto}`;
};

const fechaCorta = (t: number | null) => {
  if (t === null) return '—';
  const p = partesFecha(new Date(t));
  return `${String(p.dia).padStart(2, '0')}/${String(p.mes).padStart(2, '0')}/${p.anio}`;
};

const textoCampo = (v: unknown) => {
  const s = String(v ?? '').replace(/\s+/g, ' ').trim();
  return s && !VACIOS.has(claveTexto(s)) ? s : null;
};

async function leerSeguro(tabla: TablaAnalisis) {
  try {
    return { ok: true as const, filas: await leerTablaAnalisis(tabla) };
  } catch (e) {
    console.error(`[analisis] ${tabla}`, e instanceof Error ? e.message : e);
    return { ok: false as const, filas: [] as FilaAnalisis[] };
  }
}

/* ───────── Caché de resultados por pestaña ───────── */

/**
 * Cada combinación pestaña + filtros se calcula una vez y se guarda 2 min
 * (por usuario, porque OPERADORES / INCIDENCIAS se leen con su sesión).
 * Volver a una pestaña o a un filtro ya visto responde desde memoria; las
 * tablas crudas (VELOCIDADES, ESTADIAS, CAMARAS) tienen su propia caché, así
 * que una combinación nueva solo recalcula en memoria sin volver a Supabase.
 */
async function resultadoEnCache<T>(pestana: string, f: FiltrosOperativos, calcular: () => Promise<T>): Promise<T> {
  const { sesion } = await requerirContexto();
  const soloInc = pestana === 'incidencias';
  const filtros = [f.desde, f.hasta, f.zona ?? '', soloInc ? f.area ?? '' : '', f.operador ?? '', soloInc ? JSON.stringify([...f.tipos].sort()) : ''].join('|');
  return medir(`analisis ${pestana} [${filtros}]`, () =>
    enCache(`${CACHE.operacion}${sesion.usuarioId}:analisis:${pestana}:${filtros}`, calcular, TTL_CORTO_MS));
}

/* ───────── Contexto compartido (opciones de filtros) ───────── */

export interface OpcionesFiltros {
  operadores: string[];
  areas: string[];
}

export async function opcionesFiltros(): Promise<OpcionesFiltros> {
  await requerirContexto();
  const [ops, areas] = await Promise.all([
    cargarIndiceOperadores().catch(() => null),
    listarOpciones('areas_escalamiento').catch(() => [] as string[])
  ]);
  const nombres = new Set<string>();
  for (const o of ops?.operadores ?? []) {
    const n = formatearNombreOperador(o.nombre);
    if (n) nombres.add(n);
  }
  return {
    operadores: [...nombres].sort((a, b) => a.localeCompare(b, 'es')),
    areas: [...areas, SIN_AREA]
  };
}

/* ═════════════════════════ 1. INCIDENCIAS ═════════════════════════ */

const COLUMNAS_INC = [
  'id', 'OPERADOR', 'NO. EMPLEADO', 'FECHA', 'HORA', 'INCIDENCIA', 'UBICACION', 'COORDENADAS', 'NO. DE SINIESTRO',
  'RESPONSABILIDAD', 'GENERO COSTO', 'estatus', 'prioridad', 'area_escalamiento', 'creado_en'
] as const;
type FilaInc = Pick<FilaIncidencia, (typeof COLUMNAS_INC)[number]>;

const MESES_FISCALES = ['jul', 'ago', 'sep', 'oct', 'nov', 'dic', 'ene', 'feb', 'mar', 'abr', 'may', 'jun'];

export interface CicloFiscal {
  anio: number;
  etiqueta: string;
  rango: string;
  /** null en los meses que aún no ocurren. */
  valores: (number | null)[];
  total: number;
}

export interface PeriodoPercances {
  meses: string[];
  rango: string;
  conCosto: number[];
  sinCosto: number[];
  sinDato: number[];
  total: { con: number; sin: number; sinDato: number };
}

export interface DatosIncidencias {
  kpis: {
    total: number;
    abiertas: number;
    cerradas: number;
    criticas: number;
    operadores: number;
    conCosto: number;
    siniestros: number;
    incidenciasConSiniestro: number;
  };
  responsabilidad: Conteo[];
  fiscal: { meses: string[]; anterior: CicloFiscal; actual: CicloFiscal };
  /** Enero a diciembre del año calendario en curso; null en los meses que aún no ocurren. Aplica los filtros excepto el rango de fechas. */
  tendencia: { anio: number; meses: { mes: string; valor: number | null }[]; total: number };
  porTipo: Conteo[];
  /** Período elegido y las mismas fechas del año anterior (mismo orden de meses). */
  percances: { actual: PeriodoPercances; anterior: PeriodoPercances };
  mapa: { puntos: PuntoMapa[]; exactas: number; aproximadas: number; sinUbicar: number };
  matriz: { celdas: [number, number, number][]; max: number; sinHora: number };
  topOperadores: FilaRanking[];
  sinFecha: number;
  areas: string[];
  /** Tipos de incidencia existentes (opciones del filtro "Incidencia"). */
  tipos: string[];
}

/** "AAAA-MM" o "AAAA-MM-DD" un año antes; el 29 de febrero pasa al 28. */
const unAnioAntes = (f: string) => `${+f.slice(0, 4) - 1}${f.slice(4).replace('-02-29', '-02-28')}`;
/** "AAAA-MM-DD" -> "DD/MM/AAAA". */
const fechaFiltro = (f: string) => f.split('-').reverse().join('/');

/** Ciclo operativo del 30 de junio al 29 de junio: año de inicio y mes (0 = julio). */
function cicloFiscal(t: number): { anio: number; mes: number } {
  const p = partesFecha(new Date(t));
  const inicia = p.mes > 6 || (p.mes === 6 && p.dia >= 30);
  const anio = inicia ? p.anio : p.anio - 1;
  const mes = p.mes === 6 && p.dia === 30 ? 0 : (p.mes - 7 + 12) % 12;
  return { anio, mes };
}

/** Día (0 = lunes) y hora en México, solo si el registro trae hora real. */
function diaHora(f: FilaInc): { dia: number; hora: number } | null {
  const l = leerFecha(f['FECHA']);
  let t: number | null = null;
  if (l?.conHora) t = l.fecha.getTime();
  else if (l) t = /^\s*\d{1,2}:\d{2}/.test(String(f['HORA'] ?? '')) ? momentoIncidencia(f) : null;
  else if (!f['FECHA']) {
    const c = leerFecha(f.creado_en);
    t = c?.conHora ? c.fecha.getTime() : null;
  }
  if (t === null) return null;
  const d = new Date(t - DESFASE_MX);
  return { dia: (d.getUTCDay() + 6) % 7, hora: d.getUTCHours() };
}

/** Tipo de incidencia legible ("Sin tipo" si viene vacío). */
function tipoDe(x: FilaInc): string {
  return VACIOS.has(claveTexto(x['INCIDENCIA'])) ? 'Sin tipo' : legible(String(x['INCIDENCIA']));
}

/** Pestaña Incidencias: resultado en caché por usuario y filtros (ver resultadoEnCache). */
export async function analisisIncidencias(f: FiltrosOperativos): Promise<DatosIncidencias> {
  return resultadoEnCache('incidencias', f, () => calcularIncidencias(f));
}

async function calcularIncidencias(f: FiltrosOperativos): Promise<DatosIncidencias> {
  const ctx = await requerirContexto();
  const [filas, ops, catalogoAreas] = await Promise.all([
    // Solo las columnas que usa la pestaña; una descarga por usuario cada 2 min (o tras registrar/editar).
    enCache(`${CACHE.operacion}${ctx.sesion.usuarioId}:analisis-crudo:incidencias`, () => leerTodo<FilaInc>(
      (a, b) => ctx.op.from(TABLAS.incidencias).select(COLUMNAS_INC.map(col).join(',')).order('id').range(a, b).returns<FilaInc[]>(),
      'Leer INCIDENCIAS'
    ), TTL_CORTO_MS),
    cargarIndiceOperadores().catch(() => null),
    listarOpciones('areas_escalamiento').catch(() => [] as string[])
  ]);
  const resolver = crearResolver(ops);
  const esOperador = filtroOperador(f, resolver);
  const { ini, fin, dentro } = rango(f);
  const areaDe = (x: FilaInc) => x.area_escalamiento?.trim() || SIN_AREA;
  const areas = [...new Set([...catalogoAreas, ...filas.map(areaDe).filter((a) => a !== SIN_AREA)])].sort((a, b) => a.localeCompare(b, 'es'));

  // Todos los filtros menos el rango de fechas: el comparativo fiscal y la tendencia usan todo el histórico.
  const clavesTipo = new Set(f.tipos.map(claveTexto));
  const base = filas
    .filter((x) => (!clavesTipo.size || clavesTipo.has(claveTexto(tipoDe(x)))) && (!f.area || claveTexto(areaDe(x)) === claveTexto(f.area)) && esOperador(x['OPERADOR'], x['NO. EMPLEADO']))
    .map((x) => ({ x, t: momentoIncidencia(x), coord: leerCoordenadas(x['COORDENADAS']) }));

  // Ubicación aproximada (diccionario / Nominatim) solo para lo que no trae coordenadas.
  const necesitan = base.filter((r) => !r.coord && textoCampo(r.x['UBICACION']) && (f.zona || dentro(r.t)));
  const aproximadas = await ubicarVarios(necesitan.map((r) => textoCampo(r.x['UBICACION'])!));
  const ubicados = base.map((r) => {
    const aprox = r.coord ? null : aproximadas.get(textoCampo(r.x['UBICACION']) ?? '') ?? null;
    const p = r.coord ?? aprox;
    const estado = r.coord ? estadoMasCercano(r.coord) : aprox?.estado ?? null;
    return { ...r, p, aproximada: !r.coord && !!aprox, zona: zonaDeEstado(estado) };
  });
  const enZona = ubicados.filter((r) => !f.zona || r.zona === f.zona);
  const periodo = enZona.filter((r) => dentro(r.t));
  const porClave = new Map<string, string>();
  for (const x of filas) { const t = tipoDe(x); if (t !== 'Sin tipo' && !porClave.has(claveTexto(t))) porClave.set(claveTexto(t), t); }
  const tipos = [...porClave.values()].sort((a, b) => a.localeCompare(b, 'es'));
  const sinFecha = enZona.filter((r) => r.t === null).length;

  // KPIs
  const siniestros = new Set<string>();
  const conSiniestro: FilaInc[] = [];
  const operadores = new Set<string>();
  const topOps = new Ranking();
  for (const { x } of periodo) {
    const s = siniestroValido(x['NO. DE SINIESTRO']);
    if (s) { siniestros.add(s); conSiniestro.push(x); }
    const op = resolver(x['OPERADOR'], x['NO. EMPLEADO']);
    if (op) operadores.add(op.clave);
    topOps.sumar(op, 1, esCritica(x.prioridad) ? 1 : 0);
  }

  // Comparativo fiscal (30/jun – 29/jun)
  const actual = cicloFiscal(Date.now());
  const ciclo = (anio: number): CicloFiscal => ({
    anio,
    etiqueta: `Ciclo ${anio}`,
    rango: `30/06/${anio} – 29/06/${anio + 1}`,
    valores: MESES_FISCALES.map((_, i) => (anio === actual.anio && i > actual.mes ? null : 0)),
    total: 0
  });
  const cAnt = ciclo(actual.anio - 1);
  const cAct = ciclo(actual.anio);
  for (const { t } of enZona) {
    if (t === null) continue;
    const c = cicloFiscal(t);
    const destino = c.anio === cAct.anio ? cAct : c.anio === cAnt.anio ? cAnt : null;
    if (!destino || destino.valores[c.mes] === null) continue;
    destino.valores[c.mes] = (destino.valores[c.mes] ?? 0) + 1;
    destino.total += 1;
  }

  // Tendencia mensual fija: enero a diciembre del año calendario en curso (no depende del rango de fechas).
  const hoy = partesFecha(new Date());
  const tendencia: (number | null)[] = MESES_CORTOS.map((_, i) => (i + 1 > hoy.mes ? null : 0));
  let totalTendencia = 0;
  for (const { t } of enZona) {
    if (t === null) continue;
    const p = partesFecha(new Date(t));
    if (p.anio !== hoy.anio || tendencia[p.mes - 1] === null) continue;
    tendencia[p.mes - 1] = (tendencia[p.mes - 1] ?? 0) + 1;
    totalTendencia += 1;
  }

  // Percances por mes: período elegido y las mismas fechas del año anterior
  const meses = mesesEntre(new Date(ini), new Date(fin));
  const contarPercances = (r: Pick<FiltrosOperativos, 'desde' | 'hasta'>, claves: string[]): PeriodoPercances => {
    const enRango = rango({ ...f, ...r }).dentro;
    const ceros = () => claves.map(() => 0);
    const p: PeriodoPercances = {
      meses: claves.map(nombreMes), rango: `${fechaFiltro(r.desde)} – ${fechaFiltro(r.hasta)}`,
      conCosto: ceros(), sinCosto: ceros(), sinDato: ceros(), total: { con: 0, sin: 0, sinDato: 0 }
    };
    for (const { x, t } of enZona) {
      if (!enRango(t) || !claveTexto(x['INCIDENCIA']).includes('PERCANCE')) continue;
      const i = claves.indexOf(claveMes(new Date(t)));
      if (i < 0) continue;
      const d = dictamenCosto(x['GENERO COSTO']);
      if (d === 'Con costo') { p.conCosto[i] += 1; p.total.con += 1; }
      else if (d === 'Sin costo') { p.sinCosto[i] += 1; p.total.sin += 1; }
      else { p.sinDato[i] += 1; p.total.sinDato += 1; }
    }
    return p;
  };
  const percances = {
    actual: contarPercances(f, meses),
    anterior: contarPercances({ desde: unAnioAntes(f.desde), hasta: unAnioAntes(f.hasta) }, meses.map(unAnioAntes))
  };

  // Mapa de calor
  const calor = new Calor();
  let exactas = 0, aprox = 0, sinUbicar = 0;
  for (const r of periodo) {
    if (!r.p) { sinUbicar += 1; continue; }
    calor.sumar(r.p);
    if (r.aproximada) aprox += 1; else exactas += 1;
  }

  // Matriz día × hora
  const matriz = new Map<string, number>();
  let sinHora = 0;
  for (const { x } of periodo) {
    const dh = diaHora(x);
    if (!dh) { sinHora += 1; continue; }
    const k = `${dh.hora},${dh.dia}`;
    matriz.set(k, (matriz.get(k) ?? 0) + 1);
  }
  const celdas = [...matriz.entries()].map(([k, v]) => {
    const [h, d] = k.split(',').map(Number);
    return [h, d, v] as [number, number, number];
  });

  return {
    kpis: {
      total: periodo.length,
      abiertas: periodo.filter(({ x }) => !esCerrada(x.estatus) && !claveTexto(x.estatus).startsWith('CANCELAD')).length,
      cerradas: periodo.filter(({ x }) => esCerrada(x.estatus)).length,
      criticas: periodo.filter(({ x }) => esCritica(x.prioridad)).length,
      operadores: operadores.size,
      conCosto: periodo.filter(({ x }) => dictamenCosto(x['GENERO COSTO']) === 'Con costo').length,
      siniestros: siniestros.size,
      incidenciasConSiniestro: conSiniestro.length
    },
    responsabilidad: contar(conSiniestro.map((x) => responsabilidad(x['RESPONSABILIDAD']))),
    fiscal: { meses: MESES_FISCALES, anterior: cAnt, actual: cAct },
    tendencia: {
      anio: hoy.anio,
      meses: MESES_CORTOS.map((m, i) => ({ mes: m.charAt(0).toUpperCase() + m.slice(1), valor: tendencia[i] })),
      total: totalTendencia
    },
    porTipo: contar(periodo.map(({ x }) => tipoDe(x)), 15),
    percances,
    mapa: { puntos: calor.lista(), exactas, aproximadas: aprox, sinUbicar },
    matriz: { celdas, max: Math.max(1, ...celdas.map((c) => c[2])), sinHora },
    topOperadores: topOps.top(10),
    sinFecha,
    areas,
    tipos
  };
}

/* ═════════════════════════ 2. CÁMARAS ═════════════════════════ */

export interface DatosCamaras {
  disponible: boolean;
  /** Promedio del % de cumplimiento de los operadores / unidades evaluables. */
  general: number | null;
  meta: number;
  /** Operadores / unidades con al menos una semana válida. */
  evaluaciones: number;
  cumplenMeta: number;
  /** Semanas calendario evaluadas: columnas "Visibilidad S*" con al menos un registro válido. */
  semanasEvaluadas: number;
  distribucion: { nivel: number; etiqueta: string; valor: number }[];
  semanas: { semana: string; promedio: number; evaluaciones: number }[];
  /** Menor cumplimiento primero: valor = %, extra = semanas obstruidas. */
  top: FilaRanking[];
  /** true si CAMARAS no trae columnas "Visibilidad Sxx". */
  sinSemanas: boolean;
  zonaNoAplica: boolean;
}

/** Lunes de la semana ISO `semana` del año en curso (o del anterior si aún no llega). */
function inicioSemanaIso(semana: number, ahora: number): number {
  const lunes = (anio: number) => {
    const ene4 = Date.UTC(anio, 0, 4);
    return ene4 - ((new Date(ene4).getUTCDay() + 6) % 7) * DIA + (semana - 1) * 7 * DIA;
  };
  const anio = new Date(ahora).getUTCFullYear();
  const t = lunes(anio);
  return t > ahora ? lunes(anio - 1) : t;
}

const RE_SEMANA = /^visibilidad\s*s(?:em(?:ana)?)?\.?\s*(\d{1,2})$/i;
const etiquetaNivel = (n: number) =>
  `${new Intl.NumberFormat('es-MX', { maximumFractionDigits: 2 }).format(n)} %`;

/**
 * Estado de una semana de CAMARAS. Se normaliza (sin acentos, minúsculas y sin
 * caracteres mal codificados, p. ej. "Corraln" / "Revisin") antes de comparar.
 * - null: excluida (vacía, "En Taller / Corralón", "Sin dato", "Necesita Revisión").
 * - 'obstruida': contiene la palabra "Obstruida".
 * - 'ok': cualquier otro valor (visibilidad limpia).
 */
export function estadoSemanaCamara(v: unknown): 'ok' | 'obstruida' | null {
  if (v === null || v === undefined) return null;
  const t = sinAcentos(String(v)).toLowerCase().replace(/[^a-z0-9%/ ]+/g, ' ').replace(/\s+/g, ' ').trim();
  if (!t || t === '-' || t === 'null' || t === 'n a' || t === 'na') return null;
  if (/taller|corral|sin dato|revisi/.test(t)) return null;
  return /obstruid/.test(t) ? 'obstruida' : 'ok';
}

/** Pestaña Camaras: resultado en caché por usuario y filtros (ver resultadoEnCache). */
export async function analisisCamaras(f: FiltrosOperativos): Promise<DatosCamaras> {
  return resultadoEnCache('camaras', f, () => calcularCamaras(f));
}

async function calcularCamaras(f: FiltrosOperativos): Promise<DatosCamaras> {
  await requerirContexto();
  const [{ ok, filas }, ops] = await Promise.all([leerSeguro('CAMARAS'), cargarIndiceOperadores().catch(() => null)]);
  const resolver = crearResolver(ops);
  const esOperador = filtroOperador(f, resolver);
  const ahora = Date.now();

  // Columnas semanales ("Visibilidad S40" … "Visibilidad S48" o las que existan).
  const columnas = new Map<string, number>();
  for (const x of filas) {
    for (const k of Object.keys(x)) {
      if (columnas.has(k)) continue;
      const m = sinAcentos(k).trim().match(RE_SEMANA);
      if (m && Number(m[1]) >= 1 && Number(m[1]) <= 53) columnas.set(k, Number(m[1]));
    }
  }

  // CAMARAS no tiene fecha diaria: se leen todos los registros (sin filtro de rango);
  // solo se aplica el filtro de Operador. Se agrupa por operador (o por unidad si no hay conductor).
  const registros = new Map<string, { nombre: string; validas: number; obstruidas: number }>();
  const semanas = new Map<number, { validas: number; limpias: number }>();

  for (const x of filas) {
    const conductor = String(campo(x, 'Conductor principal', 'conductor_principal', 'Conductor', 'Operador') ?? '')
      .replace(/,/g, ' ').replace(/\s+/g, ' ').trim();
    if (!esOperador(conductor)) continue;
    const unidad = textoCampo(campo(x, 'Unidad', 'unidad', 'ECO', 'Eco'));
    const op = resolver(conductor) ?? (unidad ? { clave: `U:${unidad}`, nombre: `Unidad ${unidad}` } : null);
    let validas = 0, obstruidas = 0;
    for (const [k, s] of columnas) {
      const estado = estadoSemanaCamara(x[k]);
      if (!estado) continue;
      validas += 1;
      const sem = semanas.get(s) ?? { validas: 0, limpias: 0 };
      sem.validas += 1;
      if (estado === 'obstruida') obstruidas += 1; else sem.limpias += 1;
      semanas.set(s, sem);
    }
    if (!validas) continue;
    const clave = op?.clave ?? `#fila${registros.size}`;
    const r = registros.get(clave) ?? { nombre: op?.nombre ?? 'Sin operador', validas: 0, obstruidas: 0 };
    r.validas += validas; r.obstruidas += obstruidas;
    registros.set(clave, r);
  }

  const lista = [...registros.values()].map((r) => ({ ...r, pct: ((r.validas - r.obstruidas) / r.validas) * 100 }));
  const niveles = new Map<number, number>();
  let suma = 0, cumplen = 0;
  for (const r of lista) {
    const nivel = Math.round(r.pct * 100) / 100;
    niveles.set(nivel, (niveles.get(nivel) ?? 0) + 1);
    suma += r.pct;
    if (r.pct >= META_VISIBILIDAD) cumplen += 1;
  }

  const top: FilaRanking[] = lista
    .filter((r) => r.obstruidas > 0)
    .sort((a, b) => a.pct - b.pct || b.obstruidas - a.obstruidas || a.nombre.localeCompare(b.nombre, 'es'))
    .slice(0, 10)
    .map((r) => ({
      operador: r.nombre,
      valor: Math.round(r.pct * 100) / 100,
      extra: r.obstruidas,
      total: r.validas,
      detalle: `${etiquetaNivel(Math.round(r.pct * 100) / 100)} · ${r.obstruidas} de ${r.validas} semanas válidas con "Obstruida"`
    }));

  return {
    disponible: ok,
    general: lista.length ? suma / lista.length : null,
    meta: META_VISIBILIDAD,
    evaluaciones: lista.length,
    cumplenMeta: cumplen,
    semanasEvaluadas: [...semanas.values()].filter((v) => v.validas > 0).length,
    distribucion: [...niveles.entries()].sort((a, b) => b[0] - a[0]).map(([nivel, valor]) => ({ nivel, etiqueta: etiquetaNivel(nivel), valor })),
    semanas: [...semanas.entries()]
      .filter(([, v]) => v.validas > 0)
      .sort((a, b) => inicioSemanaIso(a[0], ahora) - inicioSemanaIso(b[0], ahora))
      .map(([s, v]) => ({ semana: `S${s}`, promedio: Math.round((v.limpias / v.validas) * 1000) / 10, evaluaciones: v.validas })),
    top,
    sinSemanas: !columnas.size,
    zonaNoAplica: !!f.zona
  };
}

/* ═════════════════════════ 3. VELOCIDAD ═════════════════════════ */

export interface DatosVelocidad {
  disponible: boolean;
  total: number;
  criticos: number;
  promedio: number | null;
  maxima: { kmh: number; operador: string; unidad: string; fecha: string; sitio: string } | null;
  puntos: PuntoMapa[];
  marcadores: MarcadorMapa[];
  sinCoordenadas: number;
  topReincidencia: FilaRanking[];
  topMaxima: FilaRanking[];
  topSitios: (Conteo & { criticos: number })[];
  /**
   * Mapa de cada operador / sitio que aparece en algún Top 10 (clave: la etiqueta
   * de la barra): calor de todos sus eventos y marcadores de sus excesos críticos.
   */
  porOperador: Record<string, SeleccionMapa>;
  porSitio: Record<string, SeleccionMapa>;
}

export interface SeleccionMapa {
  puntos: PuntoMapa[];
  /** Todos sus eventos con coordenadas: rojos > umbral, azules el resto. */
  marcadores: MarcadorMapa[];
  /** Eventos con coordenadas (los marcadores agrupan los del mismo punto). */
  conCoordenadas: number;
  sinCoordenadas: number;
  criticos: number;
}

const MAX_MARCADORES = 1500;
/** Velocidad > umbral: rojo intenso. */
const COLOR_EXCESO_CRITICO = '#DC2626';
/** Velocidad ≤ umbral: azul cobalto. */
const COLOR_OTRO_EXCESO = '#2563EB';

/**
 * Marcadores del mapa de Velocidad:
 *  1. Los eventos en el mismo punto (~100 m) y del mismo color se agrupan en uno
 *     (el de mayor velocidad, con el número de eventos en el detalle).
 *  2. Cada color tiene su propio cupo (MAX_MARCADORES), para que los rojos
 *     (> umbral) no dejen fuera a los azules (≤ umbral).
 *  3. Azules primero y rojos al final, para que los rojos queden encima.
 */
function ordenarMarcadores(m: (MarcadorMapa & { kmh: number })[]): MarcadorMapa[] {
  const grupos = new Map<string, { m: MarcadorMapa & { kmh: number }; n: number }>();
  for (const x of m) {
    const k = `${x.critico ? 1 : 0}|${x.lat.toFixed(3)}|${x.lng.toFixed(3)}`;
    const g = grupos.get(k);
    if (!g) grupos.set(k, { m: x, n: 1 });
    else { g.n += 1; if (x.kmh > g.m.kmh) g.m = x; }
  }
  const lista = [...grupos.values()].map(({ m: x, n }) =>
    n > 1 ? { ...x, lineas: [...x.lineas, `Eventos en este punto: ${n}`] } : x);
  const recorte = (critico: boolean) => lista
    .filter((x) => !!x.critico === critico)
    .sort((x, y) => y.kmh - x.kmh)
    .slice(0, MAX_MARCADORES)
    .reverse()
    .map(({ kmh: _k, ...r }) => r);
  return [...recorte(false), ...recorte(true)];
}

/** Estado y zona de un registro de Flota: columna "Estado" (si es un estado) o coordenadas. */
function ubicacionFlota(x: FilaAnalisis, p: { lat: number; lng: number } | null) {
  const estado = estadoPorNombre(campo(x, 'Estado', 'estado', 'Entidad')) ?? (p ? estadoMasCercano(p) : null);
  return { estado, zona: zonaDeEstado(estado) };
}

/** Pestaña Velocidad: resultado en caché por usuario y filtros (ver resultadoEnCache). */
export async function analisisVelocidad(f: FiltrosOperativos): Promise<DatosVelocidad> {
  return resultadoEnCache('velocidad', f, () => calcularVelocidad(f));
}

async function calcularVelocidad(f: FiltrosOperativos): Promise<DatosVelocidad> {
  await requerirContexto();
  const [{ ok, filas }, ops] = await Promise.all([leerSeguro('VELOCIDADES'), cargarIndiceOperadores().catch(() => null)]);
  const resolver = crearResolver(ops);
  const esOperador = filtroOperador(f, resolver);
  const { dentro } = rango(f);

  const calor = new Calor();
  const marcadores: (MarcadorMapa & { kmh: number })[] = [];
  const reincidencia = new Ranking();
  const maximas = new Ranking();
  const sitios = new Map<string, { etiqueta: string; valor: number; criticos: number }>();
  let total = 0, criticos = 0, suma = 0, conValor = 0, sinCoordenadas = 0;
  let maxima: DatosVelocidad['maxima'] = null;
  /** Eventos compactos para armar después el mapa de cada operador / sitio de los Top 10. */
  const eventos: { op: string | null; sitio: string | null; p: { lat: number; lng: number } | null; marcador: (MarcadorMapa & { kmh: number }) | null; critico: boolean }[] = [];

  for (const x of filas) {
    const t = fechaFlexible(campo(x, 'Fecha', 'fecha', 'Fecha Inicio', 'fecha_hora'));
    if (!dentro(t)) continue;
    const nombre = campo(x, 'Operador', 'operador', 'Conductor', 'Conductor principal');
    const emp = campo(x, 'NO. EMPLEADO', 'No Empleado', 'no_empleado');
    if (!esOperador(nombre, emp)) continue;
    const p = punto(campo(x, 'Latitud', 'latitud', 'lat'), campo(x, 'Longitud', 'longitud', 'lng', 'lon'));
    if (f.zona && ubicacionFlota(x, p).zona !== f.zona) continue;

    total += 1;
    const kmh = numero(campo(x, 'Velocidad', 'velocidad_max', 'Velocidad maxima', 'Velocidad Máxima'));
    const op = resolver(nombre, emp);
    const unidad = textoCampo(campo(x, 'Unidad', 'unidad', 'ECO', 'Economico')) ?? '—';
    const sitio = textoCampo(campo(x, 'Sitio', 'sitio', 'Ubicacion', 'Ubicación', 'Tramo'));
    const critico = kmh !== null && kmh > UMBRAL_VELOCIDAD;

    if (p) calor.sumar(p); else sinCoordenadas += 1;
    const evento = {
      op: op?.nombre ?? null, sitio: sitio ? claveTexto(sitio) : null, p, critico,
      marcador: p ? {
        lat: p.lat, lng: p.lng, kmh: kmh ?? 0,
        titulo: kmh !== null ? `${Math.round(kmh)} km/h` : 'Exceso de velocidad',
        lineas: [`Velocidad: ${kmh !== null ? `${Math.round(kmh)} km/h` : '—'}`, `Unidad: ${unidad}`, `Operador: ${formatearNombreOperador(op?.nombre ?? null) ?? '—'}`, `Sitio: ${sitio ?? '—'}`, `Fecha y hora: ${fechaHora(t)}`],
        color: critico ? COLOR_EXCESO_CRITICO : COLOR_OTRO_EXCESO,
        critico
      } : null
    };
    eventos.push(evento);
    reincidencia.sumar(op, 1, critico ? 1 : 0);
    if (sitio) {
      const k = claveTexto(sitio);
      const s = sitios.get(k) ?? { etiqueta: sitio, valor: 0, criticos: 0 };
      s.valor += 1; if (critico) s.criticos += 1;
      sitios.set(k, s);
    }
    if (kmh === null || kmh <= 0) continue;
    suma += kmh; conValor += 1;
    maximas.maximo(op, kmh, `${unidad} · ${fechaCorta(t)}`);
    if (!maxima || kmh > maxima.kmh) {
      maxima = { kmh, operador: op?.nombre ?? 'Sin operador', unidad, fecha: fechaCorta(t), sitio: sitio ?? '—' };
    }
    if (critico) criticos += 1;
  }
  // Todos los eventos con coordenadas se marcan en el mapa (rojo > umbral, azul ≤ umbral).
  for (const e of eventos) if (e.marcador) marcadores.push(e.marcador);

  const topReincidencia = reincidencia.top(10);
  const topMaxima = maximas.top(10);
  const topSitios = [...sitios.values()].sort((a, b) => b.valor - a.valor || b.criticos - a.criticos).slice(0, 10);

  /** Agrupa los eventos por la clave dada en el mapa de cada etiqueta seleccionable. */
  const seleccion = (claves: Map<string, string>, claveDe: (e: (typeof eventos)[number]) => string | null) => {
    const acum = new Map<string, { calor: Calor; marcadores: (MarcadorMapa & { kmh: number })[]; sinCoordenadas: number; criticos: number }>();
    for (const e of eventos) {
      const k = claveDe(e);
      const etiqueta = k ? claves.get(k) : undefined;
      if (!etiqueta) continue;
      let a = acum.get(etiqueta);
      if (!a) acum.set(etiqueta, (a = { calor: new Calor(), marcadores: [], sinCoordenadas: 0, criticos: 0 }));
      if (e.p) a.calor.sumar(e.p); else a.sinCoordenadas += 1;
      if (e.marcador) a.marcadores.push(e.marcador);
      if (e.critico && e.marcador) a.criticos += 1;
    }
    const r: Record<string, SeleccionMapa> = {};
    for (const [etiqueta, a] of acum) {
      r[etiqueta] = {
        puntos: a.calor.lista(),
        marcadores: ordenarMarcadores(a.marcadores),
        conCoordenadas: a.marcadores.length,
        sinCoordenadas: a.sinCoordenadas,
        criticos: a.criticos
      };
    }
    return r;
  };
  const operadores = new Map([...topReincidencia, ...topMaxima].map((r) => [r.operador, r.operador] as const));
  const claveSitios = new Map(topSitios.map((s) => [claveTexto(s.etiqueta), s.etiqueta] as const));

  return {
    disponible: ok,
    total, criticos,
    promedio: conValor ? suma / conValor : null,
    maxima,
    puntos: calor.lista(),
    marcadores: ordenarMarcadores(marcadores),
    sinCoordenadas,
    topReincidencia,
    topMaxima,
    topSitios,
    porOperador: seleccion(operadores, (e) => e.op),
    porSitio: seleccion(claveSitios, (e) => e.sitio)
  };
}

/* ═════════════════════════ 4. ESTADÍAS ═════════════════════════ */

export interface DatosEstadias {
  disponible: boolean;
  registradas: number;
  noAutorizadas: number;
  /** true si no se pudo distinguir autorización y se analizan todas las estadías. */
  todas: boolean;
  promedioMin: number | null;
  /** Estadía individual con mayor "Duracion (min)" de todas las del período. */
  mayorEstadia: { min: number; operador: string; unidad: string | null; lugar: string | null; fecha: string } | null;
  estadoTop: Conteo | null;
  /**
   * Mapa de estadías: marcadores de todas las no autorizadas (y las de zona de riesgo),
   * rojos los de riesgo y azules los demás. `total` / `sinCoordenadas` cuentan solo
   * las de zona de riesgo (KPI); `sinCoordenadasMapa`, todas las del mapa.
   */
  riesgo: { puntos: PuntoMapa[]; marcadores: MarcadorMapa[]; total: number; sinCoordenadas: number; sinCoordenadasMapa: number };
  porEstado: Conteo[];
  topReincidencia: FilaRanking[];
  /** Las 10 estadías individuales más largas (una barra por estadía). */
  topIndividuales: FilaRanking[];
  /** Suma de "Duracion (min)" por operador. */
  topAcumuladas: FilaRanking[];
  topCercanas: FilaRanking[];
  /**
   * Estadías con coordenadas de cada operador que aparece en algún Top 10,
   * indexadas por su nombre (FilaRanking.operador): el mapa las muestra al
   * seleccionar la barra del operador.
   */
  porOperador: Record<string, MarcadorMapa[]>;
}

const MAX_MARCADORES_OPERADOR = 400;
const RE_RIESGO = /riesgo|insegur|no\s*segur|peligros|zona\s*roja/;
/** Estadía en zona de riesgo: rojo intenso, encima del resto. */
const COLOR_ESTADIA_RIESGO = '#DC2626';
/** Estadía en cualquier otra zona: azul cobalto. */
const COLOR_ESTADIA_OTRA = '#2563EB';

const hmm = (min: number | null) =>
  min === null ? '—' : `${Math.floor(Math.round(min) / 60)}:${String(Math.round(min) % 60).padStart(2, '0')} h`;

/** "DD/MM/YYYY HH:mm" a partir de las columnas de fecha y hora (ya en hora de México). */
function momentoEstadia(fecha: unknown, hora: unknown): string {
  const h = String(hora ?? '').trim().match(/^(\d{1,2}):(\d{2})/);
  return `${fechaCorta(fechaFlexible(fecha))}${h ? ` ${h[1].padStart(2, '0')}:${h[2]}` : ''}`;
}

/** Marcador de una estadía (con coordenadas) y el detalle de su popup. */
function marcadorEstadia(r: {
  x: FilaAnalisis; op: { nombre: string } | null; p: { lat: number; lng: number } | null;
  estado: string | null; min: number | null; noAut: boolean; unidad: string | null; distancia: number | null;
}, riesgoso: boolean): MarcadorMapa {
  return {
    lat: r.p!.lat, lng: r.p!.lng,
    titulo: riesgoso ? 'Estadía en zona de riesgo' : r.noAut ? 'Estadía no autorizada' : 'Estadía',
    color: riesgoso ? COLOR_ESTADIA_RIESGO : COLOR_ESTADIA_OTRA,
    critico: riesgoso,
    duracionMin: r.min,
    lineas: [
      `Operador: ${r.op?.nombre ?? '—'}`,
      `Unidad: ${r.unidad ?? '—'}`,
      `Tipo de zona: ${textoCampo(campo(r.x, 'Tipo de Zona', 'tipo_zona', 'Zona')) ?? '—'}`,
      `Inicio de la parada: ${momentoEstadia(campo(r.x, 'Fecha Inicio', 'Fecha'), campo(r.x, 'Hora Inicio'))}`,
      `Término de la parada: ${momentoEstadia(campo(r.x, 'Fecha Fin'), campo(r.x, 'Hora Fin'))}`,
      `Duración: ${hmm(r.min)}`,
      `Estado: ${nombreEstado(r.estado) ?? '—'}`,
      ...(r.distancia === null ? [] : [`Distancia al sitio: ${Math.round(r.distancia)} m`])
    ]
  };
}

/** Pestaña Estadias: resultado en caché por usuario y filtros (ver resultadoEnCache). */
export async function analisisEstadias(f: FiltrosOperativos): Promise<DatosEstadias> {
  return resultadoEnCache('estadias', f, () => calcularEstadias(f));
}

async function calcularEstadias(f: FiltrosOperativos): Promise<DatosEstadias> {
  await requerirContexto();
  const [{ ok, filas }, ops] = await Promise.all([leerSeguro('ESTADIAS'), cargarIndiceOperadores().catch(() => null)]);
  const resolver = crearResolver(ops);
  const esOperador = filtroOperador(f, resolver);
  const { dentro } = rango(f);

  type Reg = {
    x: FilaAnalisis; t: number; op: ReturnType<Resolver>; p: ReturnType<typeof punto>; estado: string | null;
    min: number | null; noAut: boolean; zonaTipo: string; distancia: number | null;
    unidad: string | null; lugar: string | null;
  };
  const registros: Reg[] = [];
  for (const x of filas) {
    const t = fechaFlexible(campo(x, 'Fecha Inicio', 'fecha_inicio', 'Fecha', 'fecha'));
    if (!dentro(t)) continue;
    const nombre = campo(x, 'Operador', 'operador', 'Conductor', 'Conductor principal');
    const emp = campo(x, 'NO. EMPLEADO', 'No Empleado', 'no_empleado');
    if (!esOperador(nombre, emp)) continue;
    const p = punto(campo(x, 'Latitud', 'latitud', 'lat'), campo(x, 'Longitud', 'longitud', 'lng', 'lon'));
    const { estado, zona } = ubicacionFlota(x, p);
    if (f.zona && zona !== f.zona) continue;
    const zonaTipo = sinAcentos(String(campo(x, 'Tipo de Zona', 'tipo_zona', 'Zona') ?? '')).toLowerCase();
    const min = numero(campo(x, 'Duracion (min)', 'duracion_min')) ?? minutosDuracion(campo(x, 'Duracion (h:mm)', 'Duracion'));
    registros.push({
      x, t, op: resolver(nombre, emp), p, estado,
      min: min !== null && min >= 0 ? min : null,
      noAut: estadiaNoAutorizada(x) || /no[\s-]?autoriz/.test(zonaTipo),
      zonaTipo,
      distancia: numero(campo(x, 'Distancia al sitio (m)', 'distancia_sitio_m', 'Distancia al sitio')),
      unidad: textoCampo(campo(x, 'Unidad', 'unidad', 'ECO', 'Eco', 'Economico')),
      lugar: textoCampo(campo(x, 'Sitio', 'sitio', 'Lugar', 'lugar', 'Ubicacion', 'Ubicación', 'Geocerca', 'Direccion', 'Dirección'))
    });
  }

  const noAut = registros.filter((r) => r.noAut);
  const todas = noAut.length === 0 && registros.length > 0;
  const universo = todas ? registros : noAut;

  const porEstado = contar(universo.map((r) => nombreEstado(r.estado) ?? 'Sin estado'));
  const conEstado = porEstado.filter((e) => e.etiqueta !== 'Sin estado');
  const reincidencia = new Ranking();
  const acumuladas = new Ranking();
  const cercanas = new Ranking();
  const duraciones: number[] = [];
  for (const r of universo) {
    reincidencia.sumar(r.op);
    if (r.min !== null) {
      duraciones.push(r.min);
      acumuladas.sumar(r.op, r.min);
    }
    if (r.distancia !== null && r.distancia >= 0 && r.distancia < DISTANCIA_CERCANA_M) cercanas.sumar(r.op);
  }

  // Mapa: todas las estadías no autorizadas (o todas, si no se distingue autorización)
  // más las de zona de riesgo aunque estén autorizadas. Rojo = zona de riesgo (encima);
  // azul = cualquier otra clasificación de "Tipo de Zona".
  const calor = new Calor();
  const enRiesgo: MarcadorMapa[] = [];
  const otras: MarcadorMapa[] = [];
  let totalRiesgo = 0, sinCoord = 0, sinCoordMapa = 0;
  // De mayor a menor duración: si se llega al tope de marcadores, se conservan las más largas.
  const porDuracion = (a: Reg, b: Reg) => (b.min ?? -1) - (a.min ?? -1);
  for (const r of [...registros].sort(porDuracion)) {
    const riesgoso = RE_RIESGO.test(r.zonaTipo);
    if (riesgoso) totalRiesgo += 1;
    if (!riesgoso && !todas && !r.noAut) continue;
    if (!r.p) { sinCoordMapa += 1; if (riesgoso) sinCoord += 1; continue; }
    calor.sumar(r.p, riesgoso ? 2 : 1);
    const lista = riesgoso ? enRiesgo : otras;
    if (lista.length < MAX_MARCADORES) lista.push(marcadorEstadia(r, riesgoso));
  }
  // Azules primero y rojos al final: los de riesgo quedan encima.
  const marcadores = [...otras, ...enRiesgo];

  const topReincidencia = reincidencia.top(10);
  const lugarDe = (r: Reg) => r.lugar ?? nombreEstado(r.estado);
  const topIndividuales: FilaRanking[] = universo
    .filter((r) => r.min !== null && r.op)
    .sort((a, b) => b.min! - a.min!)
    .slice(0, 10)
    .map((r) => ({
      operador: r.op!.nombre,
      valor: r.min!,
      detalle: [fechaCorta(r.t), lugarDe(r), r.unidad ? `Unidad ${r.unidad}` : null].filter(Boolean).join(' · ')
    }));
  const topAcumuladas = acumuladas.top(10);
  let mayor: Reg | null = null;
  for (const r of registros) if (r.min !== null && (!mayor || r.min > mayor.min!)) mayor = r;
  const topCercanas = cercanas.top(10);
  const seleccionables = new Set([...topReincidencia, ...topIndividuales, ...topAcumuladas, ...topCercanas].map((r) => r.operador));
  const porOperador: Record<string, MarcadorMapa[]> = {};
  for (const r of [...universo].sort(porDuracion)) {
    const nombre = r.op?.nombre;
    if (!nombre || !r.p || !seleccionables.has(nombre)) continue;
    const lista = (porOperador[nombre] ??= []);
    if (lista.length >= MAX_MARCADORES_OPERADOR) continue;
    lista.push(marcadorEstadia(r, RE_RIESGO.test(r.zonaTipo)));
  }
  // Los de zona de riesgo, al final para quedar encima.
  for (const lista of Object.values(porOperador)) lista.sort((a, b) => Number(!!a.critico) - Number(!!b.critico));

  return {
    disponible: ok,
    registradas: registros.length,
    noAutorizadas: noAut.length,
    todas,
    promedioMin: estadistica(duraciones).promedioMin,
    mayorEstadia: mayor
      ? { min: mayor.min!, operador: mayor.op?.nombre ?? '—', unidad: mayor.unidad, lugar: lugarDe(mayor), fecha: fechaCorta(mayor.t) }
      : null,
    estadoTop: conEstado[0] ?? null,
    riesgo: { puntos: calor.lista(), marcadores, total: totalRiesgo, sinCoordenadas: sinCoord, sinCoordenadasMapa: sinCoordMapa },
    porEstado: porEstado.slice(0, 32),
    topReincidencia,
    topIndividuales,
    topAcumuladas,
    topCercanas,
    porOperador
  };
}

/* ═════════════════════════ 5. SEGUIMIENTO (en vivo) ═════════════════════════ */

const COLUMNAS_SEG_INC = [
  'id', 'FECHA', 'HORA', '¿OP CONTESTO?', 'REPORTA', 'estatus', 'prioridad', 'area_escalamiento', 'creado_en', 'INCIDENCIA', 'folio'
] as const;
/** Cronómetro del área (supabase/reglas_transferencia.sql). */
const COLUMNAS_SEG_AREA = ['transferida_en', 'atendida_area_en'] as const;
/** Resolución y metas aplicadas (supabase/tiempos_area.sql). */
const COLUMNAS_SEG_TIEMPOS = ['resuelta_area_en', 'meta_respuesta_aplicada_min', 'meta_resolucion_aplicada_min'] as const;
type FilaIncSeg = Pick<FilaIncidencia, (typeof COLUMNAS_SEG_INC)[number]>
  & Partial<Pick<FilaIncidencia, (typeof COLUMNAS_SEG_AREA)[number] | (typeof COLUMNAS_SEG_TIEMPOS)[number] | 'situacion'>>;

export interface DatosSeguimiento {
  actualizado: string;
  kpis: { total: number; activas: number; criticasActivas: number; cerradas: number; canceladas: number; sinSeguimiento: number };
  atencion: { promedioMin: number | null; medianaMin: number | null; muestras: number };
  sla: { evaluados: number; dentro: number; fuera: number; vencidos: number; porVencer: number; enPlazo: number; cumplimiento: number | null };
  contesto: Conteo[];
  reporta: Conteo[];
  transferencia: { categorias: string[]; abiertas: number[]; cerradas: number[]; porArea: Conteo[] };
  /** Tiempos de cada incidencia asignada a un área; la pantalla los filtra y resume. false = falta ejecutar su SQL. */
  tiemposArea: { cronometro: boolean; resolucion: boolean; mediciones: MedicionArea[] };
  /** Incidencias abiertas con algún tiempo corriendo que ya excedió su meta. */
  fueraDeMeta: { total: number; sinAtender: number; sinResolver: number };
  coordinadores: { nombre: string; mes: number; semana: number; hoy: number }[];
  /** Incidencias capturadas por día de alta (sus seguimientos no cuentan). */
  tendencia: { dias: string[]; valores: number[] };
}

const POR_VENCER_MIN = 60;

function contesto(v: unknown): string {
  const k = claveTexto(v);
  if (VACIOS.has(k)) return 'Sin dato';
  if (/^(SI|S|YES|CONTESTO|SI CONTESTO)$/.test(k) || k.startsWith('SI ')) return 'Sí';
  if (/^(NO|N|NO CONTESTO)$/.test(k) || k.startsWith('NO ')) return 'No';
  return 'Sin dato';
}

export async function analisisSeguimiento(): Promise<DatosSeguimiento> {
  const ctx = await requerirContexto();
  let cronometroDisponible = true;
  let resolucionDisponible = true;
  const leerIncs = async (): Promise<FilaIncSeg[]> => {
    // De más a menos columnas: las que falten son de un SQL aún no ejecutado (situaciones, tiempos_area, reglas_transferencia).
    const extras: (readonly string[])[] = [
      [...COLUMNAS_SEG_AREA, ...COLUMNAS_SEG_TIEMPOS, 'situacion'], [...COLUMNAS_SEG_AREA, ...COLUMNAS_SEG_TIEMPOS], COLUMNAS_SEG_AREA, []
    ];
    for (const extra of extras) {
      cronometroDisponible = extra.includes('transferida_en');
      resolucionDisponible = extra.includes('resuelta_area_en');
      try {
        return await leerTodo<FilaIncSeg>(
          (a, b) => ctx.op.from(TABLAS.incidencias).select([...COLUMNAS_SEG_INC, ...extra].map(col).join(','))
            .gte('creado_en', FECHA_CORTE_OPERACION).order('id').range(a, b).returns<FilaIncSeg[]>(),
          'Leer INCIDENCIAS'
        );
      } catch (e) {
        if (!extra.length || (e as { detalle?: { code?: string } })?.detalle?.code !== '42703') throw e;
      }
    }
    return [];
  };
  // Corte operativo fijo: esta pestaña arranca en cero; las demás de Análisis leen el histórico.
  const [incs, segsTodos, tipos, situaciones] = await Promise.all([
    leerIncs(),
    leerTodo<Pick<FilaSeguimiento, 'id_incidencia' | 'fecha_hora' | 'coordinador' | 'fecha_limite'>>(
      (a, b) => ctx.op.from(TABLAS.seguimientos).select('id_incidencia,fecha_hora,coordinador,fecha_limite').gte('fecha_hora', FECHA_CORTE_OPERACION).order('fecha_hora').range(a, b),
      'Leer SEGUIMIENTOS'
    ),
    listarTiposIncidencia().catch(() => []),
    listarSituaciones().catch(() => [])
  ]);
  const ahora = Date.now();
  const estadoDe = (x: FilaIncSeg): EstatusIncidencia =>
    esCerrada(x.estatus) ? 'cerrada' : claveTexto(x.estatus).startsWith('CANCELAD') ? 'cancelada' : 'abierta';
  const incPorId = new Map(incs.map((x) => [String(x.id), x]));
  // Seguimientos nuevos de incidencias previas al corte tampoco cuentan.
  const segs = segsTodos.filter((s) => incPorId.has(String(s.id_incidencia)));

  // Seguimientos por incidencia (ordenados por fecha).
  const porInc = new Map<string, { t: number; limite: number | null }[]>();
  for (const s of segs) {
    const t = Date.parse(s.fecha_hora);
    if (Number.isNaN(t)) continue;
    const l = s.fecha_limite ? Date.parse(s.fecha_limite) : NaN;
    const lista = porInc.get(String(s.id_incidencia)) ?? [];
    lista.push({ t, limite: Number.isNaN(l) ? null : l });
    porInc.set(String(s.id_incidencia), lista);
  }

  // Tiempo a primer contacto: desde creado_en (o FECHA/HORA) al primer seguimiento.
  const primera: number[] = [];
  let sinSeguimiento = 0;
  for (const x of incs) {
    const lista = porInc.get(String(x.id));
    if (!lista?.length) { if (estadoDe(x) === 'abierta') sinSeguimiento += 1; continue; }
    const origen = leerFecha(x.creado_en)?.fecha.getTime() ?? momentoIncidencia(x);
    if (origen === null) continue;
    const m = (Math.min(...lista.map((s) => s.t)) - origen) / 60_000;
    if (m >= 0 && m < 60 * 24 * 60) primera.push(m);
  }

  // SLA: cada seguimiento con fecha_limite se cumple si el siguiente llegó a tiempo.
  const sla = { evaluados: 0, dentro: 0, fuera: 0, vencidos: 0, porVencer: 0, enPlazo: 0 };
  for (const [id, lista] of porInc) {
    lista.sort((a, b) => a.t - b.t);
    const inc = incPorId.get(id);
    const estado = inc ? estadoDe(inc) : 'abierta';
    lista.forEach((s, i) => {
      if (s.limite === null) return;
      const siguiente = lista[i + 1];
      if (siguiente) {
        sla.evaluados += 1;
        if (siguiente.t <= s.limite) sla.dentro += 1; else sla.fuera += 1;
      } else if (estado !== 'abierta') {
        // Cerrada o cancelada después del último compromiso: se considera atendido.
        sla.evaluados += 1;
        sla.dentro += 1;
      } else if (s.limite < ahora) {
        sla.evaluados += 1;
        sla.vencidos += 1;
      } else if (s.limite - ahora <= POR_VENCER_MIN * 60_000) sla.porVencer += 1;
      else sla.enPlazo += 1;
    });
  }

  // Transferidas (con área de escalamiento) vs. atendidas directamente.
  const trans = { abiertas: [0, 0, 0], cerradas: [0, 0, 0] };
  const areas: string[] = [];
  for (const x of incs) {
    const e = estadoDe(x);
    if (e === 'cancelada') continue;
    const area = x.area_escalamiento?.trim();
    const i = area ? 0 : e === 'cerrada' ? 1 : 2;
    if (e === 'cerrada') trans.cerradas[i] += 1; else trans.abiertas[i] += 1;
    if (area) areas.push(area);
  }

  // Tiempos por área: asignación -> En proceso (respuesta) y -> Resuelta (resolución).
  const tipoPorClave = new Map(tipos.flatMap((t) => [claveTexto(t.descripcion), claveTexto(t.codigo)].map((k) => [k, t] as const)));
  const nombreArea = new Map<string, string>();
  const mediciones: MedicionArea[] = [];
  const areasUsuario = ctx.sesion.areasIncidencias ?? null;
  for (const x of incs) {
    const estatus = estadoDe(x);
    const areaFila = x.area_escalamiento?.trim();
    const asignada = x.transferida_en ? Date.parse(x.transferida_en) : NaN;
    if (estatus === 'cancelada' || !areaFila || !x.transferida_en || Number.isNaN(asignada)) continue;
    const area = nombreArea.get(claveTexto(areaFila)) ?? areaFila;
    nombreArea.set(claveTexto(areaFila), area);
    const regla = tipoPorClave.get(claveTexto(x['INCIDENCIA']));
    // Solo registro: informativa, no la atiende un área (mismo criterio que cruzarIncidencias).
    if (esSinSeguimiento(regla?.tiempoSeguimientoMinutos) && minutosDeSituacion(situaciones, x.situacion) === null) continue;
    const m = { estatus, transferidaEn: x.transferida_en, atendidaAreaEn: x.atendida_area_en ?? null, resueltaAreaEn: x.resuelta_area_en ?? null };
    mediciones.push({
      ...m, visible: areaPermitida(area, areasUsuario) ? { id: String(x.id), folio: x.folio } : undefined, areaEscalamiento: area, tipo: regla?.descripcion ?? textoCampo(x['INCIDENCIA']) ?? 'Sin tipo',
      estado: estadoVisual({ ...m, ultimoSeguimientoFecha: null }),
      // Metas vigentes al asignarla; sin supabase/tiempos_area.sql, la de respuesta actual de la regla.
      metaRespuestaAreaMin: x.meta_respuesta_aplicada_min !== undefined ? x.meta_respuesta_aplicada_min
        : regla && (!regla.areaTransferenciaAuto || claveTexto(regla.areaTransferenciaAuto) === claveTexto(area)) ? regla.metaRespuestaAreaMinutos : null,
      metaResolucionAreaMin: x.meta_resolucion_aplicada_min ?? null
    });
  }
  // La tarjeta abre Incidencias, que solo muestra las áreas permitidas del usuario.
  const fuera = mediciones.filter((m) => m.visible && metasVencidas(tiemposArea(m, new Date(ahora))).length);
  const sinAtender = fuera.filter((m) => !m.atendidaAreaEn).length;

  // Carga por coordinador y tendencia diaria (14 días).
  const hoy = partesFecha(new Date(ahora));
  const claveDia = (t: number) => {
    const p = partesFecha(new Date(t));
    return `${p.anio}-${String(p.mes).padStart(2, '0')}-${String(p.dia).padStart(2, '0')}`;
  };
  const claveHoy = `${hoy.anio}-${String(hoy.mes).padStart(2, '0')}-${String(hoy.dia).padStart(2, '0')}`;
  const dias = Array.from({ length: 14 }, (_, i) => claveDia(ahora - (13 - i) * DIA));
  const idxDia = new Map(dias.map((d, i) => [d, i]));
  const tendencia = dias.map(() => 0);
  const coord = new Map<string, { nombre: string; mes: number; semana: number; hoy: number }>();
  for (const s of segs) {
    const t = Date.parse(s.fecha_hora);
    if (Number.isNaN(t) || ahora - t > 30 * DIA) continue;
    const d = claveDia(t);
    const nombre = formatearNombreOperador(s.coordinador) ?? 'Sin coordinador';
    const k = firmaNombre(nombre);
    const c = coord.get(k) ?? { nombre, mes: 0, semana: 0, hoy: 0 };
    c.mes += 1;
    if (ahora - t <= 7 * DIA) c.semana += 1;
    if (d === claveHoy) c.hoy += 1;
    coord.set(k, c);
  }
  // Cada incidencia capturada cuenta una vez, el día de su alta (sin sus seguimientos), aunque su tipo se haya renombrado o eliminado del catálogo.
  for (const x of incs) {
    const t = Date.parse(x.creado_en ?? '');
    if (Number.isNaN(t)) continue;
    const i = idxDia.get(claveDia(t));
    if (i !== undefined) tendencia[i] += 1;
  }

  const activas = incs.filter((x) => estadoDe(x) === 'abierta');
  const fueraTotal = sla.fuera + sla.vencidos;
  return {
    actualizado: new Date(ahora).toISOString(),
    kpis: {
      total: incs.length,
      activas: activas.length,
      criticasActivas: activas.filter((x) => esCritica(x.prioridad)).length,
      cerradas: incs.filter((x) => estadoDe(x) === 'cerrada').length,
      canceladas: incs.filter((x) => estadoDe(x) === 'cancelada').length,
      sinSeguimiento
    },
    atencion: (() => {
      const e = estadistica(primera);
      return { promedioMin: e.promedioMin, medianaMin: e.medianaMin, muestras: e.muestras };
    })(),
    sla: { ...sla, cumplimiento: sla.dentro + fueraTotal ? (sla.dentro / (sla.dentro + fueraTotal)) * 100 : null },
    contesto: (() => {
      const c = contar(incs.map((x) => contesto(x['¿OP CONTESTO?'])));
      const orden = ['Sí', 'No', 'Sin dato'];
      return orden.map((o) => c.find((r) => r.etiqueta === o) ?? { etiqueta: o, valor: 0 });
    })(),
    reporta: contar(incs.map((x) => textoCampo(x['REPORTA'])?.toUpperCase() ?? 'Sin dato'), 12),
    transferencia: {
      categorias: ['Transferidas a otra área', 'Atendidas directamente', 'Pendientes sin escalar'],
      abiertas: trans.abiertas,
      cerradas: trans.cerradas,
      porArea: contar(areas, 10)
    },
    tiemposArea: { cronometro: cronometroDisponible, resolucion: resolucionDisponible, mediciones },
    fueraDeMeta: { total: fuera.length, sinAtender, sinResolver: fuera.length - sinAtender },
    coordinadores: [...coord.values()].sort((a, b) => b.mes - a.mes).slice(0, 12),
    tendencia: { dias: dias.map((d) => `${d.slice(8)}/${d.slice(5, 7)}`), valores: tendencia }
  };
}
