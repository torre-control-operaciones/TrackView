import Link from 'next/link';
import { buscarUnidades, obtenerSesion, resumenUnidades } from '@/lib/services';
import { EstatusBadge } from './_componentes/EstatusBadge';

export const dynamic = 'force-dynamic';

const POR_PAGINA = 20;

type Busqueda = Promise<{ [k: string]: string | string[] | undefined }>;

function uno(v: string | string[] | undefined): string {
  return (Array.isArray(v) ? v[0] : v ?? '').trim();
}

function enlace(params: Record<string, string | number | undefined>, base = '/unidades') {
  const q = new URLSearchParams();
  for (const [k, v] of Object.entries(params)) if (v !== undefined && v !== '' && v !== 1) q.set(k, String(v));
  const s = q.toString();
  return s ? `${base}?${s}` : base;
}

const KPI = [
  { clave: 'total', titulo: 'Total de unidades', estilo: 'border-slate-200 bg-white text-slate-900' },
  { clave: 'activas', titulo: 'Activas', estilo: 'border-emerald-200 bg-emerald-50 text-emerald-800' },
  { clave: 'mantenimiento', titulo: 'En mantenimiento', estilo: 'border-amber-200 bg-amber-50 text-amber-800' },
  { clave: 'fueraServicio', titulo: 'Fuera de servicio', estilo: 'border-rose-200 bg-rose-50 text-rose-800' }
] as const;

