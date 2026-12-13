import 'server-only';

import type { FilaIncidencia } from '@/lib/types/operacion';
import type { FilaAnalisis } from '@/lib/types/flota';
import { claveEco } from '@/lib/utils/claves';
import { TABLAS, col, leerTodo } from '../base';
import { requerirContexto } from '../contexto';
import { crearAdminOperacion, crearClienteOperacion } from '@/lib/supabase/operacion';
import { cargarIndiceFlota, leerTablaAnalisis } from '../flota.service';
import { cargarIndiceOperadores } from '../operadores.service';
import { categoriaEstatus } from '../unidades.service';
import {
  VACIOS, campo, claveTexto, dictamenCosto, esCerrada, esCritica, estadiaNoAutorizada, estadistica,
  fechaFlexible, legible, minutosDuracion, momentoIncidencia, numero, siniestroValido
} from '../analisis.service';
import {
  META_VISIBILIDAD, UMBRAL_VELOCIDAD as UMBRAL_CRITICO, analisisCamaras, analisisEstadias, analisisVelocidad,
  normalizarFiltrosOperativos, type DatosCamaras, type DatosEstadias, type DatosVelocidad
} from '../analisis-operativo.service';
import { formatearNombreOperador } from '@/lib/utils/nombres';
import { PROMPT_SISTEMA_OPERACION, consultarModelo, modeloConfigurado, recortar } from './modelo-ia';

/**
 * Detector estadístico de patrones repetitivos (últimos 30 días, ambos
 * proyectos de Supabase). Las cifras y hallazgos los calcula siempre el motor
 * interno en TypeScript (deterministas, siempre disponibles). Con GEMINI_API_KEY
 * (o GROQ_API_KEY), un modelo de lenguaje redacta el resumen ejecutivo y afina las
 * recomendaciones; si no hay token o el modelo falla, se usa el texto interno.
 *   1. Agregados deterministas de INCIDENCIAS + SEGUIMIENTOS (Operación).
 *   2. Rankings de VELOCIDADES, ESTADIAS y CAMARAS (Flota), los mismos que
 *      usan las pestañas de Análisis.
 *   3. Reglas de severidad que convierten las cifras en hallazgos / focos rojos.
 */

export const DIAS_PATRONES = 30;
const DIA = 86_400_000;
/** Umbrales operativos. */
const UMBRAL_VELOCIDAD = 120;
const UMBRAL_ESTADIA_MIN = 180;

export type CategoriaHallazgo =
  | 'unidades' | 'ubicaciones' | 'siniestros' | 'velocidad' | 'estadias' | 'horarios' | 'atencion' | 'operadores' | 'camaras';
export type Severidad = 'alta' | 'media' | 'baja';

export interface Hallazgo {
  titulo: string;
  descripcion: string;
  categoria: CategoriaHallazgo;
  severidad: Severidad;
  evidencia: string;
  recomendacion: string;
}

export interface ResultadoPatrones {
  generadoEn: string;
  desde: string;
  hasta: string;
  resumen: string;
  hallazgos: Hallazgo[];
  /** 'estadistico': solo motor interno. 'ia': cifras del motor interno redactadas por el modelo de lenguaje. */
  fuente: 'estadistico' | 'ia';
  /** Modelo que redactó el texto (solo con fuente 'ia'). */
  modelo?: string;
  aviso: string | null;
  registros: { incidencias: number; seguimientos: number; estadias: number; velocidades: number; unidades: number; operadores: number };
  /** Próximo análisis automático (8:00 a.m. de México). */
  proximaActualizacion?: string;
}

interface Conteo { etiqueta: string; total: number; extra?: Record<string, number | string> }

export interface AgregadosPatrones {
  desde: string;
  hasta: string;
  registros: ResultadoPatrones['registros'];
  incidencias: {
    total: number; abiertas: number; criticas: number; conSiniestro: number; conCosto: number;
    porTipo: Conteo[];
    unidadesRecurrentes: Conteo[];
    operadoresRecurrentes: Conteo[];
    ubicaciones: Conteo[];
    siniestrosPorUbicacion: Conteo[];
    porFranjaHoraria: Conteo[];
    horasPico: Conteo[];
    porDiaSemana: Conteo[];
  };
  atencionPorArea: { area: string; incidencias: number; abiertas: number; vencidas: number; medianaPrimeraAtencionMin: number | null; sinSeguimiento: number }[];
  velocidades: { eventos: number; excesos: number; umbralKmh: number; unidadesRepetitivas: Conteo[]; ubicaciones: Conteo[] } | null;
  estadias: { eventos: number; prolongadas: number; noAutorizadas: number; umbralMin: number; unidadesRepetitivas: Conteo[]; ubicaciones: Conteo[] } | null;
  flota: { unidades: number; enMantenimiento: number; fueraServicio: number; enTallerConIncidencias: Conteo[] };
  operadores: { total: number; porEstatus: Conteo[] };
}

/* ───────── Utilidades ───────── */

