import 'server-only';

import type { FilaIncidencia } from '@/lib/types/operacion';
import type { FilaAnalisis } from '@/lib/types/flota';
import { claveEco } from '@/lib/utils/claves';
import { ErrorServicio, TABLAS, col, leerTodo } from '../base';
import { requerirContexto, type Sesion } from '../contexto';
import { cargarIndiceFlota, leerTablaAnalisis } from '../flota.service';
import { cargarIndiceOperadores } from '../operadores.service';
import { categoriaEstatus } from '../unidades.service';
import {
  VACIOS, campo, claveTexto, dictamenCosto, esCerrada, esCritica, estadiaNoAutorizada, estadistica,
  fechaFlexible, legible, minutosDuracion, momentoIncidencia, numero, siniestroValido
} from '../analisis.service';
import { generarConGemini, geminiConfigurado, parsearJson } from './gemini';
import { formatearNombreOperador } from '@/lib/utils/nombres';

/**
 * Detector de patrones repetitivos (últimos 30 días, ambos proyectos):
 *   1. Se calculan agregados deterministas con los registros reales.
 *   2. Gemini los interpreta y redacta los hallazgos / focos rojos.
 *   3. Si la IA no está disponible, se generan hallazgos por reglas.
 */

export const DIAS_PATRONES = 30;
const DIA = 86_400_000;
/** Umbrales operativos. */
const UMBRAL_VELOCIDAD = 120;
const UMBRAL_ESTADIA_MIN = 180;
const TTL_MS = 15 * 60_000;

export type CategoriaHallazgo =
  | 'unidades' | 'ubicaciones' | 'siniestros' | 'velocidad' | 'estadias' | 'horarios' | 'atencion' | 'operadores';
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
  /** 'ia' = redactado por Gemini; 'reglas' = respaldo determinista. */
  fuente: 'ia' | 'reglas';
  aviso: string | null;
  registros: { incidencias: number; seguimientos: number; estadias: number; velocidades: number; unidades: number; operadores: number };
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
      if (v === null || v < UMBRAL_VELOCIDAD) continue;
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

/* ───────── Hallazgos por reglas (respaldo sin IA) ───────── */

const lista = (c: Conteo[], n = 3) => c.slice(0, n).map((x) => `${x.etiqueta} (${x.total})`).join(', ');

