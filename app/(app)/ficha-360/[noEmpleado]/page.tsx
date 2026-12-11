import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound, unstable_rethrow } from 'next/navigation';
import { ArrowLeft } from 'lucide-react';
import { ErrorServicio, catalogosNuevaIncidencia, obtenerFicha360 } from '@/lib/services';
import { Ficha360Operador } from '@/components/ficha-360/Ficha360Operador';
import { PESTANAS_FICHA, type PestanaFicha } from '@/components/ficha-360/comunes';

export const metadata: Metadata = { title: 'Ficha 360 del operador · Seguridad Patrimonial' };

interface Props {
  params: Promise<{ noEmpleado: string }>;
  searchParams: Promise<{ pestana?: string | string[] }>;
}

export default async function PaginaFicha360({ params, searchParams }: Props) {
  const { noEmpleado } = await params;
  const { pestana } = await searchParams;
  const inicial = (PESTANAS_FICHA.find((p) => p.clave === pestana)?.clave ?? 'resumen') as PestanaFicha;

  try {
    const clave = decodeURIComponent(noEmpleado).slice(0, 30);
    const [ficha, catalogos] = await Promise.all([obtenerFicha360(clave), catalogosNuevaIncidencia()]);
    if (!ficha) notFound();
    return <Ficha360Operador ficha={ficha} catalogos={catalogos} pestanaInicial={inicial} />;
  } catch (error) {
    unstable_rethrow(error);
    if (!(error instanceof ErrorServicio) || error.codigo === 'BASE_DE_DATOS') console.error('[ficha360]', error);
    return (
      <main className="px-4 py-5 lg:px-5">
        <Link href="/bitacoras" className="inline-flex h-9 items-center gap-2 rounded-full border border-borde bg-superficie px-4 text-[15px] font-semibold text-marca-500 hover:bg-marca-50">
          <ArrowLeft className="size-4" aria-hidden /> Volver a Bitácoras
        </Link>
        <h1 className="mt-3 text-[30px] font-bold leading-tight tracking-tight">Ficha 360 del operador</h1>
        <div className="mt-6 max-w-xl rounded-tarjeta border border-critico-borde bg-critico-fondo p-5 text-critico-texto">
          {error instanceof ErrorServicio && error.codigo !== 'BASE_DE_DATOS'
            ? error.message
            : 'No se pudo cargar la ficha del operador. Intenta de nuevo en unos momentos.'}
        </div>
      </main>
    );
  }
}