const DIAS_SEMANA = ['Domingo', 'Lunes', 'Martes', 'Miércoles', 'Jueves', 'Viernes', 'Sábado'];
const FRANJAS = ['Madrugada (00-06 h)', 'Mañana (06-12 h)', 'Tarde (12-18 h)', 'Noche (18-24 h)'];

class Contador {
  private mapa = new Map<string, { etiqueta: string; total: number; extra: Record<string, number> }>();
  sumar(etiqueta: string | null, extra: Record<string, number> = {}) {
    if (!etiqueta) return;
    const k = claveTexto(etiqueta);
    if (!k || VACIOS.has(k)) return;
    const r = this.mapa.get(k) ?? { etiqueta, total: 0, extra: {} };
    r.total += 1;
    for (const [c, v] of Object.entries(extra)) r.extra[c] = (r.extra[c] ?? 0) + v;
    this.mapa.set(k, r);
  }
  top(n: number, minimo = 1): Conteo[] {
    return [...this.mapa.values()]
      .filter((r) => r.total >= minimo)
      .sort((a, b) => b.total - a.total || a.etiqueta.localeCompare(b.etiqueta, 'es'))
      .slice(0, n)
      .map((r) => (Object.keys(r.extra).length ? { etiqueta: r.etiqueta, total: r.total, extra: r.extra } : { etiqueta: r.etiqueta, total: r.total }));
  }
}

const textoCorto = (v: unknown, max = 80) => {
  const t = String(v ?? '').replace(/\s+/g, ' ').trim();
  return t ? (t.length > max ? `${t.slice(0, max)}…` : t) : null;
};

/** Hora local de México (UTC-6) de la incidencia. */
function horaLocal(f: Pick<FilaIncidencia, 'HORA'>, t: number): number {
  const h = String(f['HORA'] ?? '').trim().match(/^(\d{1,2}):\d{2}/);
  if (h && +h[1] < 24) return +h[1];
  return new Date(t - 6 * 3_600_000).getUTCHours();
}

const COLUMNAS = [
  'id', 'folio', 'FECHA', 'HORA', 'INCIDENCIA', 'UNIDAD', 'OPERADOR', 'NO. EMPLEADO', 'UBICACION',
  'NO. DE SINIESTRO', 'GENERO COSTO', 'estatus', 'prioridad', 'area_escalamiento', 'proximo_seguimiento', 'creado_en'
] as const;
type FilaInc = Pick<FilaIncidencia, (typeof COLUMNAS)[number]>;

/* ───────── Agregados deterministas ───────── */

