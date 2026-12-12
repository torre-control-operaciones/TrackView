import Link from 'next/link';
import { notFound } from 'next/navigation';
import { documentosRemolque, obtenerFichaRemolque } from '@/lib/services';

export const dynamic = 'force-dynamic';

function decodificar(v: string): string {
  try {
    return decodeURIComponent(v);
  } catch {
    return v;
  }
}

const ESTILO_INCIDENCIA: Record<string, string> = {
  'Por atender': 'bg-rose-100 text-rose-800',
  'En seguimiento': 'bg-amber-100 text-amber-800',
  Cerrada: 'bg-emerald-100 text-emerald-800',
  Cancelada: 'bg-slate-100 text-slate-700'
};

/** Ficha de remolque: todas las columnas de REMOLQUES + incidencias donde aparece. */
export default async function FichaRemolque({ params }: { params: Promise<{ eco: string }> }) {
  const eco = decodificar((await params).eco);
  const ficha = await obtenerFichaRemolque(eco);
  if (!ficha) notFound();

  const { remolque: r, incidencias } = ficha;
  const docs = await documentosRemolque(r);
  const doc = (tipo: string) => docs.find((d) => d.tipo === tipo);

  const datos: [string, string | null][] = [
    ['ECO', r.eco],
    ['Proveedor', r.proveedor],
    ['Marca', r.marca],
    ['Modelo', r.modelo],
    ['No. de serie', r.noSerie],
    ['Tipo', r.tipo],
    ['Placas', r.placas]
  ];

  const legales = [
    { titulo: 'Pólizas', columna: 'POLIZAS', d: doc('poliza') },
    { titulo: 'Tarjeta de circulación', columna: 'T.P', d: doc('tp') },
    { titulo: 'Documentos del remolque', columna: 'URL DOCUMENTOS', d: doc('documentos') }
  ];

  return (
    <div className="mx-auto max-w-7xl space-y-6 p-6">
      <div className="flex items-center gap-3">
        <Link
          href="/unidades?tipo=remolques"
          aria-label="Volver a Unidades"
          className="grid h-9 w-9 place-items-center rounded-full bg-white text-slate-700 shadow-sm ring-1 ring-slate-200 hover:bg-slate-50"
        >
          ←
        </Link>
        <p className="text-xl font-bold text-slate-900">Ficha de remolque</p>
      </div>

      <header>
        <div className="flex flex-wrap items-center gap-3">
          <h1 className="text-3xl font-bold tracking-tight text-slate-900">Remolque {r.eco}</h1>
          <span className="inline-flex items-center rounded-full bg-slate-100 px-2.5 py-0.5 text-xs font-semibold text-slate-700 ring-1 ring-inset ring-slate-200">
            {r.tipo ?? 'Remolque'}
          </span>
        </div>
        <p className="mt-1 text-slate-500">Datos generales y documentación legal</p>
      </header>

      <div className="grid gap-6 lg:grid-cols-2">
        <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
          <h2 className="mb-3 text-base font-semibold text-slate-900">Datos del remolque</h2>
          <dl className="grid grid-cols-[auto_1fr] gap-x-6 gap-y-2.5 text-sm">
            {datos.map(([k, v]) => (
              <div key={k} className="contents">
                <dt className="text-slate-500">{k}:</dt>
                <dd className="break-words font-medium text-slate-900">{v ?? '—'}</dd>
              </div>
            ))}
          </dl>
        </section>

        <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
          <h2 className="mb-1 text-base font-semibold text-slate-900">Documentación legal</h2>
          <ul className="divide-y divide-slate-100">
            {legales.map(({ titulo, columna, d }) => {
              const valor = d?.valor ?? null;
              const esUrl = !!valor && /^https?:\/\//i.test(valor);
              return (
                <li key={columna} className="flex items-start justify-between gap-3 py-3">
                  <div className="min-w-0">
                    <p className="text-sm font-medium text-slate-800">
                      {titulo} <span className="text-xs font-normal text-slate-400">({columna})</span>
                    </p>
                    <p className="truncate text-xs text-slate-500" title={valor ?? undefined}>
                      {!valor ? 'Sin dato registrado' : d?.url && !esUrl ? 'Archivo en Storage' : valor}
                    </p>
                  </div>
                  {d?.url && (
                    <a
                      href={d.url}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="shrink-0 text-sm font-semibold text-blue-700 hover:underline"
                    >
                      Ver documento ↗
                    </a>
                  )}
                </li>
              );
            })}
          </ul>
        </section>
      </div>

      <section className="rounded-2xl border border-slate-200 bg-white shadow-sm">
        <h2 className="border-b border-slate-200 px-5 py-4 text-base font-semibold text-slate-900">
          Incidencias del remolque <span className="text-sm font-normal text-slate-500">({incidencias.length})</span>
        </h2>
        {incidencias.length ? (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="bg-slate-50 text-slate-600">
                <tr>
                  <th scope="col" className="px-5 py-2.5 font-semibold">Folio</th>
                  <th scope="col" className="px-5 py-2.5 font-semibold">Fecha</th>
                  <th scope="col" className="px-5 py-2.5 font-semibold">Incidencia</th>
                  <th scope="col" className="px-5 py-2.5 font-semibold">Tracto</th>
                  <th scope="col" className="px-5 py-2.5 font-semibold">Estado</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {incidencias.slice(0, 20).map((i) => (
                  <tr key={i.id}>
                    <td className="px-5 py-2.5 font-medium text-slate-900">{i.folio ?? '—'}</td>
                    <td className="px-5 py-2.5 text-slate-700">{i.fecha ?? '—'}</td>
                    <td className="px-5 py-2.5 text-slate-700">{i.tipo ?? '—'}</td>
                    <td className="px-5 py-2.5 text-slate-700">{i.unidad ?? '—'}</td>
                    <td className="px-5 py-2.5">
                      <span className={`rounded-full px-2.5 py-0.5 text-xs font-semibold ${ESTILO_INCIDENCIA[i.estadoVisual] ?? 'bg-slate-100 text-slate-700'}`}>
                        {i.estadoVisual}
                      </span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <p className="px-5 py-8 text-center text-sm text-slate-500">Sin incidencias registradas para este remolque.</p>
        )}
      </section>
    </div>
  );
}
