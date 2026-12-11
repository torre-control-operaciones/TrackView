import { TriangleAlert } from 'lucide-react';
import { CentroControl } from '@/components/centro-control/CentroControl';
import type { IncidenciaCentro } from '@/components/centro-control/tipos';
import {
  ErrorServicio, listarIncidencias, listarOpciones, listarUnidades, obtenerSesion
} from '@/lib/services';

export const dynamic = 'force-dynamic';

/** Estatus de UNIDADES (supabaseFlotaStorage) que cuenta como "en taller". */
const ESTATUS_TALLER = 'En mantenimiento';

export default async function CentroDeControl() {
  try {
    const [sesion, incidencias, enTaller, areas] = await Promise.all([
      obtenerSesion(),
      // supabaseOperacion · INCIDENCIAS abiertas cruzadas con OPERADORES y UNIDADES.
      listarIncidencias({ estatus: 'abierta', limite: 2000 }),
      // supabaseFlotaStorage · UNIDADES con estatus 'En mantenimiento'.
      listarUnidades({ estatus: ESTATUS_TALLER }),
      listarOpciones('areas_escalamiento')
    ]);

    const filas: IncidenciaCentro[] = incidencias.map((i) => ({
      id: i.id,
      folio: i.folio,
      tipo: i.tipo,
      operador: i.operadorFicha?.nombre ?? i.operador,
      unidad: i.unidadFicha?.eco ?? i.unidad,
      areaEscalamiento: i.areaEscalamiento,
      prioridad: i.prioridad,
      estatus: i.estatus,
      estadoVisual: i.estadoVisual,
      proximoSeguimiento: i.proximoSeguimiento,
      ultimoSeguimientoFecha: i.ultimoSeguimientoFecha,
      ultimoSeguimientoTexto: i.ultimoSeguimientoTexto,
      noSiniestro: i.noSiniestro,
      ajustador: i.ajustador,
      responsabilidad: i.responsabilidad,
      generoCosto: i.generoCosto
    }));

    return (
      <CentroControl
        incidencias={filas}
        unidadesEnTaller={enTaller.length}
        areas={areas}
        generadoEn={new Date().toISOString()}
        puedeEditar={sesion?.permisos.editar ?? false}
      />
    );
  } catch (e) {
    const mensaje = e instanceof ErrorServicio ? e.message : 'No se pudo cargar el Centro de control.';
    if (!(e instanceof ErrorServicio)) console.error(e);
    return (
      <main className="px-4 py-5 lg:px-5">
        <h1 className="text-[30px] font-bold">Centro de control</h1>
        <div role="alert" className="mt-5 flex items-start gap-3 rounded-tarjeta border border-critico-borde bg-critico-fondo p-4 text-critico-texto">
          <TriangleAlert className="mt-0.5 size-5 shrink-0" aria-hidden />
          <p>{mensaje}</p>
        </div>
      </main>
    );
  }
}