export async function calcularAgregadosPatrones(dias = DIAS_PATRONES): Promise<AgregadosPatrones> {
  const ctx = await requerirContexto();
  const ahora = Date.now();
  const desde = ahora - dias * DIA;
  const enPeriodo = (t: number | null): t is number => t !== null && t >= desde && t <= ahora + DIA;
  // Prefiltro en la base por creado_en con holgura (FECHA capturada puede ser anterior al alta).
  const holgura = new Date(desde - 60 * DIA).toISOString();

  const seguro = <T,>(p: Promise<T>) => p.then((v) => ({ ok: true as const, v }), (e: unknown) => ({ ok: false as const, e }));

  const [filasInc, filasSeg, estadias, velocidades, flota, ops] = await Promise.all([
    leerTodo<FilaInc>(
      (a, b) => ctx.op.from(TABLAS.incidencias).select(COLUMNAS.map(col).join(','))
        .or(`creado_en.gte.${holgura},creado_en.is.null`).order('id').range(a, b).returns<FilaInc[]>(),
      'Leer INCIDENCIAS'
    ),
    leerTodo<{ id_incidencia: string; fecha_hora: string }>(
      (a, b) => ctx.op.from(TABLAS.seguimientos).select('id_incidencia,fecha_hora')
        .gte('fecha_hora', holgura).order('fecha_hora').range(a, b),
      'Leer SEGUIMIENTOS'
    ),
    seguro(leerTablaAnalisis('ESTADIAS')),
    seguro(leerTablaAnalisis('VELOCIDADES')),
    seguro(cargarIndiceFlota()),
    seguro(cargarIndiceOperadores())
  ]);

  const unidades = flota.ok ? flota.v.unidades : [];
  const unidadPorEco = flota.ok ? flota.v.unidadPorEco : new Map();
  const operadores = ops.ok ? ops.v.operadores : [];

  // ── Incidencias del período
  const periodo = filasInc
    .map((f) => ({ f, t: momentoIncidencia(f) }))
    .filter((x): x is { f: FilaInc; t: number } => enPeriodo(x.t));

  const primerSeg = new Map<string, number>();
  for (const s of filasSeg) {
    const t = Date.parse(s.fecha_hora);
    if (Number.isNaN(t)) continue;
    const k = String(s.id_incidencia);
    if (!primerSeg.has(k) || t < (primerSeg.get(k) as number)) primerSeg.set(k, t);
  }

  const porTipo = new Contador();
  const porUnidad = new Contador();
  const porOperador = new Contador();
  const porUbicacion = new Contador();
  const siniestrosUbic = new Contador();
  const franjas = new Contador();
  const horas = new Contador();
  const diasSem = new Contador();
  const areas = new Map<string, { incidencias: number; abiertas: number; vencidas: number; tiempos: number[]; sinSeguimiento: number }>();
  let abiertas = 0, criticas = 0, conSiniestro = 0, conCosto = 0;

  for (const { f, t } of periodo) {
    const cerrada = esCerrada(f.estatus);
    const cancelada = claveTexto(f.estatus).startsWith('CANCELAD');
    const abierta = !cerrada && !cancelada;
    const siniestro = siniestroValido(f['NO. DE SINIESTRO']);
    const costo = dictamenCosto(f['GENERO COSTO']) === 'Con costo';
    if (abierta) abiertas++;
    if (esCritica(f.prioridad)) criticas++;
    if (siniestro) conSiniestro++;
    if (costo) conCosto++;

    const tipo = f['INCIDENCIA'] ? legible(String(f['INCIDENCIA'])) : null;
    porTipo.sumar(tipo);
    const eco = textoCorto(f['UNIDAD'], 30);
    porUnidad.sumar(eco, { siniestros: siniestro ? 1 : 0, conCosto: costo ? 1 : 0, criticas: esCritica(f.prioridad) ? 1 : 0 });
    const nombreOp = textoCorto(formatearNombreOperador(f['OPERADOR'] == null ? null : String(f['OPERADOR'])), 60);
    const noEmp = f['NO. EMPLEADO'] != null ? String(f['NO. EMPLEADO']).trim() : '';
    porOperador.sumar(noEmp || nombreOp ? `${nombreOp ?? 'Operador'}${noEmp ? ` (${noEmp})` : ''}` : null, { siniestros: siniestro ? 1 : 0 });
    const ubic = textoCorto(f['UBICACION'], 70);
    porUbicacion.sumar(ubic, { siniestros: siniestro ? 1 : 0, conCosto: costo ? 1 : 0 });
    if (siniestro) siniestrosUbic.sumar(ubic ?? 'Sin ubicación', { conCosto: costo ? 1 : 0 });

    const h = horaLocal(f, t);
    franjas.sumar(FRANJAS[Math.min(3, Math.floor(h / 6))]);
    horas.sumar(`${String(h).padStart(2, '0')}:00 h`);
    diasSem.sumar(DIAS_SEMANA[new Date(t - 6 * 3_600_000).getUTCDay()]);

    const area = f.area_escalamiento?.trim() || 'Sin asignar';
    const a = areas.get(area) ?? { incidencias: 0, abiertas: 0, vencidas: 0, tiempos: [], sinSeguimiento: 0 };
    a.incidencias++;
    if (abierta) {
      a.abiertas++;
      const lim = f.proximo_seguimiento ? Date.parse(f.proximo_seguimiento) : NaN;
      if (!Number.isNaN(lim) && lim < ahora) a.vencidas++;
    }
    const p = primerSeg.get(String(f.id));
    if (p !== undefined && p >= t) a.tiempos.push((p - t) / 60_000);
    else if (p === undefined) a.sinSeguimiento++;
    areas.set(area, a);
  }

  // ── Velocidades
  let resVel: AgregadosPatrones['velocidades'] = null;
  if (velocidades.ok) {
    const porU = new Contador();
    const ubic = new Contador();
    let eventos = 0, excesos = 0;
    for (const f of velocidades.v as FilaAnalisis[]) {
      if (!enPeriodo(fechaFlexible(campo(f, 'Fecha', 'fecha', 'Fecha Inicio', 'fecha_hora')))) continue;
      eventos++;
      const v = numero(campo(f, 'Velocidad', 'velocidad_max', 'Velocidad maxima', 'Velocidad Máxima'));
      if (v === null || v <= UMBRAL_VELOCIDAD) continue;
      excesos++;
      porU.sumar(textoCorto(campo(f, 'Unidad', 'ECO', 'Economico', 'Vehiculo', 'Nombre', 'unidad_eco'), 30));
      ubic.sumar(textoCorto(campo(f, 'Ubicacion', 'Ubicación', 'Direccion', 'Geocerca', 'Lugar', 'Zona'), 70));
    }
    resVel = { eventos, excesos, umbralKmh: UMBRAL_VELOCIDAD, unidadesRepetitivas: porU.top(10, 2), ubicaciones: ubic.top(6, 2) };
  }

  // ── Estadías
  let resEst: AgregadosPatrones['estadias'] = null;
  if (estadias.ok) {
    const porU = new Contador();
    const ubic = new Contador();
    let eventos = 0, prolongadas = 0, noAut = 0;
    for (const f of estadias.v as FilaAnalisis[]) {
      if (!enPeriodo(fechaFlexible(campo(f, 'Fecha Inicio', 'fecha_inicio', 'Fecha', 'fecha')))) continue;
      eventos++;
      const noAutorizada = estadiaNoAutorizada(f);
      if (noAutorizada) noAut++;
      const min = numero(campo(f, 'Duracion (min)', 'duracion_min')) ?? minutosDuracion(campo(f, 'Duracion (h:mm)', 'Duracion'));
      if (min === null || min < UMBRAL_ESTADIA_MIN) continue;
      prolongadas++;
      porU.sumar(textoCorto(campo(f, 'Unidad', 'ECO', 'Economico', 'Vehiculo', 'Nombre', 'unidad_eco'), 30), { noAutorizadas: noAutorizada ? 1 : 0, horas: Math.round(min / 6) / 10 });
      ubic.sumar(textoCorto(campo(f, 'Ubicacion', 'Ubicación', 'Geocerca', 'Direccion', 'Lugar', 'Zona'), 70));
    }
    resEst = { eventos, prolongadas, noAutorizadas: noAut, umbralMin: UMBRAL_ESTADIA_MIN, unidadesRepetitivas: porU.top(10, 2), ubicaciones: ubic.top(6, 2) };
  }

  // ── Flota y operadores
  const incPorEco = new Map<string, number>();
  for (const { f } of periodo) {
    const k = claveEco(f['UNIDAD']);
    if (k) incPorEco.set(k, (incPorEco.get(k) ?? 0) + 1);
  }
  const enTaller = unidades.filter((u) => categoriaEstatus(u.estatus) === 'mantenimiento');
  const opsEstatus = new Contador();
  for (const o of operadores) opsEstatus.sumar(o.estatus || 'Sin estatus');

  const unidadesRec = porUnidad.top(12, 2).map((c) => {
    const u = unidadPorEco.get(claveEco(c.etiqueta));
    return { ...c, extra: { ...c.extra, estatusUnidad: u?.estatus ?? 'No encontrada en UNIDADES' } };
  });

  return {
    desde: new Date(desde).toISOString(),
    hasta: new Date(ahora).toISOString(),
    registros: {
      incidencias: periodo.length,
      seguimientos: filasSeg.filter((s) => enPeriodo(Date.parse(s.fecha_hora))).length,
      estadias: resEst?.eventos ?? 0,
      velocidades: resVel?.eventos ?? 0,
      unidades: unidades.length,
      operadores: operadores.length
    },
    incidencias: {
      total: periodo.length, abiertas, criticas, conSiniestro, conCosto,
      porTipo: porTipo.top(8),
      unidadesRecurrentes: unidadesRec,
      operadoresRecurrentes: porOperador.top(10, 2),
      ubicaciones: porUbicacion.top(10, 2),
      siniestrosPorUbicacion: siniestrosUbic.top(8),
      porFranjaHoraria: franjas.top(4),
      horasPico: horas.top(4),
      porDiaSemana: diasSem.top(7)
    },
    atencionPorArea: [...areas.entries()]
      .map(([area, a]) => ({
        area, incidencias: a.incidencias, abiertas: a.abiertas, vencidas: a.vencidas, sinSeguimiento: a.sinSeguimiento,
        medianaPrimeraAtencionMin: estadistica(a.tiempos).medianaMin === null ? null : Math.round(estadistica(a.tiempos).medianaMin as number)
      }))
      .sort((x, y) => y.incidencias - x.incidencias),
    velocidades: resVel,
    estadias: resEst,
    flota: {
      unidades: unidades.length,
      enMantenimiento: enTaller.length,
      fueraServicio: unidades.filter((u) => categoriaEstatus(u.estatus) === 'fuera').length,
      enTallerConIncidencias: enTaller
        .map((u) => ({ etiqueta: u.eco, total: incPorEco.get(u.clave) ?? 0, extra: { estatus: u.estatus ?? '' } }))
        .filter((c) => c.total > 0)
        .sort((a, b) => b.total - a.total)
        .slice(0, 10)
    },
    operadores: { total: operadores.length, porEstatus: opsEstatus.top(8) }
  };
}

