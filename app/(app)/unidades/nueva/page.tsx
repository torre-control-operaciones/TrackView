import Link from 'next/link';
import { redirect } from 'next/navigation';
import { ESTATUS_UNIDAD, exigirRuta, obtenerSesion, resumenUnidades } from '@/lib/services';
import { registrarUnidadAccion } from '../acciones';
import { FormUnidad } from '../_componentes/FormUnidad';

export const dynamic = 'force-dynamic';

export default async function RegistrarUnidad() {
  await exigirRuta('/unidades');
  const sesion = await obtenerSesion();
  if (!sesion?.permisos.editar) redirect('/unidades');
  const { estatusDisponibles } = await resumenUnidades();
  const opciones = [...new Set([...ESTATUS_UNIDAD, ...estatusDisponibles])];

  return (
    <div className="mx-auto max-w-5xl space-y-6 p-6">
      <div className="flex items-center gap-3">
        <Link href="/unidades" aria-label="Volver" className="grid h-9 w-9 place-items-center rounded-full bg-white shadow-sm ring-1 ring-borde hover:bg-superficie-suave">←</Link>
        <div>
          <h1 className="text-[30px] font-bold leading-tight tracking-tight">Registrar unidad</h1>
          <p className="text-sm text-tinta-suave">Alta de un nuevo tráiler en la flota</p>
        </div>
      </div>
      <FormUnidad
        accion={registrarUnidadAccion}
        opcionesEstatus={opciones}
        cancelarHref="/unidades"
        textoEnviar="Registrar unidad"
      />
    </div>
  );
}
