'use client';

import Link from 'next/link';
import { useEffect, useRef, useState } from 'react';
import type { Unidad } from '@/lib/types/dominio';
import type { VistaPreviaUnidad } from '@/lib/services/unidades.service';
import { vistaPreviaUnidadAccion } from '../acciones';
import { EstatusBadge } from './EstatusBadge';

/**
 * Fila del listado unificado (UNIDADES + REMOLQUES), sin rutas internas de Storage.
 * En remolques, "poliza" es REMOLQUES.POLIZAS y "estatus" siempre es null.
 */
export type FilaListadoUnidad = Pick<Unidad, 'eco' | 'marca' | 'modelo' | 'placas' | 'proveedor' | 'estatus' | 'poliza'> & {
  /** Único en la página (un tracto y un remolque pueden compartir ECO). */
  id: string;
  tipo: 'tracto' | 'remolque';
  /** REMOLQUES.TIPO (caja seca, plataforma…); null en tractos. */
  tipoRemolque: string | null;
};

const rutaFicha = (f: Pick<FilaListadoUnidad, 'eco' | 'tipo'>) =>
  f.tipo === 'remolque' ? `/unidades/remolques/${encodeURIComponent(f.eco)}` : `/unidades/${encodeURIComponent(f.eco)}`;
const claveVista = (f: Pick<FilaListadoUnidad, 'eco' | 'tipo'>) => `${f.tipo}:${f.eco}`;

function EtiquetaRemolque({ tipo }: { tipo: string | null }) {
  return (
    <span className="inline-flex items-center rounded-full bg-slate-100 px-2.5 py-0.5 text-xs font-semibold text-slate-700 ring-1 ring-inset ring-slate-200">
      {tipo ?? 'Remolque'}
    </span>
  );
}
/** POLIZA puede traer el número o la ruta/URL del archivo. */
const pareceArchivo = (v: string) => /^https?:\/\//i.test(v) || /[/.]/.test(v);

