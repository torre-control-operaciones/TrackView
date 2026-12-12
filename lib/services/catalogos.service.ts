import 'server-only';

import { cache } from 'react';
import { TABLAS } from './base';
import { requerirContexto } from './contexto';
import { CACHE, TTL_LARGO_MS, enCache } from './cache';

export interface TipoIncidencia {
  codigo: string;
  descripcion: string;
  critica: boolean;
}

/** Valores por defecto si los catálogos aún no tienen registros. */
const POR_DEFECTO: Record<string, string[]> = {
  areas_escalamiento: ['Mantenimiento', 'Operaciones', 'Capacitadores', 'Gestor', 'Seguridad'],
  reporta: ['SIS', 'Operador', 'Externo', 'Mantenimiento', 'Operaciones', 'Capacitadores', 'Gestor']
};

/** cat_tipos_incidencia (tabla intacta). */
export const listarTiposIncidencia = cache(async (): Promise<TipoIncidencia[]> => {
  const ctx = await requerirContexto();
  // Catálogo pequeño y casi estático: 3 min en memoria (por usuario, RLS).
  return enCache(`${CACHE.operacion}${ctx.sesion.usuarioId}:cat:tipos`, async () => {
    const { data, error } = await ctx.op.from(TABLAS.catTiposIncidencia).select('*').order('descripcion');
    if (error || !data) return [];
    return (data as Record<string, unknown>[]).map((f) => ({
      codigo: String(f.codigo ?? ''),
      descripcion: String(f.descripcion ?? f.codigo ?? ''),
      critica: f.critica === true || String(f.severidad ?? '').toLowerCase() === 'critico'
    })).filter((t) => t.descripcion);
  }, TTL_LARGO_MS);
});

/** cat_opciones (tabla intacta): devuelve los valores de un catálogo. */
export const listarOpciones = cache(async (catalogo: string): Promise<string[]> => {
  const ctx = await requerirContexto();
  return enCache(`${CACHE.operacion}${ctx.sesion.usuarioId}:cat:${catalogo}`, async () => {
    const { data, error } = await ctx.op.from(TABLAS.catOpciones).select('valor').eq('catalogo', catalogo).order('valor');
    const valores = !error && data
      ? [...new Set((data as { valor: unknown }[]).map((f) => String(f.valor ?? '').trim()).filter(Boolean))]
      : [];
    return valores.length ? valores : (POR_DEFECTO[catalogo] ?? []);
  }, TTL_LARGO_MS);
});
