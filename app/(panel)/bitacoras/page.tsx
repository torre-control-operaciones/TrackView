import type { Metadata } from 'next';
import { unstable_rethrow } from 'next/navigation';
import { ErrorServicio, catalogosNuevaIncidencia, obtenerTableroBitacoras } from '@/lib/services';
import { TablaBitacoras } from '@/components/bitacoras/TablaBitacoras';

export const metadata: Metadata = { title: 'Bitácoras · Seguridad Patrimonial' };

export default async function Bitacoras() {
  let datos;
  try {
    const [tablero, catalogos] = await Promise.all([obtenerTableroBitacoras(), catalogosNuevaIncidencia()]);
    datos = { tablero, catalogos };
  } catch (error) {
    unstable_rethrow(error);
    const sinSesion = error instanceof ErrorServicio && error.codigo === 'NO_AUTENTICADO';
    if (!sinSesion) console.error('[bitacoras]', error);
    return (
      <>
        <Encabezado />
        <div className="mt-6 max-w-xl rounded-tarjeta border border-critico-borde bg-critico-fondo p-5 text-critico-texto">
          {sinSesion
            ? 'Inicia sesión para consultar las bitácoras.'
            : error instanceof ErrorServicio && error.codigo !== 'BASE_DE_DATOS'
              ? error.message
              : 'No se pudieron cargar las bitácoras. Intenta de nuevo en unos momentos.'}
        </div>
      </>
    );
  }

  return (
    <>
      <Encabezado />
      <TablaBitacoras tablero={datos.tablero} catalogos={datos.catalogos} />
    </>
  );
}

function Encabezado() {
  return (
    <header>
      <h1 className="text-[32px] font-bold leading-tight">Bitácoras</h1>
      <p className="mt-0.5 text-lg text-tinta-suave">Seguimiento por operador</p>
    </header>
  );
}
