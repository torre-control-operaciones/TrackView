import 'server-only';

import { areaPermitida } from '@/lib/auth/areas';
import { enHistorial, filaHistorial, type IncidenciaHistorial } from '@/lib/utils/historial-incidencias';
import { requerirContexto } from './contexto';
import { listarIncidencias } from './incidencias.service';
import { listarViajesPorCodigo } from './viajes.service';

/**
 * Historial permanente (solo lectura): las mismas filas de INCIDENCIAS, con cualquier
 * estatus, más origen/destino de su viaje. Respeta las áreas permitidas del usuario.
 */
export async function listarHistorialIncidencias(): Promise<IncidenciaHistorial[]> {
  const { sesion } = await requerirContexto();
  // Sin filtro `desde`: FECHA es texto con varios formatos y creado_en puede faltar en filas heredadas.
  // shortcut: se envía el historial completo al navegador (máx. 50 000 filas), pasar filtros y paginación a SQL si tarda.
  const todas = await listarIncidencias({ estatus: 'todas', limite: 50_000 });
  // Por id: una alta durante la lectura por páginas puede repetir una fila.
  const unicas = [...new Map(todas.map((i) => [i.id, i])).values()]
    .filter((i) => enHistorial(i) && areaPermitida(i.areaEscalamiento, sesion.areasIncidencias));
  const codigos = [...new Set(unicas.flatMap((i) => i.viajeCodigo ?? []))];
  const viajes = new Map((await listarViajesPorCodigo(codigos)).map((v) => [v.codigo, v]));
  return unicas.map((i) => filaHistorial(i, viajes.get(i.viajeCodigo ?? '') ?? null));
}
