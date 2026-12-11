import 'server-only';

import type { FilaEntregaTurno, PendienteArea, Turno } from '@/lib/types/operacion';
import type { EntregaTurno } from '@/lib/types/dominio';
import { ErrorServicio, TABLAS, verificar } from './base';
import { requerirContexto } from './contexto';
import { listarIncidencias } from './incidencias.service';

export const TURNOS: Turno[] = ['Matutino', 'Vespertino', 'Nocturno'];

/** Turno según la hora local: 06-14 Matutino, 14-22 Vespertino, 22-06 Nocturno. */
export function turnoDe(fecha = new Date()): { saliente: Turno; entrante: Turno } {
  const h = fecha.getHours();
  const saliente: Turno = h >= 6 && h < 14 ? 'Matutino' : h >= 14 && h < 22 ? 'Vespertino' : 'Nocturno';
  const entrante = TURNOS[(TURNOS.indexOf(saliente) + 1) % TURNOS.length];
  return { saliente, entrante };
}

export interface BorradorEntrega {
  turnoSaliente: Turno;
  turnoEntrante: Turno;
  abiertas: number;
  criticas: number;
  pendientesPorArea: PendienteArea[];
}

/** Calcula el resumen desde las incidencias abiertas (pantalla "Entrega de turno"). */
export async function prepararEntregaTurno(ahora = new Date()): Promise<BorradorEntrega> {
  const abiertas = await listarIncidencias({ estatus: 'abierta', limite: 5000 });
  const porArea = new Map<string, string[]>();
  for (const i of abiertas) {
    const area = i.areaEscalamiento ?? 'Sin asignar';
    const lista = porArea.get(area) ?? [];
    lista.push(i.folio ?? i.id);
    porArea.set(area, lista);
  }
  const { saliente, entrante } = turnoDe(ahora);
  return {
    turnoSaliente: saliente,
    turnoEntrante: entrante,
    abiertas: abiertas.length,
    criticas: abiertas.filter((i) => i.prioridad === 'Crítica').length,
    pendientesPorArea: [...porArea.entries()]
      .map(([area, folios]) => ({ area, pendientes: folios.length, folios }))
      .sort((a, b) => b.pendientes - a.pendientes)
  };
}

export async function registrarEntregaTurno(
  d: BorradorEntrega & { observaciones?: string | null }
): Promise<EntregaTurno> {
  const ctx = await requerirContexto('editar');
  if (d.turnoSaliente === d.turnoEntrante) {
    throw new ErrorServicio('DATOS_INVALIDOS', 'El turno entrante debe ser distinto del saliente.');
  }
  return verificar(
    await ctx.op.from(TABLAS.entregasTurno).insert({
      turno_saliente: d.turnoSaliente,
      turno_entrante: d.turnoEntrante,
      entrega_usuario_id: ctx.sesion.usuarioId,
      entrega_nombre: ctx.sesion.nombre,
      abiertas: d.abiertas,
      criticas: d.criticas,
      pendientes_por_area: d.pendientesPorArea,
      observaciones: d.observaciones ?? null
    }).select('*').single(),
    'Registrar entrega de turno'
  ) as FilaEntregaTurno;
}

export async function confirmarRecepcionTurno(id: number): Promise<EntregaTurno> {
  const ctx = await requerirContexto('editar');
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
