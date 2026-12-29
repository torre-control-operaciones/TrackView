import type { Metadata } from 'next';
import { unstable_rethrow } from 'next/navigation';
import { TriangleAlert } from 'lucide-react';
import { ModuloIncidencias } from '@/components/incidencias/ModuloIncidencias';
import { aIncidenciaCentro } from '@/components/centro-control/tipos';
import {
  ErrorServicio, exigirRuta, catalogosNuevaIncidencia, listarIncidencias, listarOpciones, obtenerSesion
} from '@/lib/services';
import { FECHA_CORTE_OPERACION } from '@/lib/config/operacion';
import { AREA_SIN_ASIGNAR, areaPermitida } from '@/lib/auth/areas';
import { unirAreas } from '@/lib/services/transferencia-reglas';

export const metadata: Metadata = { title: 'Incidencias · Seguridad Patrimonial' };
export const dynamic = 'force-dynamic';

/** Máximo de registros que acepta listarIncidencias. */
const LIMITE_INCIDENCIAS = 5000;

export default async function Incidencias({ searchParams }: { searchParams: Promise<{ meta?: string | string[] }> }) {
  await exigirRuta('/incidencias');
  // Enlace de la tarjeta «Incidencias fuera de meta» (Análisis › Seguimiento).
  const fueraDeMeta = (await searchParams).meta === 'fuera';
  try {
    const [sesion, incidencias, catalogos, catalogoAreas] = await Promise.all([
      obtenerSesion(),
      // supabaseOperacion · INCIDENCIAS (todas) cruzadas con OPERADORES y UNIDADES.
      listarIncidencias({ estatus: 'todas', desde: FECHA_CORTE_OPERACION, limite: LIMITE_INCIDENCIAS }),
      // Catálogos del drawer "Nueva incidencia" (tipos, reporta, remolques, operadores).
      catalogosNuevaIncidencia(),
      listarOpciones('areas_escalamiento').catch(() => [] as string[])
    ]);

    // Áreas visibles del usuario ("PERFILES".areas_incidencias): el filtro se aplica aquí,
    // en el servidor, para que las incidencias de otras áreas nunca lleguen al navegador.
    const permitidas = sesion?.areasIncidencias ?? null;
    const visibles = incidencias.filter((i) => areaPermitida(i.areaEscalamiento, permitidas));
    const areas = permitidas
      ?? [...unirAreas(catalogoAreas, incidencias.map((i) => i.areaEscalamiento)).sort((x, y) => x.localeCompare(y, 'es')), AREA_SIN_ASIGNAR];

    return (
      <ModuloIncidencias
        incidencias={visibles.map(aIncidenciaCentro)}
        areas={areas}
        catalogos={catalogos}
        generadoEn={new Date().toISOString()}
        puedeEditar={sesion?.permisos.editar ?? false}
        fueraDeMeta={fueraDeMeta}
        truncado={incidencias.length >= LIMITE_INCIDENCIAS}
      />
    );
  } catch (error) {
    unstable_rethrow(error);
    if (!(error instanceof ErrorServicio) || error.codigo === 'BASE_DE_DATOS') console.error('[incidencias]', error);
    return (
      <main className="px-4 py-5 lg:px-5">
        <h1 className="text-[30px] font-bold leading-tight tracking-tight">Incidencias</h1>
        <p className="mt-0.5 text-[15px] text-tinta-suave">Registro, atención y cierre</p>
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
