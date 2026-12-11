import type { Metadata } from 'next';
import { unstable_rethrow } from 'next/navigation';
import { TriangleAlert } from 'lucide-react';
import { ModuloIncidencias } from '@/components/incidencias/ModuloIncidencias';
import { aIncidenciaModulo } from '@/components/incidencias/tipos';
import { ErrorServicio, catalogosNuevaIncidencia, listarIncidencias } from '@/lib/services';

export const metadata: Metadata = { title: 'Incidencias · Seguridad Patrimonial' };
export const dynamic = 'force-dynamic';

/** Incidencias más recientes (abiertas, cerradas y canceladas) que se cargan en la tabla. */
const LIMITE_INCIDENCIAS = 2000;

export default async function Incidencias() {
  try {
    const [incidencias, catalogos] = await Promise.all([
      // supabaseOperacion · INCIDENCIAS cruzadas con OPERADORES y UNIDADES (Flota).
      listarIncidencias({ estatus: 'todas', limite: LIMITE_INCIDENCIAS }),
      // Catálogos del drawer "Nueva incidencia" (se reutiliza el de Bitácoras).
      catalogosNuevaIncidencia()
    ]);
    return (
      <ModuloIncidencias
        incidencias={incidencias.map(aIncidenciaModulo)}
        catalogos={catalogos}
        generadoEn={new Date().toISOString()}
      />
    );
  } catch (error) {
    unstable_rethrow(error);
    if (!(error instanceof ErrorServicio) || error.codigo === 'BASE_DE_DATOS') console.error('[incidencias]', error);
    return (
      <main className="px-4 py-5 lg:px-5">
        <h1 className="text-[30px] font-bold leading-tight tracking-tight">Incidencias</h1>
        <p className="mt-0.5 text-[16px] text-tinta-suave">Registro, atención y cierre</p>
        <div role="alert" className="mt-6 flex max-w-xl items-start gap-3 rounded-tarjeta border border-critico-borde bg-critico-fondo p-4 text-critico-texto">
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
