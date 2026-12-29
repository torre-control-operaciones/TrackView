import 'server-only';

import type { FilaEntregaTurno, PendienteArea, Turno } from '@/lib/types/operacion';
import type { EntregaTurno, IncidenciaCruzada } from '@/lib/types/dominio';
import { turnoDe } from '@/lib/utils/turnos';
import { FECHA_CORTE_OPERACION } from '@/lib/config/operacion';
import { ErrorServicio, TABLAS, texto, verificar } from './base';
import { requerirContexto } from './contexto';
import { listarIncidencias } from './incidencias.service';
import { CACHE, invalidarCache } from './cache';
import { registrarCambio } from './auditoria.service';

export { TURNOS, turnoDe, turnoSiguiente } from '@/lib/utils/turnos';

export const SIN_AREA_ENTREGA = 'Sin asignar';

export interface BorradorEntrega {
  turnoSaliente: Turno;
  turnoEntrante: Turno;
  abiertas: number;
  criticas: number;
  pendientesPorArea: PendienteArea[];
}

/** Resumen puro a partir de incidencias abiertas ya leídas (sin acceso a datos). */
export function armarBorradorEntrega(abiertas: IncidenciaCruzada[], ahora = new Date()): BorradorEntrega {
  const porArea = new Map<string, string[]>();
  for (const i of abiertas) {
    if (i.estatus !== 'abierta') continue;
    const area = i.areaEscalamiento?.trim() || SIN_AREA_ENTREGA;
    const lista = porArea.get(area) ?? [];
    lista.push(i.folio ?? i.id);
    porArea.set(area, lista);
  }
  const { saliente, entrante } = turnoDe(ahora);
  return {
    turnoSaliente: saliente,
    turnoEntrante: entrante,
    abiertas: abiertas.filter((i) => i.estatus === 'abierta').length,
    criticas: abiertas.filter((i) => i.estatus === 'abierta' && i.prioridad === 'Crítica').length,
    pendientesPorArea: [...porArea.entries()]
      .map(([area, folios]) => ({ area, pendientes: folios.length, folios }))
      // Áreas con más pendientes primero; "Sin asignar" siempre al final.
      .sort((a, b) =>
        Number(a.area === SIN_AREA_ENTREGA) - Number(b.area === SIN_AREA_ENTREGA) || b.pendientes - a.pendientes
      )
  };
}

/** Calcula el resumen desde las incidencias abiertas (pantalla "Entrega de turno"). */
export async function prepararEntregaTurno(ahora = new Date()): Promise<BorradorEntrega> {
  return armarBorradorEntrega(await listarIncidencias({ estatus: 'abierta', desde: FECHA_CORTE_OPERACION, limite: 5000 }), ahora);
}

export async function registrarEntregaTurno(
  d: BorradorEntrega & { observaciones?: string | null }
): Promise<EntregaTurno> {
  const ctx = await requerirContexto('editar');
  if (d.turnoSaliente === d.turnoEntrante) {
    throw new ErrorServicio('DATOS_INVALIDOS', 'El turno entrante debe ser distinto del saliente.');
  }
  // Una sola entrega pendiente a la vez (también lo garantiza un índice único en la base).
  const pendiente = verificar(
    await ctx.op.from(TABLAS.entregasTurno).select('id')
      .eq('estatus', 'Pendiente de recepción').limit(1),
    'Leer entregas_turno'
  ) as { id: number }[];
  if (pendiente.length) {
    throw new ErrorServicio('DATOS_INVALIDOS', 'Ya hay una entrega pendiente de recepción. Confírmala antes de registrar otra.');
  }
  const creada = verificar(
    await ctx.op.from(TABLAS.entregasTurno).insert({
      turno_saliente: d.turnoSaliente,
      turno_entrante: d.turnoEntrante,
      entrega_usuario_id: ctx.sesion.usuarioId,
      entrega_nombre: ctx.sesion.nombre,
      abiertas: d.abiertas,
      criticas: d.criticas,
      pendientes_por_area: d.pendientesPorArea,
      observaciones: texto(d.observaciones)
    }).select('*').single(),
    'Registrar entrega de turno'
  ) as FilaEntregaTurno;
  await registrarCambio('entrega_turno',
    `Entrega del turno ${d.turnoSaliente} al turno ${d.turnoEntrante} · ${d.abiertas} incidencias abiertas, ${d.criticas} críticas`,
    { tabla: TABLAS.entregasTurno, registroId: creada.id, datos: { turno_saliente: d.turnoSaliente, turno_entrante: d.turnoEntrante } });
  invalidarCache(CACHE.operacion);
  return creada;
}

/**
 * Confirma la recepción: solo agrega receptor, fecha/hora y estatus 'Recibida'.
 * El resto del registro (turno, quien entrega, conteos, folios y
 * observaciones) no se modifica; un trigger en la base lo impide.
 */
export async function confirmarRecepcionTurno(id: number): Promise<EntregaTurno> {
  const ctx = await requerirContexto('recibir');
  const actual = verificar(
    await ctx.op.from(TABLAS.entregasTurno).select('id, estatus, entrega_usuario_id').eq('id', id).maybeSingle(),
    'Leer entrega de turno'
  ) as Pick<FilaEntregaTurno, 'id' | 'estatus' | 'entrega_usuario_id'> | null;
  if (!actual) throw new ErrorServicio('NO_ENCONTRADO', 'La entrega no existe.');
  if (actual.estatus !== 'Pendiente de recepción') {
    throw new ErrorServicio('DATOS_INVALIDOS', 'Esta entrega ya fue recibida.');
  }
  if (actual.entrega_usuario_id && actual.entrega_usuario_id === ctx.sesion.usuarioId) {
    throw new ErrorServicio('SIN_PERMISO', 'La recepción debe confirmarla un usuario distinto al que entregó.');
  }
  const data = verificar(
    await ctx.op.from(TABLAS.entregasTurno).update({
      estatus: 'Recibida',
      recibe_usuario_id: ctx.sesion.usuarioId,
      recibe_nombre: ctx.sesion.nombre,
      recibido_en: new Date().toISOString()
    }).eq('id', id).eq('estatus', 'Pendiente de recepción').select('*'),
    'Confirmar recepción de turno'
  ) as FilaEntregaTurno[];
  if (!data.length) throw new ErrorServicio('NO_ENCONTRADO', 'La entrega no existe o ya fue recibida.');
  const e = data[0];
  await registrarCambio('recepcion_turno',
    `Recepción del turno ${e.turno_entrante ?? ''} entregado por ${e.entrega_nombre ?? '—'} (entrega #${e.id})`.replace('  ', ' '),
    { tabla: TABLAS.entregasTurno, registroId: e.id });
  invalidarCache(CACHE.operacion);
  return data[0];
}

export async function listarEntregasTurno(limite = 30): Promise<EntregaTurno[]> {
  const ctx = await requerirContexto();
  return verificar(
    await ctx.op.from(TABLAS.entregasTurno).select('*')
      .order('entregado_en', { ascending: false }).limit(Math.min(limite, 500)),
    'Leer entregas_turno'
  ) as FilaEntregaTurno[];
}
