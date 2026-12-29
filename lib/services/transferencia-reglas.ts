/**
 * Reglas puras de transferencia al área (se pueden usar en el cliente).
 *
 * INCIDENCIAS.transferida_en (asignación) inicia los dos tiempos del área:
 * respuesta (hasta atendida_area_en, En proceso) y resolución (hasta resuelta_area_en).
 * Todo se calcula con las fechas guardadas, 24/7.
 */
import type { EstadoVisualIncidencia, EstatusIncidencia } from '@/lib/types/dominio';

/** Áreas sugeridas además de las configuradas en cat_opciones (areas_escalamiento). */
export const AREAS_TRANSFERENCIA_BASE = ['SIS', 'SODISA', 'Tráfico', 'Mantenimiento', 'Operaciones', 'Aseguradora'] as const;

const clave = (v: string) => v.normalize('NFD').replace(/[̀-ͯ]/g, '').trim().toLowerCase();

/** Une listas de áreas sin duplicados (sin importar acentos ni mayúsculas); conserva el primer nombre visto. */
export function unirAreas(...listas: (readonly (string | null | undefined)[])[]): string[] {
  const vistas = new Map<string, string>();
  for (const lista of listas) {
    for (const a of lista) {
      const t = a?.trim();
      if (t && !vistas.has(clave(t))) vistas.set(clave(t), t);
    }
  }
  return [...vistas.values()];
}

export function mismaArea(a: string | null | undefined, b: string | null | undefined): boolean {
  return !!a && !!b && clave(a) === clave(b);
}

/** 42 -> "42 min" · 135 -> "2 h 15 min" · 1500 -> "1 d 1 h". */
export function textoDuracion(minutos: number): string {
  const m = Math.max(0, Math.floor(minutos));
  if (m < 60) return `${m} min`;
  if (m < 1440) {
    const h = Math.floor(m / 60);
    const r = m % 60;
    return r ? `${h} h ${r} min` : `${h} h`;
  }
  const d = Math.floor(m / 1440);
  const h = Math.floor((m % 1440) / 60);
  return h ? `${d} d ${h} h` : `${d} d`;
}

/** 78 -> "01 h 18 min" · 1590 -> "1 d 02 h 30 min". */
export function textoReloj(minutos: number): string {
  const m = Math.max(0, Math.floor(minutos));
  const dos = (n: number) => String(n).padStart(2, '0');
  const d = Math.floor(m / 1440);
  return `${d ? `${d} d ` : ''}${dos(Math.floor((m % 1440) / 60))} h ${dos(m % 60)} min`;
}

/* ───────── Avance del área ───────── */

/** Cambios de estado posibles; `valida` = solo usuarios autorizados (lib/auth/areas.ts puedeValidarCierre). */
const TRANSICIONES: { desde: EstadoVisualIncidencia; hacia: EstadoVisualIncidencia; valida: boolean }[] = [
  { desde: 'Por atender', hacia: 'En proceso', valida: false },
  { desde: 'En proceso', hacia: 'Resuelta', valida: false },
  { desde: 'Resuelta', hacia: 'Cerrada', valida: true },
  { desde: 'Resuelta', hacia: 'En proceso', valida: true }
];

export function accionesArea(estado: EstadoVisualIncidencia, puedeAvanzar: boolean, puedeValidar: boolean): EstadoVisualIncidencia[] {
  return TRANSICIONES.filter((t) => t.desde === estado && (t.valida ? puedeValidar : puedeAvanzar)).map((t) => t.hacia);
}

/* ───────── Tiempos y metas ───────── */

export interface DatosTransferencia {
  areaEscalamiento: string | null;
  estatus: EstatusIncidencia;
  transferidaEn?: string | null;
  atendidaAreaEn?: string | null;
  resueltaAreaEn?: string | null;
  /** Metas vigentes al asignarla (null = sin meta). */
  metaRespuestaAreaMin?: number | null;
  metaResolucionAreaMin?: number | null;
}

