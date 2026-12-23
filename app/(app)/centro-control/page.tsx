import { TriangleAlert } from 'lucide-react';
import { CentroControl } from '@/components/centro-control/CentroControl';
import { aIncidenciaCentro } from '@/components/centro-control/tipos';
import {
  ErrorServicio, exigirRuta, listarIncidencias, listarOpciones, obtenerSesion
} from '@/lib/services';
import { FECHA_CORTE_OPERACION } from '@/lib/config/operacion';

export const dynamic = 'force-dynamic';

export default async function CentroDeControl() {
  await exigirRuta('/centro-control');
  try {
    const [sesion, incidencias, areas] = await Promise.all([
      obtenerSesion(),
      // supabaseOperacion · INCIDENCIAS abiertas cruzadas con OPERADORES y UNIDADES.
      listarIncidencias({ estatus: 'abierta', desde: FECHA_CORTE_OPERACION, limite: 2000 }),
      listarOpciones('areas_escalamiento')
    ]);

    const filas = incidencias.map(aIncidenciaCentro);

    return (
      <CentroControl
        incidencias={filas}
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
        <h1 className="text-[30px] font-bold leading-tight tracking-tight">Centro de control</h1>
        <div role="alert" className="mt-5 flex items-start gap-3 rounded-tarjeta border border-critico-borde bg-critico-fondo p-4 text-critico-texto">
          <TriangleAlert className="mt-0.5 size-5 shrink-0" aria-hidden />
          <p>{mensaje}</p>
        </div>
      </main>
    );
  }
}