/* ───────── Hallazgos estadísticos ───────── */

const lista = (c: Conteo[], n = 3) => c.slice(0, n).map((x) => `${x.etiqueta} (${x.total})`).join(', ');
const pct = (n: number) => `${new Intl.NumberFormat('es-MX', { maximumFractionDigits: 1 }).format(n)} %`;

/** Rankings de Flota del período (mismos cálculos que las pestañas de Análisis). */
export interface TelemetriaPatrones {
  velocidad: DatosVelocidad | null;
  estadias: DatosEstadias | null;
  camaras: DatosCamaras | null;
}

/** AAAA-MM-DD en hora de México. */
const diaMx = (t: number) => new Date(t).toLocaleDateString('en-CA', { timeZone: 'America/Mexico_City' });

export async function calcularTelemetriaPatrones(dias = DIAS_PATRONES): Promise<TelemetriaPatrones> {
  const ahora = Date.now();
  const f = normalizarFiltrosOperativos({ desde: diaMx(ahora - (dias - 1) * DIA), hasta: diaMx(ahora) });
  const seguro = <T,>(nombre: string, p: Promise<T>) => p.catch((e: unknown) => {
    console.error(`[patrones] ${nombre} no disponible:`, e instanceof Error ? e.message : e);
    return null;
  });
  const [velocidad, estadias, camaras] = await Promise.all([
    seguro('VELOCIDADES', analisisVelocidad(f)),
    seguro('ESTADIAS', analisisEstadias(f)),
    seguro('CAMARAS', analisisCamaras(f))
  ]);
  return {
    velocidad: velocidad?.disponible ? velocidad : null,
    estadias: estadias?.disponible ? estadias : null,
    camaras: camaras?.disponible ? camaras : null
  };
}

