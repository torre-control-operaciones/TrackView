import type { Metadata } from 'next';
import { unstable_rethrow } from 'next/navigation';
import { TriangleAlert } from 'lucide-react';
import { HistorialIncidencias } from '@/components/incidencias/HistorialIncidencias';
import { ErrorServicio, exigirRuta, listarHistorialIncidencias } from '@/lib/services';

export const metadata: Metadata = { title: 'Incidencias · Seguridad Patrimonial' };
export const dynamic = 'force-dynamic';

/** Solo consulta: las incidencias abiertas se atienden en Centro de control. */
export default async function Incidencias() {
  await exigirRuta('/incidencias');
  try {
    return <HistorialIncidencias incidencias={await listarHistorialIncidencias()} />;
  } catch (error) {
    unstable_rethrow(error);
    if (!(error instanceof ErrorServicio) || error.codigo === 'BASE_DE_DATOS') console.error('[incidencias]', error);
    return (
      <main className="px-4 py-5 lg:px-5">
        <h1 className="text-[30px] font-bold leading-tight tracking-tight">Historial de incidencias</h1>
        <div role="alert" className="mt-6 flex max-w-xl items-start gap-3 rounded-tarjeta border border-critico-borde bg-critico-fondo p-5 text-critico-texto">
          <TriangleAlert className="mt-0.5 size-5 shrink-0" aria-hidden />
          <p>
            {error instanceof ErrorServicio && error.codigo !== 'BASE_DE_DATOS'
              ? error.message
              : 'No se pudieron cargar las incidencias. Intenta de nuevo en unos momentos.'}
          </p>
        </div>
      </main>
    );
  }
}