export function hallazgosPorReglas(a: AgregadosPatrones): Hallazgo[] {
  const h: Hallazgo[] = [];
  const inc = a.incidencias;
  const u = inc.unidadesRecurrentes;
  if (u.length) {
    h.push({
      titulo: 'Unidades con incidencias recurrentes', categoria: 'unidades',
      severidad: u[0].total >= 4 ? 'alta' : 'media',
      descripcion: `${u.length} unidades registran 2 o más incidencias en ${DIAS_PATRONES} días.`,
      evidencia: lista(u), recomendacion: 'Programar revisión mecánica y entrevistar a los operadores asignados.'
    });
  }
  if (inc.ubicaciones.length) {
    h.push({
      titulo: 'Ubicaciones con concentración de incidentes', categoria: 'ubicaciones',
      severidad: inc.ubicaciones[0].total >= 4 ? 'alta' : 'media',
      descripcion: 'Puntos donde se repiten los reportes en el período.',
      evidencia: lista(inc.ubicaciones), recomendacion: 'Evaluar la ruta y reforzar monitoreo en esos tramos.'
    });
  }
  if (inc.conSiniestro) {
    h.push({
      titulo: 'Siniestros en el período', categoria: 'siniestros',
      severidad: inc.conCosto >= 3 ? 'alta' : 'media',
      descripcion: `${inc.conSiniestro} incidencias con número de siniestro y ${inc.conCosto} con costo generado.`,
      evidencia: inc.siniestrosPorUbicacion.length ? `Ubicaciones: ${lista(inc.siniestrosPorUbicacion)}` : 'Sin ubicación capturada.',
      recomendacion: 'Revisar dictámenes de responsabilidad y medidas preventivas en las ubicaciones repetidas.'
    });
  }
  if (a.velocidades?.unidadesRepetitivas.length) {
    h.push({
      titulo: `Excesos de velocidad repetitivos (≥ ${a.velocidades.umbralKmh} km/h)`, categoria: 'velocidad', severidad: 'alta',
      descripcion: `${a.velocidades.excesos} eventos de exceso; ${a.velocidades.unidadesRepetitivas.length} unidades reinciden.`,
      evidencia: lista(a.velocidades.unidadesRepetitivas), recomendacion: 'Retroalimentar a los operadores y revisar limitadores de velocidad.'
    });
  }
  if (a.estadias?.unidadesRepetitivas.length) {
    h.push({
      titulo: 'Estadías prolongadas repetitivas', categoria: 'estadias', severidad: a.estadias.noAutorizadas > 0 ? 'alta' : 'media',
      descripcion: `${a.estadias.prolongadas} estadías de más de ${a.estadias.umbralMin / 60} h; ${a.estadias.noAutorizadas} no autorizadas.`,
      evidencia: lista(a.estadias.unidadesRepetitivas), recomendacion: 'Validar los motivos de detención con monitoreo y clientes.'
    });
  }
  if (inc.total >= 5 && inc.porFranjaHoraria.length) {
    const f = inc.porFranjaHoraria[0];
    h.push({
      titulo: 'Horario crítico', categoria: 'horarios', severidad: f.total / inc.total >= 0.45 ? 'media' : 'baja',
      descripcion: `${Math.round((f.total / inc.total) * 100)}% de las incidencias ocurren en ${f.etiqueta}.`,
      evidencia: `Horas pico: ${lista(inc.horasPico)} · Días: ${lista(inc.porDiaSemana, 2)}`,
      recomendacion: 'Reforzar el personal de monitoreo en esa franja.'
    });
  }
  const lentas = a.atencionPorArea.filter((x) => x.vencidas > 0 || (x.medianaPrimeraAtencionMin ?? 0) > 120);
  if (lentas.length) {
    h.push({
      titulo: 'Cuellos de botella en atención', categoria: 'atencion', severidad: lentas.some((x) => x.vencidas >= 3) ? 'alta' : 'media',
      descripcion: 'Áreas con seguimientos vencidos o primera atención lenta.',
      evidencia: lentas.slice(0, 3).map((x) => `${x.area}: ${x.vencidas} vencidas, mediana ${x.medianaPrimeraAtencionMin ?? '—'} min`).join(' · '),
      recomendacion: 'Revisar la carga de trabajo y los tiempos de escalamiento de esas áreas.'
    });
  }
  if (inc.operadoresRecurrentes.length) {
    h.push({
      titulo: 'Operadores con incidencias repetidas', categoria: 'operadores', severidad: inc.operadoresRecurrentes[0].total >= 4 ? 'alta' : 'baja',
      descripcion: `${inc.operadoresRecurrentes.length} operadores aparecen en 2 o más incidencias.`,
      evidencia: lista(inc.operadoresRecurrentes), recomendacion: 'Dar seguimiento individual y reforzar capacitación.'
    });
  }
  return h;
}

/* ───────── Interpretación con Gemini ───────── */

const ESQUEMA = {
  type: 'OBJECT',
  properties: {
    resumen: { type: 'STRING' },
    hallazgos: {
      type: 'ARRAY',
      items: {
        type: 'OBJECT',
        properties: {
          titulo: { type: 'STRING' },
          descripcion: { type: 'STRING' },
          categoria: { type: 'STRING', enum: ['unidades', 'ubicaciones', 'siniestros', 'velocidad', 'estadias', 'horarios', 'atencion', 'operadores'] },
          severidad: { type: 'STRING', enum: ['alta', 'media', 'baja'] },
          evidencia: { type: 'STRING' },
          recomendacion: { type: 'STRING' }
        },
        required: ['titulo', 'descripcion', 'categoria', 'severidad', 'evidencia', 'recomendacion']
      }
    }
  },
  required: ['resumen', 'hallazgos']
};

const SISTEMA_PATRONES = `Eres analista de Seguridad Patrimonial de una empresa de autotransporte de carga en México.
Recibes agregados REALES de los últimos ${DIAS_PATRONES} días (incidencias, seguimientos, estadías, velocidades, unidades y operadores).
Detecta patrones repetitivos y focos rojos: unidades con fallas recurrentes, ubicaciones/rutas con más incidentes o siniestros (número de siniestro, si generó costo), excesos de velocidad o estadías prolongadas repetitivas, horarios críticos y áreas con cuellos de botella en tiempos de atención.
Reglas:
- Usa SOLO los datos proporcionados; cita cifras, ECOs, ubicaciones y áreas exactas en "evidencia".
- No inventes datos. Si una fuente no tiene datos, no generes hallazgos sobre ella.
- Entre 3 y 8 hallazgos, ordenados de mayor a menor severidad. Español de México, tono ejecutivo y breve.
- "recomendacion": una acción concreta y accionable.
- "resumen": 1 o 2 frases con el panorama general.
- Redacta en lenguaje de negocio: nunca menciones nombres técnicos de tablas ni columnas de la base de datos.`;