export function hallazgosEstadisticos(a: AgregadosPatrones, t: TelemetriaPatrones): Hallazgo[] {
  const h: Hallazgo[] = [];
  const inc = a.incidencias;

  // 1. Reincidencia de incidentes: operadores y unidades.
  const ops = inc.operadoresRecurrentes;
  if (ops.length) {
    h.push({
      titulo: 'Operadores con mayor reincidencia de incidentes', categoria: 'operadores',
      severidad: ops[0].total >= 4 ? 'alta' : ops[0].total >= 3 ? 'media' : 'baja',
      descripcion: `${ops.length} operadores aparecen en 2 o más incidencias en ${DIAS_PATRONES} días.`,
      evidencia: lista(ops, 5), recomendacion: 'Dar seguimiento individual (Ficha 360) y reforzar capacitación con los primeros del listado.'
    });
  }
  const u = inc.unidadesRecurrentes;
  if (u.length) {
    h.push({
      titulo: 'Unidades con mayor reincidencia de incidentes', categoria: 'unidades',
      severidad: u[0].total >= 4 ? 'alta' : 'media',
      descripcion: `${u.length} unidades registran 2 o más incidencias en ${DIAS_PATRONES} días.`,
      evidencia: u.slice(0, 5).map((x) => `${x.etiqueta} (${x.total}${x.extra?.estatusUnidad ? `, ${x.extra.estatusUnidad}` : ''})`).join(', '),
      recomendacion: 'Programar revisión mecánica y validar si la falla se repite con el mismo operador.'
    });
  }

  // 2. Excesos de velocidad críticos por tramo / sitio y por operador.
  const v = t.velocidad;
  if (v && v.criticos > 0) {
    const sitios = v.topSitios.filter((s) => s.criticos > 0).sort((x, y) => y.criticos - x.criticos).slice(0, 5);
    const operadores = v.topReincidencia.filter((r) => (r.extra ?? 0) > 0).sort((x, y) => (y.extra ?? 0) - (x.extra ?? 0)).slice(0, 5);
    h.push({
      titulo: `Tramos con más excesos críticos (> ${UMBRAL_CRITICO} km/h)`, categoria: 'velocidad',
      severidad: v.criticos >= 10 || (sitios[0]?.criticos ?? 0) >= 3 ? 'alta' : 'media',
      descripcion: `${v.criticos} excesos críticos de ${v.total} eventos de velocidad${v.maxima ? `; máxima ${Math.round(v.maxima.kmh)} km/h (${v.maxima.operador}, unidad ${v.maxima.unidad})` : ''}.`,
      evidencia: [
        sitios.length ? `Sitios: ${sitios.map((s) => `${s.etiqueta} (${s.criticos})`).join(', ')}` : 'Sin sitio capturado en los eventos.',
        operadores.length ? `Operadores: ${operadores.map((r) => `${r.operador} (${r.extra})`).join(', ')}` : ''
      ].filter(Boolean).join(' · '),
      recomendacion: 'Retroalimentar a los operadores reincidentes y revisar limitadores y geocercas de velocidad en esos tramos.'
    });
  }

  // 3. Estadías no autorizadas por estado y zonas de riesgo.
  const e = t.estadias;
  if (e && e.registradas > 0 && (e.noAutorizadas > 0 || e.riesgo.total > 0)) {
    const estados = e.porEstado.filter((x) => x.etiqueta !== 'Sin estado').slice(0, 5);
    h.push({
      titulo: 'Estados y zonas de riesgo con más estadías no autorizadas', categoria: 'estadias',
      severidad: e.riesgo.total >= 5 || e.noAutorizadas >= 20 ? 'alta' : 'media',
      descripcion: `${e.todas ? e.registradas : e.noAutorizadas} estadías ${e.todas ? 'registradas' : 'no autorizadas'} y ${e.riesgo.total} en zonas de riesgo en ${DIAS_PATRONES} días.`,
      evidencia: [
        estados.length ? `Estados: ${estados.map((x) => `${x.etiqueta} (${x.valor})`).join(', ')}` : 'Sin estado identificado.',
        e.topReincidencia.length ? `Operadores: ${e.topReincidencia.slice(0, 3).map((r) => `${r.operador} (${r.valor})`).join(', ')}` : ''
      ].filter(Boolean).join(' · '),
      recomendacion: 'Validar con monitoreo y clientes los motivos de detención y evitar paradas en zonas de riesgo.'
    });
  }

  // 4. Visibilidad de cámaras por debajo de la meta.
  const c = t.camaras;
  if (c && c.evaluaciones > 0) {
    const bajo = c.evaluaciones - c.cumplenMeta;
    const peores = c.top.filter((r) => r.valor < META_VISIBILIDAD).slice(0, 5);
    if (bajo > 0) {
      h.push({
        titulo: `Visibilidad de cámaras por debajo de la meta (${META_VISIBILIDAD} %)`, categoria: 'camaras',
        severidad: bajo / c.evaluaciones >= 0.2 ? 'alta' : 'media',
        descripcion: `${bajo} de ${c.evaluaciones} operadores/unidades evaluados están por debajo de la meta; promedio general ${c.general === null ? '—' : pct(c.general)}.`,
        evidencia: peores.length ? peores.map((r) => `${r.operador} (${pct(r.valor)})`).join(', ') : 'Sin detalle por operador.',
        recomendacion: 'Revisar y limpiar las cámaras obstruidas y confirmar el compromiso con los operadores listados.'
      });
    }
  }

  // 5. Siniestros con costo.
  if (inc.conSiniestro) {
    h.push({
      titulo: 'Siniestros en el período', categoria: 'siniestros',
      severidad: inc.conCosto >= 3 ? 'alta' : inc.conCosto > 0 ? 'media' : 'baja',
      descripcion: `${inc.conSiniestro} incidencias con número de siniestro y ${inc.conCosto} con costo generado.`,
      evidencia: inc.siniestrosPorUbicacion.length ? `Ubicaciones: ${lista(inc.siniestrosPorUbicacion)}` : 'Sin ubicación capturada.',
      recomendacion: 'Revisar dictámenes de responsabilidad y medidas preventivas en las ubicaciones repetidas.'
    });
  }

  // 6. Ubicaciones con concentración de incidentes.
  if (inc.ubicaciones.length) {
    h.push({
      titulo: 'Ubicaciones con concentración de incidentes', categoria: 'ubicaciones',
      severidad: inc.ubicaciones[0].total >= 4 ? 'alta' : 'media',
      descripcion: 'Puntos donde se repiten los reportes en el período.',
      evidencia: lista(inc.ubicaciones), recomendacion: 'Evaluar la ruta y reforzar monitoreo en esos tramos.'
    });
  }

  // 7. Cuellos de botella en atención.
  const lentas = a.atencionPorArea.filter((x) => x.vencidas > 0 || (x.medianaPrimeraAtencionMin ?? 0) > 120);
  if (lentas.length) {
    h.push({
      titulo: 'Cuellos de botella en atención', categoria: 'atencion', severidad: lentas.some((x) => x.vencidas >= 3) ? 'alta' : 'media',
      descripcion: 'Áreas con seguimientos vencidos o primera atención lenta.',
      evidencia: lentas.slice(0, 3).map((x) => `${x.area}: ${x.vencidas} vencidas, mediana ${x.medianaPrimeraAtencionMin ?? '—'} min`).join(' · '),
      recomendacion: 'Revisar la carga de trabajo y los tiempos de escalamiento de esas áreas.'
    });
  }

  // 8. Horario crítico.
  if (inc.total >= 5 && inc.porFranjaHoraria.length) {
    const f = inc.porFranjaHoraria[0];
    h.push({
      titulo: 'Horario crítico', categoria: 'horarios', severidad: f.total / inc.total >= 0.45 ? 'media' : 'baja',
      descripcion: `${Math.round((f.total / inc.total) * 100)}% de las incidencias ocurren en ${f.etiqueta}.`,
      evidencia: `Horas pico: ${lista(inc.horasPico)} · Días: ${lista(inc.porDiaSemana, 2)}`,
      recomendacion: 'Reforzar el personal de monitoreo en esa franja.'
    });
  }
  return h;
}

