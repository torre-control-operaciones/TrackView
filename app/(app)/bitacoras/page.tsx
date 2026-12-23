import type { Metadata } from 'next';
import { unstable_rethrow } from 'next/navigation';
import { ErrorServicio, exigirRuta, catalogosNuevaIncidencia, obtenerTableroBitacoras } from '@/lib/services';
import { TablaBitacoras } from '@/components/bitacoras/TablaBitacoras';

export const metadata: Metadata = { title: 'Bitácoras · Seguridad Patrimonial' };

export default async function Bitacoras() {
  await exigirRuta('/bitacoras');
  try {
    const [tablero, catalogos] = await Promise.all([obtenerTableroBitacoras(), catalogosNuevaIncidencia()]);
    return <TablaBitacoras tablero={tablero} catalogos={catalogos} />;
  } catch (error) {
    unstable_rethrow(error);
    if (!(error instanceof ErrorServicio) || error.codigo === 'BASE_DE_DATOS') console.error('[bitacoras]', error);
    return (
      <main className="px-4 py-5 lg:px-5">
        <h1 className="text-[30px] font-bold leading-tight tracking-tight">Bitácoras</h1>
        <p className="mt-0.5 text-[15px] text-tinta-suave">Seguimiento por operador</p>
        <div className="mt-6 max-w-xl rounded-tarjeta border border-critico-borde bg-critico-fondo p-5 text-critico-texto">
          {error instanceof ErrorServicio && error.codigo !== 'BASE_DE_DATOS'
            ? error.message
            : 'No se pudieron cargar las bitácoras. Intenta de nuevo en unos momentos.'}
        </div>
      </main>
    );
  }
}
