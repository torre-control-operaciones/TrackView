import 'server-only';

import type { FilaIncidencia, FilaSeguimiento } from '@/lib/types/operacion';
import type { FilaAnalisis } from '@/lib/types/flota';
import type { Incidencia } from '@/lib/types/dominio';
import {
  AREA_SIN_ASIGNAR, AREA_TODAS, PERIODOS_ANALISIS, PERIODO_PREDETERMINADO, UMBRAL_VELOCIDAD_CRITICA,
  type AnalisisOperativo, type AreaAnalisis, type PeriodoAnalisis, type Segmento,
  type TelemetriaEstadias, type TelemetriaVelocidades
} from '@/lib/types/analisis';
import { claveMes, leerFecha, mesesEntre } from '@/lib/utils/fechas';
import { TABLAS, leerTodo } from './base';
import { requerirContexto } from './contexto';
import { aIncidencia } from './mapeos';
import { listarOpciones } from './catalogos.service';
import { leerTablaAnalisis } from './flota.service';

const DIA = 86_400_000;

/** Minúsculas, sin acentos ni espacios repetidos. */
function llave(v: unknown): string {
  return String(v ?? '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/\s+/g, ' ').trim();
}

/** Primera letra en mayúscula ("CON COSTO" -> "Con costo"). */
function capital(v: string): string {
  const t = v.trim().toLowerCase();
  return t.charAt(0).toUpperCase() + t.slice(1);
}

const VACIOS = new Set(['', 'nd', 'n/d', 'n/a', 'na', 'none', 'null', '-', '--', '0', 'sin dato', 'sin siniestro', 'no aplica']);
const esVacio = (v: unknown) => VACIOS.has(llave(v));

export function normalizarPeriodo(v: unknown): PeriodoAnalisis {
  return PERIODOS_ANALISIS.find((p) => p.clave === v)?.clave ?? PERIODO_PREDETERMINADO;
}

/** Inicio del período (null = todo el historial). */
function inicioPeriodo(periodo: PeriodoAnalisis, ahora: Date): Date | null {
  switch (periodo) {
    case '30d': return new Date(ahora.getTime() - 30 * DIA);
    case '90d': return new Date(ahora.getTime() - 90 * DIA);
    case '6m': return new Date(ahora.getTime() - 182 * DIA);
    case '12m': return new Date(ahora.getTime() - 365 * DIA);
    case 'anio': return new Date(Date.UTC(ahora.getUTCFullYear(), 0, 1, 6));
    case 'todo': return null;
  }
}

/** Fecha operativa de la incidencia: columna FECHA o, si falta, creado_en. */
function fechaIncidencia(i: Incidencia): Date | null {
  return leerFecha(i.fecha)?.fecha ?? leerFecha(i.creadoEn)?.fecha ?? null;
}

/** Cuenta por etiqueta normalizada, conserva la primera forma escrita y ordena de mayor a menor. */
function contar(valores: string[]): Segmento[] {
  const m = new Map<string, Segmento>();
  for (const v of valores) {
    const k = llave(v);
    const s = m.get(k);
    if (s) s.valor++;
    else m.set(k, { etiqueta: v, valor: 1 });
  }
  return [...m.values()].sort((a, b) => b.valor - a.valor || a.etiqueta.localeCompare(b.etiqueta, 'es'));
}

/** Deja los `max - 1` primeros y agrupa el resto en "Otros". */
function plegar(segmentos: Segmento[], max: number): Segmento[] {
  if (segmentos.length <= max) return segmentos;
  const visibles = segmentos.slice(0, max - 1);
  const resto = segmentos.slice(max - 1).reduce((s, x) => s + x.valor, 0);
  const otros = visibles.find((s) => llave(s.etiqueta) === 'otros');
  if (otros) {
    otros.valor += resto;
    return visibles.sort((a, b) => b.valor - a.valor);
  }
  return [...visibles, { etiqueta: 'Otros', valor: resto }];
}

function etiquetaResponsabilidad(v: string | null): string {
  const k = llave(v);
  if (esVacio(k)) return 'Sin dato';
  if (k.startsWith('no responsable')) return 'No responsable';
  if (k.startsWith('responsable')) return 'Responsable';
  if (k.startsWith('afectad')) return 'Afectado';
  return capital(k);
}

function etiquetaCosto(v: string | null): string {
  const k = llave(v);
  if (esVacio(k)) return 'Sin dato';
  return capital(k);
}

export const generoCosto = (i: Pick<Incidencia, 'generoCosto'>) => llave(i.generoCosto) === 'con costo';

function mediana(valores: number[]): number | null {
  if (!valores.length) return null;
  const o = [...valores].sort((a, b) => a - b);
  const m = Math.floor(o.length / 2);
  return o.length % 2 ? o[m] : (o[m - 1] + o[m]) / 2;
}

/* ───────── ESTADIAS / VELOCIDADES (columnas heredadas de CSV) ───────── */

/** Valor de la primera columna que coincida (sin importar mayúsculas, acentos ni signos). */
function campo(f: FilaAnalisis, ...nombres: string[]): unknown {
  const buscadas = nombres.map((n) => llave(n).replace(/[^a-z0-9%]/g, ''));
  for (const [k, v] of Object.entries(f)) {
    if (buscadas.includes(llave(k).replace(/[^a-z0-9%]/g, '')) && v !== null && v !== '') return v;
  }
  return undefined;
}

function numero(v: unknown): number | null {
  if (v === null || v === undefined || v === '') return null;
  const n = Number(String(v).replace('%', '').replace(',', '.').trim());
  return Number.isFinite(n) ? n : null;
}

/** "h:mm" (puede pasar de 24 h) o número de minutos. */
function minutos(v: unknown): number | null {
  const s = String(v ?? '').trim();
  const hm = s.match(/^(\d+):([0-5]?\d)(?::[0-5]?\d)?$/);
  return hm ? +hm[1] * 60 + +hm[2] : numero(s);
}

function resumirEstadias(filas: FilaAnalisis[] | null, enRango: (d: Date | null) => boolean): TelemetriaEstadias {
  if (!filas) return { disponible: false, total: 0, noAutorizadas: 0, duracionPromedioMin: null };
  let total = 0, noAutorizadas = 0, suma = 0, conDuracion = 0;
  for (const f of filas) {
    const d = leerFecha(campo(f, 'Fecha Inicio', 'fecha_inicio', 'Fecha', 'fecha'))?.fecha ?? null;
    if (!enRango(d)) continue;
    total++;
    const estado = llave(campo(f, 'Estado', 'estatus'));
    const na = numero(campo(f, 'No Autorizadas', 'no_autorizadas'));
    const pctNa = numero(campo(f, '% No Autorizadas', 'pct_no_autorizadas'));
    if (estado.includes('no autoriz') || (na ?? 0) > 0 || (pctNa ?? 0) > 0) noAutorizadas++;
    const dur = numero(campo(f, 'Duracion (min)', 'duracion_min')) ?? minutos(campo(f, 'Duracion (h:mm)', 'duracion'));
    if (dur !== null && dur >= 0) { suma += dur; conDuracion++; }
  }
  return { disponible: true, total, noAutorizadas, duracionPromedioMin: conDuracion ? suma / conDuracion : null };
}

function resumirVelocidades(filas: FilaAnalisis[] | null, enRango: (d: Date | null) => boolean): TelemetriaVelocidades {
  if (!filas) return { disponible: false, total: 0, maximaKmh: null, criticos: 0 };
  let total = 0, criticos = 0, maxima: number | null = null;
  for (const f of filas) {
    const d = leerFecha(campo(f, 'Fecha', 'fecha', 'Fecha Inicio'))?.fecha ?? null;
    if (!enRango(d)) continue;
    total++;
    const v = numero(campo(f, 'Velocidad', 'velocidad_max', 'Velocidad maxima'));
    if (v === null) continue;
    if (maxima === null || v > maxima) maxima = v;
    if (v >= UMBRAL_VELOCIDAD_CRITICA) criticos++;
  }
  return { disponible: true, total, maximaKmh: maxima, criticos };
}

/** Lee una tabla de Flota sin tumbar el módulo si no está disponible. */
async function leerOpcional(tabla: 'ESTADIAS' | 'VELOCIDADES'): Promise<FilaAnalisis[] | null> {
  try {
    return await leerTablaAnalisis(tabla, 50_000);
  } catch (e) {
    console.error(`[analisis] No se pudo leer ${tabla}:`, e);
    return null;
  }
}

/* ───────── Servicio ───────── */

export interface FiltrosAnalisis {
  periodo?: unknown;
  area?: unknown;
}

/**
 * Indicadores operativos de toda la flota para el período y el área elegidos.
 * El período se aplica sobre la fecha operativa (FECHA de la incidencia,
 * "Fecha Inicio" de ESTADIAS y "Fecha" de VELOCIDADES); el área solo filtra
 * INCIDENCIAS (la telemetría no tiene área de escalamiento).
 */
export async function obtenerAnalisis(filtros: FiltrosAnalisis = {}, ahora = new Date()): Promise<AnalisisOperativo> {
  const ctx = await requerirContexto();
  const [filasInc, filasSeg, areasCatalogo, estadias, velocidades] = await Promise.all([
    leerTodo<FilaIncidencia>(
      (a, b) => ctx.op.from(TABLAS.incidencias).select('*').order('id').range(a, b),
      'Leer INCIDENCIAS'
    ),
    leerTodo<FilaSeguimientoAnalisis>(
      (a, b) => ctx.op.from(TABLAS.seguimientos).select('id_incidencia, fecha_hora').order('id').range(a, b),
      'Leer SEGUIMIENTOS'
    ),
    listarOpciones('areas_escalamiento'),
    leerOpcional('ESTADIAS'),
    leerOpcional('VELOCIDADES')
  ]);
  return calcularAnalisis({ filasInc, filasSeg, areasCatalogo, estadias, velocidades }, filtros, ahora);
}

type FilaSeguimientoAnalisis = Pick<FilaSeguimiento, 'id_incidencia' | 'fecha_hora'>;

export interface EntradasAnalisis {
  filasInc: FilaIncidencia[];
  filasSeg: FilaSeguimientoAnalisis[];
  areasCatalogo: string[];
  /** null = la tabla no se pudo leer. */
  estadias: FilaAnalisis[] | null;
  velocidades: FilaAnalisis[] | null;
}

/** Cálculo puro (sin acceso a datos) de los indicadores. */
export function calcularAnalisis(
  { filasInc, filasSeg, areasCatalogo, estadias, velocidades }: EntradasAnalisis,
  filtros: FiltrosAnalisis,
  ahora: Date
): AnalisisOperativo {
  const periodo = normalizarPeriodo(filtros.periodo);
  const incidencias = filasInc.map(aIncidencia);

  // Áreas: catálogo + las que existan en los registros.
  const areas = [...new Set([...areasCatalogo, ...incidencias.map((i) => i.areaEscalamiento ?? '').filter(Boolean)])]
    .sort((a, b) => a.localeCompare(b, 'es'));
  const areaPedida = typeof filtros.area === 'string' ? filtros.area.trim().slice(0, 80) : '';
  const area: AreaAnalisis = areaPedida === AREA_SIN_ASIGNAR
    ? AREA_SIN_ASIGNAR
    : areas.find((a) => llave(a) === llave(areaPedida)) ?? AREA_TODAS;

  // Rango. "Todo el historial" arranca en el registro más antiguo.
  const fechas = new Map(incidencias.map((i) => [i.id, fechaIncidencia(i)]));
  const conFecha = [...fechas.values()].filter((d): d is Date => d !== null);
  const desde = inicioPeriodo(periodo, ahora)
    ?? (conFecha.length ? new Date(Math.min(...conFecha.map((d) => d.getTime()))) : new Date(ahora.getTime() - 365 * DIA));
  // Un día de tolerancia: las fechas sin hora se guardan a mediodía UTC.
  const limite = ahora.getTime() + DIA;
  const enRango = (d: Date | null) => d !== null && d.getTime() >= desde.getTime() && d.getTime() <= limite;

  const delArea = (i: Incidencia) =>
    area === AREA_TODAS ||
    (area === AREA_SIN_ASIGNAR ? !i.areaEscalamiento : llave(i.areaEscalamiento) === llave(area));

  const lista = incidencias.filter((i) => delArea(i) && enRango(fechas.get(i.id) ?? null));
  const sinFecha = incidencias.filter((i) => delArea(i) && !fechas.get(i.id)).length;

  // Tiempo de atención: del registro (creado_en) al primer seguimiento.
  const primerSeguimiento = new Map<string, number>();
  for (const s of filasSeg) {
    const t = leerFecha(s.fecha_hora)?.fecha.getTime();
    if (t === undefined) continue;
    const k = String(s.id_incidencia);
    const actual = primerSeguimiento.get(k);
    if (actual === undefined || t < actual) primerSeguimiento.set(k, t);
  }
  const tiempos: number[] = [];
  let atendidas = 0;
  for (const i of lista) {
    const primero = primerSeguimiento.get(i.id);
    if (primero === undefined) continue;
    atendidas++;
    const registro = leerFecha(i.creadoEn)?.fecha.getTime();
    if (registro !== undefined && primero >= registro) tiempos.push((primero - registro) / 60_000);
  }

  // Siniestros: números distintos y válidos.
  const numerosSiniestro = new Set<string>();
  let incidenciasConSiniestro = 0;
  for (const i of lista) {
    if (esVacio(i.noSiniestro)) continue;
    incidenciasConSiniestro++;
    numerosSiniestro.add(llave(i.noSiniestro).replace(/\s+/g, ''));
  }

  // Tendencia mensual (mínimo 3 meses para que sea legible).
  const inicioTendencia = new Date(Math.min(desde.getTime(), ahora.getTime() - 62 * DIA));
  const tendencia = mesesEntre(inicioTendencia, ahora).map((mes) => ({ mes, total: 0, criticas: 0 }));
  const indiceMes = new Map(tendencia.map((p, n) => [p.mes, n]));
  for (const i of incidencias) {
    const d = fechas.get(i.id);
    if (!d || !delArea(i) || d.getTime() > limite) continue;
    const n = indiceMes.get(claveMes(d));
    if (n === undefined) continue;
    tendencia[n].total++;
    if (i.prioridad === 'Crítica') tendencia[n].criticas++;
  }

  // Desglose por área: todas las del catálogo (aunque sean cero) + "Sin asignar".
  const conteoArea = new Map<string, number>();
  for (const i of lista) {
    const k = i.areaEscalamiento ? (areas.find((a) => llave(a) === llave(i.areaEscalamiento)) ?? i.areaEscalamiento) : 'Sin asignar';
    conteoArea.set(k, (conteoArea.get(k) ?? 0) + 1);
  }
  const visiblesArea = area === AREA_TODAS ? [...areas, 'Sin asignar'] : [...conteoArea.keys()];
  const porArea: Segmento[] = [...new Set(visiblesArea)]
    .map((etiqueta) => ({ etiqueta, valor: conteoArea.get(etiqueta) ?? 0 }))
    .sort((a, b) => b.valor - a.valor || a.etiqueta.localeCompare(b.etiqueta, 'es'));

  return {
    periodo,
    area,
    areas,
    desde: desde.toISOString(),
    hasta: ahora.toISOString(),
    kpis: {
      total: lista.length,
      criticas: lista.filter((i) => i.prioridad === 'Crítica').length,
      abiertas: lista.filter((i) => i.estatus === 'abierta').length,
      generaronCosto: lista.filter(generoCosto).length,
      siniestros: numerosSiniestro.size,
      incidenciasConSiniestro,
      atencion: {
        atendidas,
        promedioMin: tiempos.length ? tiempos.reduce((s, t) => s + t, 0) / tiempos.length : null,
        medianaMin: mediana(tiempos)
      }
    },
    tendencia,
    porTipo: plegar(contar(lista.map((i) => i.tipo ?? 'Sin tipo')), 8),
    porArea,
    siniestralidad: {
      responsabilidad: contar(lista.map((i) => etiquetaResponsabilidad(i.responsabilidad))),
      costo: plegar(contar(lista.map((i) => etiquetaCosto(i.generoCosto))), 7),
      conSiniestro: incidenciasConSiniestro,
      sinSiniestro: lista.length - incidenciasConSiniestro
    },
    estadias: resumirEstadias(estadias, enRango),
    velocidades: resumirVelocidades(velocidades, enRango),
    sinFecha
  };
}