const PESO: Record<Severidad, number> = { alta: 0, media: 1, baja: 2 };

function resumenEstadistico(a: AgregadosPatrones, t: TelemetriaPatrones, hallazgos: Hallazgo[]): string {
  const i = a.incidencias;
  const partes = [`${i.total} incidencias en ${DIAS_PATRONES} días (${i.abiertas} abiertas, ${i.criticas} críticas, ${i.conSiniestro} con siniestro)`];
  if (t.velocidad) partes.push(`${t.velocidad.criticos} excesos > ${UMBRAL_CRITICO} km/h`);
  if (t.estadias) partes.push(`${t.estadias.noAutorizadas} estadías no autorizadas`);
  if (t.camaras?.general != null) partes.push(`visibilidad de cámaras ${pct(t.camaras.general)}`);
  const rojos = hallazgos.filter((h) => h.severidad === 'alta').length;
  return `${partes.join(', ')}. ${rojos ? `${rojos} foco${rojos === 1 ? '' : 's'} rojo${rojos === 1 ? '' : 's'} detectado${rojos === 1 ? '' : 's'}.` : 'Sin focos rojos.'}`;
}

/* ───────── Redacción con el modelo de lenguaje (opcional) ───────── */

const conteos = (xs: Conteo[] | undefined, n = 5) => (xs ?? []).slice(0, n).map((c) => `${c.etiqueta} (${c.total})`).join(', ') || '—';

