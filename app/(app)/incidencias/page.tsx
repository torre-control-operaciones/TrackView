import type { Metadata } from 'next';
import { unstable_rethrow } from 'next/navigation';
import { TriangleAlert } from 'lucide-react';
import { ModuloIncidencias } from '@/components/incidencias/ModuloIncidencias';
import { aIncidenciaCentro } from '@/components/centro-control/tipos';
import {
  ErrorServicio, catalogosNuevaIncidencia, listarIncidencias, obtenerSesion
} from '@/lib/services';

export const metadata: Metadata = { title: 'Incidencias · Seguridad Patrimonial' };
export const dynamic = 'force-dynamic';

/** Máximo de registros que acepta listarIncidencias. */
const LIMITE_INCIDENCIAS = 5000;

export default async function Incidencias() {
  try {
    const [sesion, incidencias, catalogos] = await Promise.all([
      obtenerSesion(),
      // supabaseOperacion · INCIDENCIAS (todas) cruzadas con OPERADORES y UNIDADES.
      listarIncidencias({ estatus: 'todas', limite: LIMITE_INCIDENCIAS }),
      // Catálogos del drawer "Nueva incidencia" (tipos, reporta, remolques, operadores).
      catalogosNuevaIncidencia()
    ]);

    return (
      <ModuloIncidencias
        incidencias={incidencias.map(aIncidenciaCentro)}
        catalogos={catalogos}
        generadoEn={new Date().toISOString()}
        puedeEditar={sesion?.permisos.editar ?? false}
        truncado={incidencias.length >= LIMITE_INCIDENCIAS}
      />
    );
  } catch (error) {
    unstable_rethrow(error);
    if (!(error instanceof ErrorServicio) || error.codigo === 'BASE_DE_DATOS') console.error('[incidencias]', error);
    return (
      <main className="px-4 py-5 lg:px-5">
        <h1 className="text-[30px] font-bold leading-tight tracking-tight">Incidencias</h1>
        <p className="mt-0.5 text-[16px] text-tinta-suave">Registro, atención y cierre</p>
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