interface RespuestaIA { resumen?: string; hallazgos?: Partial<Hallazgo>[] }

const CATEGORIAS = new Set<CategoriaHallazgo>(['unidades', 'ubicaciones', 'siniestros', 'velocidad', 'estadias', 'horarios', 'atencion', 'operadores']);
const PESO: Record<Severidad, number> = { alta: 0, media: 1, baja: 2 };

function sanear(h: Partial<Hallazgo>): Hallazgo | null {
  const t = (v: unknown, max: number) => String(v ?? '').trim().slice(0, max);
  const titulo = t(h.titulo, 120);
  if (!titulo) return null;
  return {
    titulo,
    descripcion: t(h.descripcion, 500),
    categoria: CATEGORIAS.has(h.categoria as CategoriaHallazgo) ? (h.categoria as CategoriaHallazgo) : 'unidades',
    severidad: h.severidad === 'alta' || h.severidad === 'media' || h.severidad === 'baja' ? h.severidad : 'media',
    evidencia: t(h.evidencia, 500),
    recomendacion: t(h.recomendacion, 300)
  };
}

function resumenReglas(a: AgregadosPatrones): string {
  const i = a.incidencias;
  return `${i.total} incidencias en ${DIAS_PATRONES} días (${i.abiertas} abiertas, ${i.criticas} críticas, ${i.conSiniestro} con siniestro).`;
}

const cache = new Map<string, { en: number; r: ResultadoPatrones }>();

function claveCache(s: Sesion) {
  return s.usuarioId;
}

/** Último resultado en caché (sin recalcular), si existe y sigue vigente. */
export function patronesEnCache(s: Sesion): ResultadoPatrones | null {
  const c = cache.get(claveCache(s));
  return c && Date.now() - c.en < TTL_MS ? c.r : null;
}

/**
 * Detecta patrones de los últimos 30 días. Se memoriza 15 min por usuario;
 * forzar=true recalcula (botón "Actualizar análisis").
 */
export async function detectarPatrones(opciones: { forzar?: boolean; agregados?: AgregadosPatrones } = {}): Promise<ResultadoPatrones> {
  const ctx = await requerirContexto();
  if (!opciones.forzar) {
    const c = patronesEnCache(ctx.sesion);
    if (c) return c;
  }

  const a = opciones.agregados ?? (await calcularAgregadosPatrones());
  const base = { generadoEn: new Date().toISOString(), desde: a.desde, hasta: a.hasta, registros: a.registros };

  let resultado: ResultadoPatrones;
  if (a.registros.incidencias + a.registros.estadias + a.registros.velocidades === 0) {
    resultado = { ...base, resumen: 'No hay registros operativos en los últimos 30 días para analizar.', hallazgos: [], fuente: 'reglas', aviso: null };
  } else {
    try {
      if (!geminiConfigurado()) throw new ErrorServicio('DATOS_INVALIDOS', 'El asistente de IA no está configurado (falta GEMINI_API_KEY en el servidor).');
      const texto = await generarConGemini({
        sistema: SISTEMA_PATRONES,
        mensajes: [{ rol: 'user', texto: `Agregados (JSON):\n${JSON.stringify(a)}` }],
        temperatura: 0.2,
        maxTokens: 4096,
        esquemaJson: ESQUEMA
      });
      const r = parsearJson<RespuestaIA>(texto);
      const hallazgos = (r?.hallazgos ?? []).map(sanear).filter((x): x is Hallazgo => x !== null)
        .sort((x, y) => PESO[x.severidad] - PESO[y.severidad]).slice(0, 10);
      if (!r || !hallazgos.length) throw new Error('Respuesta de IA sin hallazgos válidos');
      resultado = { ...base, resumen: String(r.resumen ?? '').slice(0, 600) || resumenReglas(a), hallazgos, fuente: 'ia', aviso: null };
    } catch (e) {
      console.error('[patrones] IA no disponible, se usan reglas:', e instanceof Error ? e.message : e);
      resultado = {
        ...base,
        resumen: resumenReglas(a),
        hallazgos: hallazgosPorReglas(a).sort((x, y) => PESO[x.severidad] - PESO[y.severidad]),
        fuente: 'reglas',
        aviso: `${e instanceof ErrorServicio ? e.message : 'La IA no respondió.'} Se muestran hallazgos calculados por reglas.`
      };
    }
  }

  cache.set(claveCache(ctx.sesion), { en: Date.now(), r: resultado });
  if (cache.size > 200) cache.delete(cache.keys().next().value as string);
  return resultado;
}