/** Contexto compacto y limpio (sin filas crudas) para el modelo. */
function contextoModelo(a: AgregadosPatrones, t: TelemetriaPatrones, resumen: string, hallazgos: Hallazgo[]): string {
  const i = a.incidencias;
  const l: string[] = [
    `Periodo: ${a.desde.slice(0, 10)} a ${a.hasta.slice(0, 10)} (${DIAS_PATRONES} días).`,
    `Resumen del motor interno: ${resumen}`,
    `Incidencias: ${i.total} (abiertas ${i.abiertas}, críticas ${i.criticas}, con siniestro ${i.conSiniestro}, con costo ${i.conCosto}).`,
    `Tipos más frecuentes: ${conteos(i.porTipo)}.`,
    `Unidades reincidentes: ${conteos(i.unidadesRecurrentes)}.`,
    `Ubicaciones con más reportes: ${conteos(i.ubicaciones)}.`,
    `Franjas horarias: ${conteos(i.porFranjaHoraria, 4)}.`,
    `Atención por área: ${a.atencionPorArea.slice(0, 6).map((x) => `${x.area}: ${x.incidencias} incidencias, ${x.abiertas} abiertas, ${x.vencidas} vencidas, mediana 1a atención ${x.medianaPrimeraAtencionMin ?? '—'} min`).join(' · ') || '—'}.`,
    `Flota: ${a.flota.unidades} tractos, ${a.flota.enMantenimiento} en taller, ${a.flota.fueraServicio} fuera de servicio.`
  ];
  if (t.velocidad) l.push(`Excesos de velocidad > ${UMBRAL_CRITICO} km/h: ${t.velocidad.criticos}.`);
  if (t.estadias) l.push(`Estadías no autorizadas: ${t.estadias.noAutorizadas}.`);
  if (t.camaras?.general != null) l.push(`Visibilidad de cámaras: ${pct(t.camaras.general)} (meta ${pct(META_VISIBILIDAD)}).`);
  l.push('', 'Hallazgos (en orden):');
  hallazgos.forEach((h, n) => l.push(`${n + 1}. [${h.severidad}] ${h.titulo}: ${h.descripcion} Evidencia: ${h.evidencia}. Recomendación actual: ${h.recomendacion}`));
  return recortar(l.join('\n'), 9_000);
}

/** Pide al modelo un resumen ejecutivo y recomendaciones; null si no hay modelo o la salida no es válida. */
export async function redactarConModelo(a: AgregadosPatrones, t: TelemetriaPatrones, resumen: string, hallazgos: Hallazgo[]) {
  if (!modeloConfigurado()) return null;
  const r = await consultarModelo([
    { role: 'system', content: PROMPT_SISTEMA_OPERACION },
    {
      role: 'user',
      content: [
        'Analiza los patrones operativos de los últimos 30 días a partir de estos DATOS REALES calculados por el motor interno:',
        '<<<DATOS', contextoModelo(a, t, resumen, hallazgos), 'DATOS>>>',
        '',
        `Devuelve SOLO un objeto JSON válido, sin texto adicional ni bloques de código, con esta forma:`,
        `{"resumen": "3 a 4 frases ejecutivas en español con las cifras clave y la prioridad principal", "recomendaciones": [${hallazgos.length} cadenas, una por hallazgo y en el mismo orden, cada una con una acción operativa concreta de máximo 2 frases]}`,
        'No cambies ninguna cifra, nombre, ECO ni ubicación.'
      ].join('\n')
    }
  ], { maxTokens: 1_100, temperatura: 0.2 });
  if (!r) return null;
  try {
    const json = JSON.parse(r.texto.slice(r.texto.indexOf('{'), r.texto.lastIndexOf('}') + 1)) as { resumen?: unknown; recomendaciones?: unknown };
    const nuevoResumen = typeof json.resumen === 'string' && json.resumen.trim() ? json.resumen.trim().slice(0, 1_200) : null;
    const recs = Array.isArray(json.recomendaciones) && json.recomendaciones.length === hallazgos.length &&
      json.recomendaciones.every((x) => typeof x === 'string' && x.trim())
      ? (json.recomendaciones as string[]).map((x) => x.trim().slice(0, 400))
      : null;
    if (!nuevoResumen && !recs) return null;
    return { resumen: nuevoResumen ?? resumen, recomendaciones: recs, modelo: r.modelo };
  } catch {
    console.warn('[patrones] La respuesta del modelo no es JSON válido; se usa el texto del motor interno.');
    return null;
  }
}

/* ───────── Análisis diario (tabla de un solo registro) ───────── */

/**
 * El análisis (y la llamada al modelo de IA) se genera automáticamente todos
 * los días a las 8:00 a.m. (hora de México) con Vercel Cron
 * (app/api/cron/patrones) y se guarda en la tabla ia_analisis_diario
 * (supabase/ia_analisis_diario.sql) como UN SOLO registro que se sobrescribe:
 * no se acumula historial. Todos los usuarios leen ese registro.
 * Respaldo: si el registro no existe o tiene más de 26 h (la tarea no corrió),
 * se genera una vez en el momento y se guarda.
 */
const TABLA_IA = 'ia_analisis_diario';
const CLAVE_PATRONES = 'patrones';
const VIGENCIA_MS = 26 * 3_600_000;
/** Copia en memoria por instancia (evita leer la tabla en cada petición y sirve si la tabla aún no existe). */
let memoria: ResultadoPatrones | null = null;
let enCurso: Promise<ResultadoPatrones> | null = null;

