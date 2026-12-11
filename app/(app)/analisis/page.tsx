import type { Metadata } from 'next';
import { unstable_rethrow } from 'next/navigation';
import { ErrorServicio, obtenerAnalisis } from '@/lib/services';
import { AnalisisOperativoVista } from '@/components/analisis/AnalisisOperativo';

export const metadata: Metadata = { title: 'Análisis · Seguridad Patrimonial' };

interface Props {
  searchParams: Promise<{ periodo?: string | string[]; area?: string | string[] }>;
}

const uno = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v);

export default async function PaginaAnalisis({ searchParams }: Props) {
  const { periodo, area } = await searchParams;
  try {
    const datos = await obtenerAnalisis({ periodo: uno(periodo), area: uno(area) });
    return <AnalisisOperativoVista datos={datos} />;
  } catch (error) {
    unstable_rethrow(error);
    if (!(error instanceof ErrorServicio) || error.codigo === 'BASE_DE_DATOS') console.error('[analisis]', error);
    return (
      <main className="px-4 py-5 lg:px-5">
        <h1 className="text-[30px] font-bold leading-tight tracking-tight">Análisis</h1>
        <p className="mt-0.5 text-[16px] text-tinta-suave">Indicadores operativos de toda la flota</p>
        <div className="mt-6 max-w-xl rounded-tarjeta border border-critico-borde bg-critico-fondo p-5 text-critico-texto">
          {error instanceof ErrorServicio && error.codigo !== 'BASE_DE_DATOS'
            ? error.message
            : 'No se pudieron cargar los indicadores. Intenta de nuevo en unos momentos.'}
        </div>
      </main>
    );
  }
}
