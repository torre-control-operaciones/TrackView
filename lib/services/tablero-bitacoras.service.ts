import 'server-only';

import { cache } from 'react';
import type { IncidenciaCruzada, Viaje } from '@/lib/types/dominio';
import {
  etiquetaEmpleado, type CatalogosNuevaIncidencia, type EstadoBitacora, type FilaBitacora,
  type OperadorIncidencia, type TableroBitacoras
} from '@/lib/types/bitacoras';
import { claveEmpleado, indexarPor } from '@/lib/utils/claves';
import { aIncidenciaCentro } from '@/components/centro-control/tipos';
import { requerirContexto } from './contexto';
import { cargarIndiceFlota } from './flota.service';
import { listarIncidencias } from './incidencias.service';
import { cargarIndiceOperadores } from './operadores.service';
import { listarOpciones, listarTiposIncidencia } from './catalogos.service';
import { listarViajes } from './viajes.service';

/**
 * Pantalla "Bitácoras" (seguimiento por operador).
 *
 * Cruce por NO. EMPLEADO de:
 *   OPERADORES            -> filas (operadores activos)
 *   INCIDENCIAS abiertas  -> nº de incidencias, estado y seguimientos vencidos
 *   viajes en curso       -> Viaje, unidad y remolques del viaje
 *   UNIDADES (Flota)      -> unidad asignada (operador_no_empleado)
 */

const ORDEN_ESTADO: Record<EstadoBitacora, number> = { 'Crítico': 0, 'En seguimiento': 1, 'Atendido': 2 };

function estadoDe(abiertas: IncidenciaCruzada[]): EstadoBitacora {
  if (!abiertas.length) return 'Atendido';
  const critico = abiertas.some((i) => i.prioridad === 'Crítica' || i.alerta?.tipo === 'vencido');
  return critico ? 'Crítico' : 'En seguimiento';
}

function esActivo(estatus: string) {
  return estatus.trim().toLowerCase().startsWith('activ');
}

interface DatosBase {
  filas: FilaBitacora[];
  vencidas: number;
}

/** Memorizado por petición: la pantalla pide tablero y catálogos a la vez. */
const construirFilas = cache(async (): Promise<DatosBase> => {
  const [indiceOps, flota, abiertas, enCurso, detenidos] = await Promise.all([
    cargarIndiceOperadores(),
    cargarIndiceFlota(),
    listarIncidencias({ estatus: 'abierta', limite: 5000 }),
    listarViajes({ estatus: 'En curso', limite: 2000 }),
    listarViajes({ estatus: 'Detenido', limite: 2000 })
  ]);

  const incidenciasPor = indexarPor(abiertas, (i) => claveEmpleado(i.noEmpleado));
  // listarViajes ya viene ordenado por fecha_salida descendente: el primero es el más reciente.
  const viajesPor = indexarPor<Viaje>([...enCurso, ...detenidos]
    .sort((a, b) => (b.fechaSalida ?? '').localeCompare(a.fechaSalida ?? '')), (v) => claveEmpleado(v.noEmpleado));

  const filas: FilaBitacora[] = [];
  for (const o of indiceOps.operadores) {
    const propias = incidenciasPor.get(o.clave) ?? [];
    // Se listan los operadores activos y, aunque no lo estén, los que tienen incidencias abiertas.
    if (!esActivo(o.estatus) && !propias.length) continue;

    const viaje = viajesPor.get(o.clave)?.[0] ?? null;
    // listarIncidencias ordena por alerta; para el contexto se usa la más reciente.
    const ultima = [...propias].sort((a, b) => (b.creadoEn ?? '').localeCompare(a.creadoEn ?? ''))[0];

    filas.push({
      noEmpleado: o.noEmpleado,
      etiqueta: etiquetaEmpleado(o.noEmpleado),
      nombre: o.nombre,
      unidad: flota.unidadPorOperador.get(o.clave)?.eco ?? viaje?.unidadEco ?? ultima?.unidad ?? null,
      viaje: viaje?.codigo ?? ultima?.viajeCodigo ?? null,
      remolque1: viaje?.remolque1 ?? ultima?.remolque1 ?? null,
      remolque2: viaje?.remolque2 ?? ultima?.remolque2 ?? null,
      incidencias: propias.length,
      // listarIncidencias ya ordena por alerta: la primera es la prioritaria.
      abiertas: propias.map(aIncidenciaCentro),
      vencidos: propias.filter((i) => i.alerta?.tipo === 'vencido').length,
      estado: estadoDe(propias)
    });
  }

  filas.sort((a, b) =>
    ORDEN_ESTADO[a.estado] - ORDEN_ESTADO[b.estado] ||
    b.vencidos - a.vencidos ||
    b.incidencias - a.incidencias ||
    a.nombre.localeCompare(b.nombre, 'es')
  );

  return { filas, vencidas: abiertas.filter((i) => i.alerta?.tipo === 'vencido').length };
});

/** KPIs + tabla de la pantalla Bitácoras. */
export async function obtenerTableroBitacoras(): Promise<TableroBitacoras> {
  await requerirContexto();
  const { filas, vencidas } = await construirFilas();
  return {
    kpis: {
      operadoresActivos: filas.length,
      requierenAtencion: filas.filter((f) => f.estado !== 'Atendido').length,
      seguimientosVencidos: vencidas
    },
    filas,
    generadoEn: new Date().toISOString()
  };
}

/**
 * Catálogos del formulario "Nueva incidencia": tipos (cat_tipos_incidencia),
 * "Reportado por" (cat_opciones.reporta), UNIDADES y REMOLQUES (Flota) y operadores con su
 * unidad/viaje para el botón "Cambiar".
 */
export async function catalogosNuevaIncidencia(): Promise<CatalogosNuevaIncidencia> {
  await requerirContexto();
  const [tipos, reporta, flota, base] = await Promise.all([
    listarTiposIncidencia(),
    listarOpciones('reporta'),
    cargarIndiceFlota(),
    construirFilas()
  ]);
  const operadores: OperadorIncidencia[] = base.filas
    .map(({ noEmpleado, etiqueta, nombre, unidad, viaje, remolque1, remolque2 }) =>
      ({ noEmpleado, etiqueta, nombre, unidad, viaje, remolque1, remolque2 }))
    .sort((a, b) => a.nombre.localeCompare(b.nombre, 'es'));
  return {
    tipos,
    reporta,
    unidades: flota.unidades
      .filter((u) => u.eco)
      .map((u) => ({ eco: u.eco, marca: u.marca, placas: u.placas })),
    remolques: flota.remolques
      .filter((r) => r.eco)
      .map((r) => ({ eco: r.eco, tipo: r.tipo, placas: r.placas })),
    operadores
  };
}
