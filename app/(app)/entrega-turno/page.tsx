import { TriangleAlert } from 'lucide-react';
import { EntregaTurno } from '@/components/entrega-turno/EntregaTurno';
import { aIncidenciaCentro } from '@/components/centro-control/tipos';
import {
  ErrorServicio, exigirRuta, armarBorradorEntrega, listarEntregasTurno, listarIncidencias, obtenerSesion
} from '@/lib/services';
import { FECHA_CORTE_OPERACION } from '@/lib/config/operacion';

export const dynamic = 'force-dynamic';

export default async function EntregaDeTurno() {
  await exigirRuta('/entrega-turno');
  try {
    const [sesion, abiertas, entregas] = await Promise.all([
      obtenerSesion(),
      // supabaseOperacion · INCIDENCIAS abiertas (con cruces para el detalle de cada folio).
      listarIncidencias({ estatus: 'abierta', desde: FECHA_CORTE_OPERACION, limite: 5000 }),
      listarEntregasTurno(10)
    ]);
    const ahora = new Date();

    return (
      <EntregaTurno
        borrador={armarBorradorEntrega(abiertas, ahora)}
        incidencias={abiertas.map(aIncidenciaCentro)}
        entregas={entregas}
        usuario={{ id: sesion?.usuarioId ?? '', nombre: sesion?.nombre ?? '' }}
        puedeEditar={sesion?.permisos.editar ?? false}
        puedeRecibir={sesion?.permisos.recibir ?? false}
        generadoEn={ahora.toISOString()}
      />
    );
  } catch (e) {
    const mensaje = e instanceof ErrorServicio ? e.message : 'No se pudo cargar la entrega de turno.';
    if (!(e instanceof ErrorServicio)) console.error(e);
    return (
      <main className="px-4 py-5 lg:px-5">
        <h1 className="text-[30px] font-bold leading-tight tracking-tight">Entrega de turno</h1>
        <div role="alert" className="mt-5 flex items-start gap-3 rounded-tarjeta border border-critico-borde bg-critico-fondo p-4 text-critico-texto">
          <TriangleAlert className="mt-0.5 size-5 shrink-0" aria-hidden />
          <p>{mensaje}</p>
        </div>
      </main>
    );
  }
}