export type NivelMeta = 'dentro' | 'por_vencer' | 'excedida' | 'sin_meta';
/** Parte de la meta consumida a partir de la cual se avisa. */
const UMBRAL_AVISO = 0.8;

export interface TiempoMeta {
  minutos: number;
  meta: number | null;
  /** false = sigue corriendo. */
  terminado: boolean;
  nivel: NivelMeta;
}

export interface TiemposArea {
  area: string;
  /** null = no hay medición (p. ej. se cerró o canceló sin registrar esa fecha). */
  respuesta: TiempoMeta | null;
  resolucion: TiempoMeta | null;
}

/** Tiempos de respuesta y resolución desde la asignación; null si no está asignada a un área. */
export function tiemposArea(i: DatosTransferencia, ahora: Date = new Date()): TiemposArea | null {
  const area = i.areaEscalamiento?.trim();
  const inicio = i.transferidaEn ? Date.parse(i.transferidaEn) : NaN;
  if (!area || Number.isNaN(inicio)) return null;
  const medir = (hasta: string | null | undefined, valor: number | null | undefined): TiempoMeta | null => {
    const fin = hasta ? Date.parse(hasta) : NaN;
    const terminado = !Number.isNaN(fin);
    if (!terminado && i.estatus !== 'abierta') return null;
    const minutos = Math.max(0, ((terminado ? fin : ahora.getTime()) - inicio) / 60_000);
    const meta = valor && valor > 0 ? valor : null;
    const nivel: NivelMeta = meta === null ? 'sin_meta'
      : minutos > meta ? 'excedida'
      : !terminado && minutos >= meta * UMBRAL_AVISO ? 'por_vencer' : 'dentro';
    return { minutos, meta, terminado, nivel };
  };
  return { area, respuesta: medir(i.atendidaAreaEn, i.metaRespuestaAreaMin), resolucion: medir(i.resueltaAreaEn, i.metaResolucionAreaMin) };
}

/** "Fuera de meta por 2 min" · "Dentro de meta" · "Sin meta definida". */
export function textoMeta(t: TiempoMeta): string {
  if (t.meta === null) return 'Sin meta definida';
  // Minutos completos, igual que textoReloj, para que las cifras cuadren.
  const enteros = Math.floor(t.minutos);
  if (t.nivel === 'excedida') return `Fuera de meta por ${enteros > t.meta ? textoDuracion(enteros - t.meta) : 'menos de 1 min'}`;
  return t.terminado ? 'Dentro de meta' : `Quedan ${textoDuracion(t.meta - enteros)}`;
}

/* ───────── Indicadores por área ───────── */

export type Cumplimiento = 'dentro' | 'excedida' | 'sin_meta';

/** Resultado conjunto: excedida si falló cualquiera de las dos metas. */
export function cumplimientoArea(t: TiemposArea): Cumplimiento {
  const niveles = [t.respuesta, t.resolucion].flatMap((x) => (x && x.meta !== null ? [x.nivel] : []));
  return !niveles.length ? 'sin_meta' : niveles.includes('excedida') ? 'excedida' : 'dentro';
}

export interface IndicadoresArea {
  area: string;
  total: number;
  porAtender: number;
  enProceso: number;
  resueltas: number;
  cerradas: number;
  /** Promedios y porcentajes: solo tiempos terminados (los que siguen corriendo no cuentan). */
  promedioRespuesta: number | null;
  promedioResolucion: number | null;
  cumplimientoRespuesta: number | null;
  cumplimientoResolucion: number | null;
  /** Excedieron alguna meta, terminadas o no. */
  excedidas: number;
}

export type FilaTiempos = { estado: EstadoVisualIncidencia; tiempos: TiemposArea };

