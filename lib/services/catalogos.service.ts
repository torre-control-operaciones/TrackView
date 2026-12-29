import 'server-only';

import { cache } from 'react';
import { TABLAS } from './base';
import { requerirContexto } from './contexto';
import { CACHE, TTL_LARGO_MS, enCache } from './cache';
import {
  CATALOGO_ESTADOS, CATALOGO_SITUACIONES, ESTADOS_POR_DEFECTO, MINUTOS_SEGUIMIENTO_POR_DEFECTO, esSinSeguimiento, minutosDeSituacion, minutosRegla,
  type EstadoIncidencia, type SituacionIncidencia, type TipoIncidencia
} from './catalogos-reglas';

export {
  CATALOGO_ESTADOS, ESTADOS_POR_DEFECTO, MINUTOS_SEGUIMIENTO_POR_DEFECTO, type EstadoIncidencia, type TipoIncidencia
};

/** Valores por defecto si los catálogos aún no tienen registros. */
const POR_DEFECTO: Record<string, string[]> = {
  areas_escalamiento: ['Mantenimiento', 'Operaciones', 'Capacitadores', 'Gestor', 'Seguridad'],
  reporta: ['SIS', 'Seguridad Sodisa', 'Operador', 'Externo', 'Mantenimiento', 'Operaciones', 'Capacitadores', 'Gestor']
};

const clave = (v: unknown) =>
  String(v ?? '').normalize('NFD').replace(/[̀-ͯ]/g, '').trim().toLowerCase();

function metaMinutos(v: unknown): number | null {
  if (v === null || v === undefined || v === '') return null;
  const n = Math.round(Number(v));
  return Number.isFinite(n) && n >= 1 && n <= 43_200 ? n : null;
}

/** Fila cruda de cat_tipos_incidencia -> TipoIncidencia (tolera la columna de regla ausente). */
export function aTipoIncidencia(f: Record<string, unknown>): TipoIncidencia {
  return {
    codigo: String(f.codigo ?? ''),
    descripcion: String(f.descripcion ?? f.codigo ?? ''),
    critica: f.critica === true || clave(f.severidad) === 'critico',
    severidad: String(f.severidad ?? (f.critica === true ? 'critico' : 'medio')),
    area: String(f.area ?? '').trim() || null,
    tiempoSeguimientoMinutos: minutosRegla(f.tiempo_seguimiento_minutos),
    transferenciaAutomatica: f.transferencia_automatica === true && !!String(f.area_transferencia_auto ?? '').trim(),
    areaTransferenciaAuto: String(f.area_transferencia_auto ?? '').trim() || null,
    metaRespuestaAreaMinutos: metaMinutos(f.meta_respuesta_area_minutos),
    metaResolucionAreaMinutos: metaMinutos(f.meta_resolucion_area_minutos)
  };
}

/** cat_tipos_incidencia, con su regla de tiempo de seguimiento. */
export const listarTiposIncidencia = cache(async (): Promise<TipoIncidencia[]> => {
  const ctx = await requerirContexto();
  // Catálogo pequeño y casi estático: 3 min en memoria (por usuario, RLS).
  return enCache(`${CACHE.operacion}${ctx.sesion.usuarioId}:cat:tipos`, async () => {
    const { data, error } = await ctx.op.from(TABLAS.catTiposIncidencia).select('*').order('descripcion');
    if (error || !data) return [];
    return (data as Record<string, unknown>[]).map(aTipoIncidencia).filter((t) => t.descripcion);
  }, TTL_LARGO_MS);
});

/** Tipo del catálogo por descripción o código (sin acentos ni mayúsculas). */
export async function buscarTipoIncidencia(tipo: string | null | undefined): Promise<TipoIncidencia | null> {
  const k = clave(tipo);
  if (!k) return null;
  const tipos = await listarTiposIncidencia();
  return tipos.find((t) => clave(t.descripcion) === k || clave(t.codigo) === k) ?? null;
}

/**
 * Minutos de la regla de seguimiento: la propia de la situación o, si no tiene,
 * la del tipo (cat_tipos_incidencia.tiempo_seguimiento_minutos). 60 si no hay regla;
 * 0 si el tipo es "sin tiempo de seguimiento (solo registro)".
 */
export async function minutosSeguimientoDe(tipo: string | null | undefined, situacion: string | null | undefined): Promise<number> {
  return minutosDeSituacion(await listarSituaciones(), situacion)
    ?? (await buscarTipoIncidencia(tipo))?.tiempoSeguimientoMinutos ?? MINUTOS_SEGUIMIENTO_POR_DEFECTO;
}

/** El tipo está marcado como "sin tiempo de seguimiento (solo registro)". */
export async function tipoSinSeguimiento(tipo: string | null | undefined): Promise<boolean> {
  return esSinSeguimiento((await buscarTipoIncidencia(tipo))?.tiempoSeguimientoMinutos);
}

