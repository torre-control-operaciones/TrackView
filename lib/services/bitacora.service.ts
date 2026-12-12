import 'server-only';

import type { FilaBitacoraEvento, TipoEventoBitacora } from '@/lib/types/operacion';
import type { EventoBitacora } from '@/lib/types/dominio';
import { normalizarNumeroEmpleado } from '@/lib/utils/claves';
import { ErrorServicio, TABLAS, verificar } from './base';
import { requerirContexto } from './contexto';
import { variantesEmpleado } from './operadores.service';
import { CACHE, invalidarCache } from './cache';

export interface FiltrosBitacora {
  noEmpleado?: string;
  viajeCodigo?: string;
  incidenciaId?: string;
  limite?: number;
}

export async function listarEventosBitacora(f: FiltrosBitacora = {}): Promise<EventoBitacora[]> {
  const ctx = await requerirContexto();
  let q = ctx.op.from(TABLAS.bitacora).select('*');
  if (f.noEmpleado) q = q.in('no_empleado', variantesEmpleado(f.noEmpleado));
  if (f.viajeCodigo) q = q.eq('viaje_codigo', f.viajeCodigo);
  if (f.incidenciaId) q = q.eq('incidencia_id', f.incidenciaId);
  return verificar(
    await q.order('fecha_hora', { ascending: false }).limit(Math.min(f.limite ?? 200, 2000)),
    'Leer bitacora_eventos'
  ) as FilaBitacoraEvento[];
}

export interface NuevoEventoBitacora {
  tipo: TipoEventoBitacora;
  titulo: string;
  detalle?: string | null;
  noEmpleado?: string | null;
  unidadEco?: string | null;
  viajeCodigo?: string | null;
  incidenciaId?: string | null;
  duracionMin?: number | null;
  ubicacion?: string | null;
  coordenadas?: string | null;
  fechaHora?: string;
}

/**
 * Agrega un evento a la bitácora del operador.
 * Con { silencioso: true } un fallo no interrumpe la operación principal
 * (por ejemplo, el alta de una incidencia).
 */
export async function registrarEventoBitacora(
  e: NuevoEventoBitacora,
  opciones: { silencioso?: boolean } = {}
): Promise<EventoBitacora | null> {
  try {
    const ctx = await requerirContexto('editar');
    if (!e.titulo?.trim()) throw new ErrorServicio('DATOS_INVALIDOS', 'El evento necesita un título.');
    const fila = {
      fecha_hora: e.fechaHora ?? new Date().toISOString(),
      tipo: e.tipo,
      titulo: e.titulo.trim(),
      detalle: e.detalle ?? null,
      no_empleado: e.noEmpleado ? normalizarNumeroEmpleado(e.noEmpleado) : null,
      unidad_eco: e.unidadEco ?? null,
      viaje_codigo: e.viajeCodigo ?? null,
      incidencia_id: e.incidenciaId ?? null,
      duracion_min: e.duracionMin ?? null,
      ubicacion: e.ubicacion ?? null,
      coordenadas: e.coordenadas ?? null,
      registrado_por: ctx.sesion.nombre
    };
    const creado = verificar(
      await ctx.op.from(TABLAS.bitacora).insert(fila).select('*').single(),
      'Registrar evento de bitácora'
    ) as FilaBitacoraEvento;
    invalidarCache(CACHE.operacion);
    return creado;
  } catch (error) {
    if (opciones.silencioso) {
      console.error('[bitacora] No se pudo registrar el evento:', error);
      return null;
    }
    throw error;
  }
}