export function ListadoUnidades({
  unidades, vistaInicial, pie
}: { unidades: FilaListadoUnidad[]; vistaInicial: VistaPreviaUnidad | null; pie: React.ReactNode }) {
  const [idSel, setIdSel] = useState<string | null>(unidades[0]?.id ?? null);
  const cache = useRef(new Map<string, VistaPreviaUnidad | null>(vistaInicial ? [[claveVista(vistaInicial), vistaInicial]] : []));
  const [vista, setVista] = useState<VistaPreviaUnidad | null>(vistaInicial);
  const [cargando, setCargando] = useState(false);
  const panelRef = useRef<HTMLElement>(null);

  // Al cambiar de página o de filtros, vuelve a la primera unidad de la lista.
  const primera = unidades[0]?.id ?? null;
  const [primeraPrevia, setPrimeraPrevia] = useState(primera);
  if (primera !== primeraPrevia) {
    setPrimeraPrevia(primera);
    setIdSel(primera);
  }

  const seleccion = unidades.find((u) => u.id === idSel) ?? unidades[0] ?? null;

  useEffect(() => {
    if (!seleccion) return;
    const { eco, tipo } = seleccion;
    const clave = claveVista(seleccion);
    if (cache.current.has(clave)) {
      setVista(cache.current.get(clave) ?? null);
      setCargando(false);
      return;
    }
    let vigente = true;
    setCargando(true);
    vistaPreviaUnidadAccion(eco, tipo).then((v) => {
      cache.current.set(clave, v);
      if (vigente) { setVista(v); setCargando(false); }
    });
    return () => { vigente = false; };
  }, [seleccion]);

  function seleccionar(id: string) {
    setIdSel(id);
    if (window.matchMedia('(max-width: 1023px)').matches) {
      requestAnimationFrame(() => panelRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' }));
    }
  }

  const v = vista && seleccion && claveVista(vista) === claveVista(seleccion) ? vista : null;
  const esRemolque = seleccion?.tipo === 'remolque';
  // Solo el enlace de "URL DOCUMENTOS" (igual que en la Ficha de unidad).
  const enlaceDocs = v?.documentos.find((d) => d.tipo === 'documentos')?.url ?? null;

  return (
    <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_320px] xl:grid-cols-[minmax(0,1fr)_340px]">
      <section className="min-w-0 overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead className="border-b border-slate-200 bg-slate-50 text-slate-600">
              <tr>
                <th scope="col" className="px-4 py-3 font-semibold">ECO / Tipo</th>
                <th scope="col" className="px-4 py-3 font-semibold">Marca / Modelo</th>
                <th scope="col" className="px-4 py-3 font-semibold">Placas</th>
                <th scope="col" className="px-4 py-3 font-semibold">Proveedor</th>
                <th scope="col" className="px-4 py-3 font-semibold">Estado</th>
                <th scope="col" className="px-4 py-3 font-semibold">Acción</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {unidades.map((u) => {
                const activa = seleccion?.id === u.id;
                return (
                  <tr
                    key={u.id}
                    tabIndex={0}
                    aria-selected={activa}
                    onClick={() => seleccionar(u.id)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); seleccionar(u.id); }
                    }}
                    className={`cursor-pointer outline-none focus-visible:bg-blue-50 ${activa ? 'bg-blue-50' : 'hover:bg-blue-50/50'}`}
                  >
                    <td className="whitespace-nowrap px-4 py-3 text-slate-700">
                      <span className="font-bold text-slate-900">{u.eco}</span>
                      {' · '}{u.tipo === 'remolque' ? 'Remolque' : 'Tracto'}
                    </td>
                    <td className="px-4 py-3 text-slate-700">{[u.marca, u.modelo].filter(Boolean).join(' ') || '—'}</td>
                    <td className="px-4 py-3 text-slate-700">{u.placas ?? '—'}</td>
                    <td className="px-4 py-3 text-slate-700">{u.proveedor ?? '—'}</td>
                    <td className="px-4 py-3">
                      {u.tipo === 'remolque' ? <EtiquetaRemolque tipo={u.tipoRemolque} /> : <EstatusBadge estatus={u.estatus} />}
                    </td>
                    <td className="px-4 py-3">
                      <Link
                        href={rutaFicha(u)}
                        onClick={(e) => e.stopPropagation()}
                        className="font-semibold text-blue-700 hover:underline"
                      >
                        Ver ficha
                      </Link>
                    </td>
                  </tr>
                );
              })}
              {!unidades.length && (
                <tr>
                  <td colSpan={6} className="px-4 py-12 text-center text-slate-500">
                    No hay tractos ni remolques que coincidan con los filtros.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
        {pie}
      </section>

      {/* Vista previa rápida */}
      <aside
        ref={panelRef}
        aria-label="Vista previa de la unidad o remolque"
        className="scroll-mt-16 self-start rounded-2xl border border-slate-200 bg-white p-5 shadow-sm lg:sticky lg:top-4"
      >
        {!seleccion ? (
          <p className="py-10 text-center text-sm text-slate-500">Selecciona una unidad para ver su resumen.</p>
        ) : (
          <>
            <div className="flex items-start justify-between gap-3">
              <h2 className="text-2xl font-bold tracking-tight text-slate-900">
                {esRemolque ? 'Remolque' : 'Unidad'} {seleccion.eco}
              </h2>
              <span className="mt-1 shrink-0">
                {esRemolque ? <EtiquetaRemolque tipo={seleccion.tipoRemolque} /> : <EstatusBadge estatus={seleccion.estatus} />}
              </span>
            </div>

            <div className="mt-4 aspect-[16/10] w-full overflow-hidden rounded-xl border border-slate-200 bg-slate-50">
              {v?.foto ? (
                // eslint-disable-next-line @next/next/no-img-element -- URL firmada temporal de Storage
                <img src={v.foto} alt={`Unidad ${seleccion.eco}`} className="h-full w-full object-cover" />
              ) : (
                <div className={`flex h-full flex-col items-center justify-center text-slate-500 ${cargando ? 'animate-pulse' : ''}`}>
                  <svg aria-hidden viewBox="0 0 24 24" className="mb-2 h-10 w-10" fill="none" stroke="currentColor" strokeWidth="1.5">
                    <path d="M3 16V7a1 1 0 0 1 1-1h10v10M14 9h4l3 3v4h-7M6 19a2 2 0 1 0 0-4 2 2 0 0 0 0 4Zm11 0a2 2 0 1 0 0-4 2 2 0 0 0 0 4Z" />
                  </svg>
                  <p className="text-sm">
                    {esRemolque ? 'Remolque sin foto en el catálogo' : cargando ? 'Cargando foto…' : 'Sin foto registrada'}
                  </p>
                </div>
              )}
            </div>

            <dl className="mt-4 grid grid-cols-[auto_1fr] gap-x-6 gap-y-2.5 text-sm">
              <dt className="text-slate-500">ECO:</dt>
              <dd className="font-medium text-slate-900">{seleccion.eco}</dd>
              <dt className="text-slate-500">Placas:</dt>
              <dd className="font-medium text-slate-900">{seleccion.placas ?? '—'}</dd>
              <dt className="text-slate-500">{esRemolque ? 'Pólizas:' : 'Póliza:'}</dt>
              <dd className="break-words font-medium text-slate-900">
                {!seleccion.poliza ? '—' : pareceArchivo(seleccion.poliza) ? 'Archivo adjunto' : seleccion.poliza}
              </dd>
            </dl>

            <div className="mt-4 border-t border-slate-100 pt-3">
              <h3 className="text-sm font-semibold text-slate-900">Documentos</h3>
              {cargando && !v ? (
                <p className="mt-2 text-sm text-slate-500">Cargando documentos…</p>
              ) : (
                <div className="flex items-center justify-between gap-3 py-2.5">
                  <span className="flex min-w-0 items-center gap-2 text-sm text-slate-800">
                    <svg aria-hidden viewBox="0 0 20 20" className="h-4 w-4 shrink-0 text-slate-500" fill="none" stroke="currentColor" strokeWidth="1.6">
                      <path d="M6 2.5h5.5L15 6v11.5H6a1 1 0 0 1-1-1v-13a1 1 0 0 1 1-1ZM11 2.5V6.5h4M8 10h5M8 13h5" strokeLinejoin="round" strokeLinecap="round" />
                    </svg>
                    <span className="truncate">Documentos {esRemolque ? 'del remolque' : 'de la unidad'}</span>
                  </span>
                  {enlaceDocs ? (
                    <a href={enlaceDocs} target="_blank" rel="noopener noreferrer" className="shrink-0 text-sm font-semibold text-blue-700 hover:underline">
                      Ver documento ↗
                    </a>
                  ) : (
                    <span className="shrink-0 text-xs text-slate-500">Sin enlace registrado</span>
                  )}
                </div>
              )}
            </div>

            <Link
              href={rutaFicha(seleccion)}
              className="mt-4 flex h-11 w-full items-center justify-center gap-2 rounded-xl bg-blue-600 text-sm font-semibold text-white shadow-sm hover:bg-blue-700"
            >
              Ver ficha {esRemolque ? 'de remolque' : 'de unidad'} <span aria-hidden>→</span>
            </Link>
          </>
        )}
      </aside>
    </div>
  );
}
