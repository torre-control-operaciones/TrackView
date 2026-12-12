import Link from 'next/link';
import { notFound } from 'next/navigation';
import {
  LIMITE_DOC_MB, LIMITE_FOTO_MB, documentosUnidad, obtenerFichaUnidad, obtenerSesion
} from '@/lib/services';
import { EstatusBadge } from '../_componentes/EstatusBadge';
import { GaleriaFotos, type FotoVista } from '../_componentes/GaleriaFotos';
import { SubirArchivo } from '../_componentes/SubirArchivo';

export const dynamic = 'force-dynamic';

function decodificar(v: string): string {
  try {
    return decodeURIComponent(v);
  } catch {
    return v;
  }
}

const ESTILO_VIAJE: Record<string, string> = {
  'En curso': 'bg-emerald-100 text-emerald-800',
  Detenido: 'bg-amber-100 text-amber-800'
};

export default async function FichaUnidad({ params }: { params: Promise<{ eco: string }> }) {
  const eco = decodificar((await params).eco);
  const [sesion, ficha] = await Promise.all([obtenerSesion(), obtenerFichaUnidad(eco)]);
  if (!ficha) notFound();

  const { unidad: u, viajeActual: viaje } = ficha;
  const puedeEditar = sesion?.permisos.editar === true;
  const documentos = await documentosUnidad(u);
  const ecoUrl = encodeURIComponent(u.eco);

  // Principal primero, luego la galería (sin duplicar la principal).
  const fotos: FotoVista[] = [];
  const vistas = new Set<string>();
  const agregar = (url: string | null, descripcion: string | null) => {
    if (url && !vistas.has(url)) {
      vistas.add(url);
      fotos.push({ url, descripcion });
    }
  };
  agregar(u.urlImagen, `Unidad ${u.eco}`);
  for (const g of [...u.fotosGaleria].sort((a, b) => Number(!!b.principal) - Number(!!a.principal))) {
    agregar(g.url, g.descripcion ?? null);
  }

  const datos: [string, React.ReactNode][] = [
    ['ECO', u.eco],
    ['Proveedor', u.proveedor],
    ['Marca', u.marca],
    ['Modelo', u.modelo],
    ['No. de serie', u.noSerie],
    ['No. motor', u.noMotor],
    ['Placas', u.placas],
    ['Capacidad', u.capacidad],
    ['Estatus', <EstatusBadge key="e" estatus={u.estatus} />]
  ];

  return (
    <div className="mx-auto max-w-7xl space-y-6 p-6">
      <div className="flex items-center gap-3">
        <Link
          href="/unidades"
          aria-label="Volver a Control de unidades"
          className="grid h-9 w-9 place-items-center rounded-full bg-white text-slate-700 shadow-sm ring-1 ring-slate-200 hover:bg-slate-50"
        >
          ←
        </Link>
        <p className="text-xl font-bold text-slate-900">Ficha de unidad</p>
      </div>

      <header>
        <div className="flex flex-wrap items-center gap-3">
          <h1 className="text-3xl font-bold tracking-tight text-slate-900">Unidad {u.eco}</h1>
          <EstatusBadge estatus={u.estatus} />
        </div>
        <p className="mt-1 text-slate-500">Información, documentos y operación</p>
      </header>

      <div className="grid gap-6 lg:grid-cols-5">
        <section aria-label="Galería de fotos" className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm lg:col-span-3">
          <GaleriaFotos eco={u.eco} fotos={fotos} />
          {puedeEditar && (
            <div className="mt-4 flex items-center justify-between gap-3 border-t border-slate-100 pt-4">
              <p className="text-xs text-slate-500">JPG, PNG o WEBP · máx. {LIMITE_FOTO_MB} MB</p>
              <SubirArchivo
                eco={u.eco} clase="foto" etiqueta="Agregar foto"
                accept="image/jpeg,image/png,image/webp" limiteMb={LIMITE_FOTO_MB}
              />
            </div>
          )}
        </section>

        <div className="space-y-6 lg:col-span-2">
          <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
            <h2 className="mb-3 text-base font-semibold text-slate-900">Datos de la unidad</h2>
            <dl className="grid grid-cols-[auto_1fr] gap-x-6 gap-y-2.5 text-sm">
              {datos.map(([k, v]) => (
                <div key={k} className="contents">
                  <dt className="text-slate-500">{k}:</dt>
                  <dd className="font-medium text-slate-900">{v ?? '—'}</dd>
                </div>
              ))}
            </dl>
          </section>

          <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
            <h2 className="mb-1 text-base font-semibold text-slate-900">Documentos</h2>
            <ul className="divide-y divide-slate-100">
              {documentos.map((d) => (
                <li key={d.tipo} className="py-3">
                  <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0">
                      <p className="text-sm font-medium text-slate-800">{d.etiqueta}</p>
                      <p className="truncate text-xs text-slate-500" title={d.valor ?? undefined}>
                        {d.url ? 'Archivo en Storage' : d.valor ? `Referencia: ${d.valor}` : 'Sin documento'}
                      </p>
                    </div>
                    {d.url && (
                      <a
                        href={d.url}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="shrink-0 text-sm font-semibold text-blue-700 hover:underline"
                      >
                        Ver documento ↗
                      </a>
                    )}
                  </div>
                  {puedeEditar && (
                    <SubirArchivo
                      className="mt-2"
                      eco={u.eco} clase="documento" tipo={d.tipo}
                      etiqueta={d.url ? 'Reemplazar archivo' : 'Subir archivo'}
                      accept="application/pdf,image/jpeg,image/png,image/webp" limiteMb={LIMITE_DOC_MB}
                    />
                  )}
                </li>
              ))}
            </ul>
          </section>
        </div>
      </div>

      <footer className="sticky bottom-4 z-10 rounded-2xl border border-blue-200 bg-blue-50/95 shadow-sm backdrop-blur">
        <div className="flex flex-wrap items-center gap-x-6 gap-y-2 px-5 py-4 text-sm">
          <span className="font-semibold text-slate-900">Viaje vinculado</span>
          {viaje ? (
            <>
              <span className="text-slate-700">Viaje: <b>{viaje.codigo}</b></span>
              <span className="text-slate-700">Origen: {viaje.origen ?? '—'}</span>
              <span className="text-slate-700">Destino: {viaje.destino ?? '—'}</span>
              <span className={`rounded-full px-2.5 py-0.5 text-xs font-semibold ${ESTILO_VIAJE[viaje.estatus] ?? 'bg-slate-100 text-slate-700'}`}>
                {viaje.estatus}
              </span>
            </>
          ) : (
            <span className="text-slate-500">Sin viaje en curso para esta unidad</span>
          )}
          {puedeEditar && (
            <Link
              href={`/unidades/${ecoUrl}/editar`}
              className="ml-auto inline-flex items-center gap-2 rounded-xl bg-blue-600 px-4 py-2 font-semibold text-white shadow-sm hover:bg-blue-700"
            >
              ✎ Editar unidad
            </Link>
          )}
        </div>
      </footer>
    </div>
  );
}