const vigente = (r: ResultadoPatrones | null): r is ResultadoPatrones =>
  !!r && Date.now() - Date.parse(r.generadoEn) < VIGENCIA_MS;

async function leerGuardado(): Promise<ResultadoPatrones | null> {
  try {
    const op = await crearClienteOperacion();
    const { data, error } = await op.from(TABLA_IA).select('resultado').eq('clave', CLAVE_PATRONES).maybeSingle();
    if (error) {
      console.warn(`[patrones] No se pudo leer ${TABLA_IA} (¿ya se ejecutó supabase/ia_analisis_diario.sql?):`, error.message);
      return null;
    }
    return (data?.resultado as ResultadoPatrones | undefined) ?? null;
  } catch (e) {
    console.warn(`[patrones] No se pudo leer ${TABLA_IA}:`, e instanceof Error ? e.message : e);
    return null;
  }
}

/** Sobrescribe el único registro del análisis (requiere SUPABASE_SERVICE_ROLE_KEY). */
async function guardar(r: ResultadoPatrones): Promise<void> {
  memoria = r;
  try {
    const { error } = await crearAdminOperacion()
      .from(TABLA_IA)
      .upsert({ clave: CLAVE_PATRONES, resultado: r, generado_en: r.generadoEn }, { onConflict: 'clave' });
    if (error) console.warn(`[patrones] No se pudo guardar en ${TABLA_IA}:`, error.message);
  } catch (e) {
    console.warn(`[patrones] No se pudo guardar en ${TABLA_IA}:`, e instanceof Error ? e.message : e);
  }
}

/** Próximo análisis automático: 8:00 a.m. de México (14:00 UTC; UTC-6 todo el año desde 2022). */
function proximaActualizacion(ahora = Date.now()): string {
  const hoy = new Date(ahora);
  const ocho = Date.UTC(hoy.getUTCFullYear(), hoy.getUTCMonth(), hoy.getUTCDate(), 14);
  return new Date(ahora < ocho ? ocho : ocho + DIA).toISOString();
}

function generarUnaVez(): Promise<ResultadoPatrones> {
  if (!enCurso) {
    enCurso = calcularPatronesDelDia(diaMx(Date.now()))
      .then(async (r) => { await guardar(r); return r; })
      .finally(() => { enCurso = null; });
  }
  return enCurso;
}

/** Hallazgos para mostrar: el registro guardado del día (o se genera una vez si falta o está vencido). */
export async function detectarPatrones(): Promise<ResultadoPatrones> {
  await requerirContexto();
  if (vigente(memoria)) {
    // Si la tarea de las 8:00 ya generó uno más nuevo en otra instancia, se toma ese.
    if (Date.now() < Date.parse(memoria.proximaActualizacion ?? '') ) return memoria;
  }
  const guardado = await leerGuardado();
  if (vigente(guardado)) {
    memoria = guardado;
    return guardado;
  }
  return generarUnaVez();
}

/** Tarea automática de las 8:00 a.m. (Vercel Cron): genera el análisis y sobrescribe el registro. */
export async function generarPatronesProgramado(): Promise<ResultadoPatrones> {
  return generarUnaVez();
}

async function calcularPatronesDelDia(dia: string): Promise<ResultadoPatrones> {
  const [a, t] = await Promise.all([calcularAgregadosPatrones(), calcularTelemetriaPatrones()]);
  const base = {
    generadoEn: new Date().toISOString(), proximaActualizacion: proximaActualizacion(), desde: a.desde, hasta: a.hasta,
    registros: a.registros, fuente: 'estadistico' as ResultadoPatrones['fuente']
  };
  const faltan = [!t.velocidad && 'VELOCIDADES', !t.estadias && 'ESTADIAS', !t.camaras && 'CAMARAS'].filter(Boolean);
  const aviso = faltan.length ? `No se pudo leer: ${faltan.join(', ')}. Los hallazgos de esas fuentes se omiten.` : null;

  let resultado: ResultadoPatrones;
  if (a.registros.incidencias + a.registros.estadias + a.registros.velocidades === 0 && !t.camaras?.evaluaciones) {
    resultado = { ...base, resumen: 'No hay registros operativos en los últimos 30 días para analizar.', hallazgos: [], aviso };
  } else {
    const hallazgos = hallazgosEstadisticos(a, t).sort((x, y) => PESO[x.severidad] - PESO[y.severidad]);
    const resumen = resumenEstadistico(a, t, hallazgos);
    const ia = await redactarConModelo(a, t, resumen, hallazgos);
    resultado = ia
      ? {
          ...base, fuente: 'ia', modelo: ia.modelo, resumen: ia.resumen, aviso,
          hallazgos: ia.recomendaciones ? hallazgos.map((h, n) => ({ ...h, recomendacion: ia.recomendaciones![n] })) : hallazgos
        }
      : { ...base, resumen, hallazgos, aviso };
  }

  return resultado;
}