export default async function ControlUnidades({ searchParams }: { searchParams: Busqueda }) {
  const sp = await searchParams;
  const eco = uno(sp.eco).slice(0, 40);
  const estatus = uno(sp.estatus).slice(0, 80);

  const [sesion, resumen, unidades] = await Promise.all([
    obtenerSesion(),
    resumenUnidades(),
    buscarUnidades({ eco, estatus })
  ]);
  const puedeEditar = sesion?.permisos.editar === true;

  const paginas = Math.max(1, Math.ceil(unidades.length / POR_PAGINA));
  const pagina = Math.min(paginas, Math.max(1, Number.parseInt(uno(sp.pagina), 10) || 1));
  const visibles = unidades.slice((pagina - 1) * POR_PAGINA, pagina * POR_PAGINA);
  const desde = unidades.length ? (pagina - 1) * POR_PAGINA + 1 : 0;

  return (
    <div className="mx-auto max-w-7xl space-y-6 p-6">
      <header className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <h1 className="text-3xl font-bold tracking-tight text-slate-900">Control de unidades</h1>
          <p className="mt-1 text-slate-500">Consulta y control de la flota de tráileres</p>
        </div>
        <div className="flex gap-3">
          <a
            href={enlace({ eco, estatus }, '/api/unidades/exportar')}
            download
            className="inline-flex items-center gap-2 rounded-xl border border-slate-300 bg-white px-4 py-2.5 text-sm font-semibold text-slate-700 shadow-sm hover:bg-slate-50"
          >
            <svg aria-hidden viewBox="0 0 20 20" className="h-4 w-4" fill="none" stroke="currentColor" strokeWidth="1.8">
              <path d="M10 3v10m0 0 4-4m-4 4-4-4M3 14v2a1 1 0 0 0 1 1h12a1 1 0 0 0 1-1v-2" strokeLinecap="round" strokeLinejoin="round" />
            </svg>
            Exportar
          </a>
          {puedeEditar && (
            <Link
              href="/unidades/nueva"
              className="inline-flex items-center gap-2 rounded-xl bg-blue-600 px-4 py-2.5 text-sm font-semibold text-white shadow-sm hover:bg-blue-700"
            >
              <span aria-hidden className="text-lg leading-none">+</span> Registrar unidad
            </Link>
          )}
        </div>
      </header>

      <section aria-label="Indicadores" className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        {KPI.map((k) => (
          <div key={k.clave} className={`rounded-2xl border p-5 shadow-sm ${k.estilo}`}>
            <p className="text-sm font-semibold opacity-90">{k.titulo}</p>
            <p className="mt-1 text-4xl font-bold tabular-nums">{resumen[k.clave].toLocaleString('es-MX')}</p>
          </div>
        ))}
      </section>

      <form method="get" className="flex flex-wrap items-center gap-3" role="search">
        <label className="relative min-w-64 flex-1">
          <span className="sr-only">Buscar por ECO</span>
          <svg aria-hidden viewBox="0 0 20 20" className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" fill="none" stroke="currentColor" strokeWidth="2">
            <circle cx="9" cy="9" r="6" /><path d="m14 14 3 3" strokeLinecap="round" />
          </svg>
          <input
            name="eco"
            defaultValue={eco}
            maxLength={40}
            placeholder="Buscar por ECO"
            className="w-full rounded-xl border border-slate-300 bg-white py-2.5 pl-9 pr-3 text-sm shadow-sm focus:border-blue-600 focus:outline-none focus:ring-2 focus:ring-blue-600/20"
          />
        </label>
        <label className="flex items-center gap-2 text-sm text-slate-600">
          Estatus:
          <select
            name="estatus"
            defaultValue={estatus}
            className="rounded-xl border border-slate-300 bg-white px-3 py-2.5 text-sm shadow-sm focus:border-blue-600 focus:outline-none"
          >
            <option value="">Todos</option>
            {resumen.estatusDisponibles.map((e) => (
              <option key={e} value={e}>{e}</option>
            ))}
          </select>
        </label>
        <button type="submit" className="rounded-xl bg-slate-900 px-4 py-2.5 text-sm font-semibold text-white hover:bg-slate-800">
          Filtrar
        </button>
        {(eco || estatus) && (
          <Link href="/unidades" className="text-sm font-medium text-blue-700 hover:underline">Limpiar</Link>
        )}
      </form>

      <section className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead className="border-b border-slate-200 bg-slate-50 text-slate-600">
              <tr>
                <th scope="col" className="px-4 py-3 font-semibold">ECO</th>
                <th scope="col" className="px-4 py-3 font-semibold">Marca / Modelo</th>
                <th scope="col" className="px-4 py-3 font-semibold">Placas</th>
                <th scope="col" className="px-4 py-3 font-semibold">Proveedor</th>
                <th scope="col" className="px-4 py-3 font-semibold">Capacidad</th>
                <th scope="col" className="px-4 py-3 font-semibold">Estatus</th>
                <th scope="col" className="px-4 py-3 font-semibold"><span className="sr-only">Acción</span></th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {visibles.map((u) => (
                <tr key={String(u.id)} className="hover:bg-blue-50/50">
                  <td className="px-4 py-3 font-bold text-slate-900">{u.eco}</td>
                  <td className="px-4 py-3 text-slate-700">{[u.marca, u.modelo].filter(Boolean).join(' ') || '—'}</td>
                  <td className="px-4 py-3 text-slate-700">{u.placas ?? '—'}</td>
                  <td className="px-4 py-3 text-slate-700">{u.proveedor ?? '—'}</td>
                  <td className="px-4 py-3 text-slate-700">{u.capacidad ?? '—'}</td>
                  <td className="px-4 py-3"><EstatusBadge estatus={u.estatus} /></td>
                  <td className="px-4 py-3 text-right">
                    <Link
                      href={`/unidades/${encodeURIComponent(u.eco)}`}
                      className="font-semibold text-blue-700 hover:underline"
                    >
                      Ver ficha
                    </Link>
                  </td>
                </tr>
              ))}
              {!visibles.length && (
                <tr>
                  <td colSpan={7} className="px-4 py-12 text-center text-slate-500">
                    No hay unidades que coincidan con los filtros.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
        <footer className="flex flex-wrap items-center justify-between gap-3 border-t border-slate-200 px-4 py-3 text-sm text-slate-600">
          <span>
            Mostrando {desde}–{desde ? desde + visibles.length - 1 : 0} de {unidades.length.toLocaleString('es-MX')}
          </span>
          {paginas > 1 && (
            <nav aria-label="Paginación" className="flex items-center gap-1">
              <Link
                aria-disabled={pagina === 1}
                href={enlace({ eco, estatus, pagina: Math.max(1, pagina - 1) })}
                className={`rounded-lg border border-slate-300 px-3 py-1.5 ${pagina === 1 ? 'pointer-events-none opacity-40' : 'hover:bg-slate-50'}`}
              >
                ‹ Anterior
              </Link>
              <span className="px-3 tabular-nums">Página {pagina} de {paginas}</span>
              <Link
                aria-disabled={pagina === paginas}
                href={enlace({ eco, estatus, pagina: Math.min(paginas, pagina + 1) })}
                className={`rounded-lg border border-slate-300 px-3 py-1.5 ${pagina === paginas ? 'pointer-events-none opacity-40' : 'hover:bg-slate-50'}`}
              >
                Siguiente ›
              </Link>
            </nav>
          )}
        </footer>
      </section>
    </div>
  );
}
