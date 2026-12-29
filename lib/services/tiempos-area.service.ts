import 'server-only';

import type { EstadoVisualIncidencia } from '@/lib/types/dominio';
import { areaPermitida } from '@/lib/auth/areas';
import { requerirContexto } from './contexto';
import { listarIncidencias } from './incidencias.service';
import {
  cumplimientoArea, indicadoresDe, indicadoresPorArea, mismaArea, tiemposArea, unirAreas, type Cumplimiento, type IndicadoresArea, type TiemposArea
} from './transferencia-reglas';

export const ESTADOS_TIEMPOS = ['Por atender', 'En proceso', 'Resuelta', 'Cerrada'] as const satisfies readonly EstadoVisualIncidencia[];
export const CUMPLIMIENTOS: Record<Cumplimiento, string> = {
  dentro: 'Dentro de meta', excedida: 'Fuera de meta', sin_meta: 'Sin meta definida'
};

export interface FiltrosTiempos {
  /** AAAA-MM-DD (hora de México), sobre la fecha de registro. */
  desde: string;
  hasta: string;
  area: string | null;
  tipo: string | null;
  estado: string | null;
  cumplimiento: string | null;
}

export interface FilaTiemposArea {
  id: string;
  folio: string | null;
  tipo: string | null;
  estado: EstadoVisualIncidencia;
  asignadaEn: string;
  cumplimiento: Cumplimiento;
  tiempos: TiemposArea;
}

export interface DatosTiemposArea {
  general: IndicadoresArea;
  porArea: IndicadoresArea[];
  filas: FilaTiemposArea[];
  areas: string[];
  tipos: string[];
  /** Se alcanzó el límite de lectura: faltan las más antiguas del periodo. */
  truncado: boolean;
}

const LIMITE = 5000;

/** Respuesta y resolución de las incidencias asignadas a un área (sin canceladas ni "solo registro"). */
export async function analisisTiemposArea(f: FiltrosTiempos): Promise<DatosTiemposArea> {
  const { sesion } = await requerirContexto();
  const leidas = await listarIncidencias({
    estatus: 'todas', desde: `${f.desde}T00:00:00-06:00`, hasta: `${f.hasta}T23:59:59.999-06:00`, limite: LIMITE
  });
  const ahora = new Date();
  const filas = leidas.flatMap<FilaTiemposArea>((i) => {
    const tiempos = tiemposArea(i, ahora);
    if (!tiempos || !(ESTADOS_TIEMPOS as readonly string[]).includes(i.estadoVisual) || !areaPermitida(i.areaEscalamiento, sesion.areasIncidencias)) return [];
    return [{
      id: i.id, folio: i.folio, tipo: i.tipo, estado: i.estadoVisual, asignadaEn: i.transferidaEn!, cumplimiento: cumplimientoArea(tiempos), tiempos
    }];
  }).sort((a, b) => Date.parse(b.asignadaEn) - Date.parse(a.asignadaEn));
  const elegidas = filas.filter((x) =>
    (!f.area || mismaArea(x.tiempos.area, f.area)) && (!f.tipo || x.tipo === f.tipo)
    && (!f.estado || x.estado === f.estado) && (!f.cumplimiento || x.cumplimiento === f.cumplimiento));
  const orden = (l: string[]) => l.sort((a, b) => a.localeCompare(b, 'es'));
  return {
    general: indicadoresDe('Todas', elegidas), porArea: indicadoresPorArea(elegidas), filas: elegidas,
    areas: orden(unirAreas(filas.map((x) => x.tiempos.area), [f.area])),
    tipos: orden([...new Set([...filas.map((x) => x.tipo), f.tipo].filter((t): t is string => !!t))]),
    truncado: leidas.length >= LIMITE
  };
}