/** Próximo seguimiento (ISO) = desde + regla de la situación o del tipo. null si es solo registro (sin SLA). */
export async function calcularProximoSeguimiento(
  tipo: string | null | undefined, situacion: string | null | undefined, desde = new Date()
): Promise<string | null> {
  const minutos = await minutosSeguimientoDe(tipo, situacion);
  if (esSinSeguimiento(minutos)) return null;
  return new Date(desde.getTime() + minutos * 60_000).toISOString();
}

/** cat_opciones: devuelve los valores activos de un catálogo. */
export const listarOpciones = cache(async (catalogo: string): Promise<string[]> => {
  const ctx = await requerirContexto();
  return enCache(`${CACHE.operacion}${ctx.sesion.usuarioId}:cat:${catalogo}`, async () => {
    // select('*'): "activo" solo existe después de supabase/administrar_y_reglas_tiempo.sql.
    const { data, error } = await ctx.op.from(TABLAS.catOpciones).select('*').eq('catalogo', catalogo).order('valor');
    const valores = !error && data
      ? [...new Set((data as Record<string, unknown>[])
          .filter((f) => f.activo !== false)
          .map((f) => String(f.valor ?? '').trim()).filter(Boolean))]
      : [];
    return valores.length ? valores : (POR_DEFECTO[catalogo] ?? []);
  }, TTL_LARGO_MS);
});

/** Fila cruda de cat_opciones -> EstadoIncidencia. */
export function aEstadoIncidencia(f: Record<string, unknown>): EstadoIncidencia {
  const orden = Number(f.orden);
  return {
    id: String(f.id ?? ''),
    valor: String(f.valor ?? '').trim(),
    tipoCodigo: f.tipo_codigo ? String(f.tipo_codigo) : null,
    activo: f.activo !== false,
    orden: Number.isFinite(orden) ? orden : 0
  };
}

/** Fila cruda de cat_opciones -> SituacionIncidencia. */
export function aSituacionIncidencia(f: Record<string, unknown>): SituacionIncidencia {
  const { id, valor, activo, orden } = aEstadoIncidencia(f);
  return {
    id, valor, activo, orden, tiposCodigos: Array.isArray(f.tipos_codigos) ? f.tipos_codigos.map(String) : [],
    tiempoSeguimientoMinutos: metaMinutos(f.tiempo_seguimiento_minutos)
  };
}

/** Todas las situaciones configuradas (activas e inactivas). */
export const listarSituaciones = cache(async (): Promise<SituacionIncidencia[]> => {
  const ctx = await requerirContexto();
  return enCache(`${CACHE.operacion}${ctx.sesion.usuarioId}:cat:${CATALOGO_SITUACIONES}`, async () => {
    const { data, error } = await ctx.op.from(TABLAS.catOpciones).select('*').eq('catalogo', CATALOGO_SITUACIONES);
    if (error || !data) return [];
    return (data as Record<string, unknown>[]).map(aSituacionIncidencia).filter((s) => s.valor)
      .sort((a, b) => a.orden - b.orden || a.valor.localeCompare(b.valor, 'es'));
  }, TTL_LARGO_MS);
});

/** Todos los estados configurados (activos e inactivos). */
export const listarEstadosConfigurados = cache(async (): Promise<EstadoIncidencia[]> => {
  const ctx = await requerirContexto();
  return enCache(`${CACHE.operacion}${ctx.sesion.usuarioId}:cat:${CATALOGO_ESTADOS}`, async () => {
    const { data, error } = await ctx.op.from(TABLAS.catOpciones).select('*').eq('catalogo', CATALOGO_ESTADOS);
    if (error || !data) return [];
    return (data as Record<string, unknown>[]).map(aEstadoIncidencia).filter((e) => e.valor)
      .sort((a, b) => a.orden - b.orden || a.valor.localeCompare(b.valor, 'es'));
  }, TTL_LARGO_MS);
});

/**
 * Estados activos disponibles para un tipo de incidencia: los generales
 * (sin tipo) más los propios del tipo. Sin configuración: ESTADOS_POR_DEFECTO.
 */
export async function estadosParaTipo(tipo: string | null | undefined): Promise<string[]> {
  const [estados, tipoCat] = await Promise.all([listarEstadosConfigurados(), buscarTipoIncidencia(tipo)]);
  if (!estados.length) return [...ESTADOS_POR_DEFECTO];
  const codigo = tipoCat ? clave(tipoCat.codigo) : null;
  const lista = estados.filter((e) => e.activo && (!e.tipoCodigo || (codigo !== null && clave(e.tipoCodigo) === codigo)));
  return [...new Set(lista.map((e) => e.valor))];
}