export function indicadoresDe(area: string, filas: FilaTiempos[]): IndicadoresArea {
  const cuantas = (e: EstadoVisualIncidencia) => filas.filter((f) => f.estado === e).length;
  const terminados = (k: 'respuesta' | 'resolucion') =>
    filas.flatMap((f) => { const t = f.tiempos[k]; return t?.terminado ? [t] : []; });
  const promedio = (l: TiempoMeta[]) => (l.length ? l.reduce((a, t) => a + t.minutos, 0) / l.length : null);
  const cumplimiento = (l: TiempoMeta[]) => {
    const conMeta = l.filter((t) => t.meta !== null);
    return conMeta.length ? (conMeta.filter((t) => t.nivel === 'dentro').length / conMeta.length) * 100 : null;
  };
  const respuesta = terminados('respuesta');
  const resolucion = terminados('resolucion');
  return {
    area, total: filas.length,
    porAtender: cuantas('Por atender'), enProceso: cuantas('En proceso'), resueltas: cuantas('Resuelta'), cerradas: cuantas('Cerrada'),
    promedioRespuesta: promedio(respuesta), promedioResolucion: promedio(resolucion),
    cumplimientoRespuesta: cumplimiento(respuesta), cumplimientoResolucion: cumplimiento(resolucion),
    excedidas: filas.filter((f) => cumplimientoArea(f.tiempos) === 'excedida').length
  };
}

/** Un renglón por área (sin importar acentos ni mayúsculas), de más a menos incidencias. */
export function indicadoresPorArea(filas: FilaTiempos[]): IndicadoresArea[] {
  const grupos = new Map<string, FilaTiempos[]>();
  for (const f of filas) {
    const k = clave(f.tiempos.area);
    grupos.set(k, [...(grupos.get(k) ?? []), f]);
  }
  return [...grupos.values()].map((g) => indicadoresDe(g[0].tiempos.area, g))
    .sort((a, b) => b.total - a.total || a.area.localeCompare(b.area, 'es'));
}

/* ───────── Metas por hito (Análisis › Seguimiento y filtro "Fuera de meta") ───────── */

export type Hito = 'respuesta' | 'resolucion';

/** Tiempos que siguen corriendo y ya excedieron su meta. */
export function metasVencidas(t: TiemposArea | null): { hito: Hito; minutos: number; meta: number }[] {
  return (['respuesta', 'resolucion'] as const).flatMap((hito) => {
    const x = t?.[hito];
    return x && x.meta !== null && !x.terminado && x.nivel === 'excedida' ? [{ hito, minutos: x.minutos, meta: x.meta }] : [];
  });
}

/** Incidencia asignada a un área, sin folio ni personas: es lo que recibe el navegador en Seguimiento. */
export interface MedicionArea extends DatosTransferencia {
  areaEscalamiento: string;
  transferidaEn: string;
  tipo: string;
  estado: EstadoVisualIncidencia;
}

export interface ResumenHito {
  /** Tiempos terminados (base del promedio). */
  casos: number;
  promedioMin: number | null;
  /** Terminados con meta (base del porcentaje) y cuántos la cumplieron. */
  conMeta: number;
  enMeta: number;
  cumplimiento: number | null;
  /** Siguen corriendo y ya excedieron su meta: no entran al porcentaje. */
  vencidas: number;
}

export function resumirHito(tiempos: TiemposArea[], hito: Hito): ResumenHito {
  const todos = tiempos.flatMap((t) => t[hito] ?? []);
  const terminados = todos.filter((t) => t.terminado);
  const conMeta = terminados.filter((t) => t.meta !== null);
  const enMeta = conMeta.filter((t) => t.nivel !== 'excedida').length;
  return {
    casos: terminados.length,
    promedioMin: terminados.length ? terminados.reduce((s, t) => s + t.minutos, 0) / terminados.length : null,
    conMeta: conMeta.length, enMeta, cumplimiento: conMeta.length ? (enMeta / conMeta.length) * 100 : null,
    vencidas: todos.filter((t) => !t.terminado && t.nivel === 'excedida').length
  };
}
