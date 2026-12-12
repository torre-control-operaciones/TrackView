import Link from 'next/link';
import { notFound, redirect } from 'next/navigation';
import { ESTATUS_UNIDAD, obtenerSesion, obtenerUnidad, resumenUnidades } from '@/lib/services';
import { editarUnidadAccion } from '../../acciones';
import { FormUnidad } from '../../_componentes/FormUnidad';

export const dynamic = 'force-dynamic';

export default async function EditarUnidad({ params }: { params: Promise<{ eco: string }> }) {
  let eco = (await params).eco;
  try {
    eco = decodeURIComponent(eco);
  } catch {}
  const sesion = await obtenerSesion();
  if (!sesion?.permisos.editar) redirect(`/unidades/${encodeURIComponent(eco)}`);
  const [u, { estatusDisponibles }] = await Promise.all([obtenerUnidad(eco, false), resumenUnidades()]);
  if (!u) notFound();
  const opciones = [...new Set([...ESTATUS_UNIDAD, ...estatusDisponibles, ...(u.estatus ? [u.estatus] : [])])];
  const ficha = `/unidades/${encodeURIComponent(u.eco)}`;

  return (
    <div className="mx-auto max-w-5xl space-y-6 p-6">
      <div className="flex items-center gap-3">
        <Link href={ficha} aria-label="Volver a la ficha" className="grid h-9 w-9 place-items-center rounded-full bg-white shadow-sm ring-1 ring-slate-200 hover:bg-slate-50">←</Link>
        <div>
          <h1 className="text-2xl font-bold text-slate-900">Editar unidad {u.eco}</h1>
          <p className="text-sm text-slate-500">Los cambios quedan registrados en auditoría</p>
        </div>
      </div>
      <FormUnidad
        accion={editarUnidadAccion.bind(null, u.eco)}
        ecoBloqueado
        valores={{
          eco: u.eco,
          proveedor: u.proveedor ?? '',
          marca: u.marca ?? '',
          modelo: u.modelo ?? '',
          noSerie: u.noSerie ?? '',
          noMotor: u.noMotor ?? '',
          placas: u.placas ?? '',
          capacidad: u.capacidad ?? '',
          estatus: u.estatus ?? 'Activa',
          poliza: u.poliza ?? '',
          tarjetaCirculacion: u.tarjetaCirculacion ?? '',
          urlDocumentos: u.urlDocumentos ?? ''
        }}
        opcionesEstatus={opciones}
        cancelarHref={ficha}
        textoEnviar="Guardar cambios"
      />
    </div>
  );
}
