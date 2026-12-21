'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { useRouter } from 'next/navigation';
import type { Unidad } from '@/lib/types/dominio';
import type { VistaPreviaUnidad } from '@/lib/services/unidades.service';
import { editarUnidadAccion, vistaPreviaUnidadAccion } from '../acciones';
import { EstatusBadge } from './EstatusBadge';
import { FormUnidad } from './FormUnidad';
import { SubirArchivo } from './SubirArchivo';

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

const LIMITE_FOTO_MB = 10;
const claveVista = (f: Pick<FilaListadoUnidad, 'eco' | 'tipo'>) => `${f.tipo}:${f.eco}`;
/** POLIZA puede traer el número o la ruta/URL del archivo. */
const pareceArchivo = (v: string) => /^https?:\/\//i.test(v) || /[/.]/.test(v);

const ESTILO_VIAJE: Record<string, string> = {
  'En curso': 'bg-exito-pildora text-exito-texto',
  Detenido: 'bg-alerta-pildora text-alerta-texto'
};

function EtiquetaRemolque({ tipo }: { tipo: string | null }) {
  return (
    <span className="inline-flex items-center rounded-full bg-neutro-pildora px-2.5 py-0.5 text-xs font-semibold text-neutro-texto ring-1 ring-inset ring-borde">
      {tipo ?? 'Remolque'}
    </span>
  );
}

/** Cierra con Escape y bloquea el scroll del fondo mientras el modal está abierto. */
function useModal(cerrar: () => void, extra?: (e: KeyboardEvent) => void) {
  const fns = useRef({ cerrar, extra });
  useEffect(() => { fns.current = { cerrar, extra }; });
  useEffect(() => {
    const previo = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    const tecla = (e: KeyboardEvent) => {
      if (e.key === 'Escape') fns.current.cerrar();
      else fns.current.extra?.(e);
    };
    window.addEventListener('keydown', tecla);
    return () => {
      document.body.style.overflow = previo;
      window.removeEventListener('keydown', tecla);
    };
  }, []);
}

/** Visor a pantalla completa: foto completa (object-contain), X, Escape o clic fuera para cerrar. */
function Lightbox({ fotos, inicio, titulo, cerrar }: { fotos: string[]; inicio: number; titulo: string; cerrar: () => void }) {
  const [i, setI] = useState(inicio);
  const mover = (d: number) => setI((x) => (x + d + fotos.length) % fotos.length);
  useModal(cerrar, (e) => {
    if (fotos.length < 2) return;
    if (e.key === 'ArrowRight') mover(1);
    if (e.key === 'ArrowLeft') mover(-1);
  });
  const flecha = 'absolute top-1/2 grid h-11 w-11 -translate-y-1/2 place-items-center rounded-full bg-white/15 text-2xl text-white hover:bg-white/25';

  return createPortal(
    <div
      role="dialog"
      aria-modal="true"
      aria-label={`Foto de ${titulo}`}
      onClick={cerrar}
      className="fixed inset-0 z-[100] flex animate-aparecer items-center justify-center bg-lateral-950/90 p-4 sm:p-10"
    >
      <button
        type="button"
        onClick={cerrar}
        aria-label="Cerrar visor"
        autoFocus
        className="absolute right-4 top-4 grid h-10 w-10 place-items-center rounded-full bg-white/15 text-xl text-white hover:bg-white/25"
      >
        ✕
      </button>
      {/* eslint-disable-next-line @next/next/no-img-element -- URL firmada temporal de Storage */}
      <img
        src={fotos[i]}
        alt={`${titulo} · foto ${i + 1} de ${fotos.length}`}
        onClick={(e) => e.stopPropagation()}
        className="max-h-full max-w-full rounded-lg object-contain shadow-2xl"
      />
      {fotos.length > 1 && (
        <>
          <button type="button" aria-label="Foto anterior" onClick={(e) => { e.stopPropagation(); mover(-1); }} className={`${flecha} left-4`}>‹</button>
          <button type="button" aria-label="Foto siguiente" onClick={(e) => { e.stopPropagation(); mover(1); }} className={`${flecha} right-4`}>›</button>
          <p className="absolute bottom-4 left-1/2 -translate-x-1/2 rounded-full bg-black/50 px-3 py-1 text-sm tabular-nums text-white">
            {i + 1} / {fotos.length}
          </p>
        </>
      )}
    </div>,
    document.body
  );
}

/** Edición de un tracto (UNIDADES) en modal, sin salir del listado. */
function ModalEditar({
  vista, opcionesEstatus, cerrar, guardado
}: { vista: VistaPreviaUnidad; opcionesEstatus: string[]; cerrar: () => void; guardado: () => void }) {
  useModal(cerrar);
  const d = vista.datos;
  const opciones = [...new Set([...opcionesEstatus, ...(d.estatus ? [d.estatus] : [])])];

  return createPortal(
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="titulo-editar-unidad"
      onClick={cerrar}
      className="fixed inset-0 z-[90] animate-aparecer overflow-y-auto bg-lateral-950/50 p-4 sm:p-8"
    >
      <div onClick={(e) => e.stopPropagation()} className="mx-auto max-w-4xl animate-entrada rounded-tarjeta border border-borde bg-superficie-suave p-5 shadow-2xl sm:p-6">
        <div className="mb-4 flex items-start justify-between gap-3">
          <div>
            <h2 id="titulo-editar-unidad" className="text-xl font-bold text-tinta">Editar unidad {vista.eco}</h2>
            <p className="text-sm text-tinta-suave">Los cambios quedan registrados en auditoría</p>
          </div>
          <button type="button" onClick={cerrar} aria-label="Cerrar" className="grid h-9 w-9 place-items-center rounded-full text-tinta-suave hover:bg-neutro-pildora">✕</button>
        </div>
        <FormUnidad
          accion={editarUnidadAccion.bind(null, vista.eco)}
          ecoBloqueado
          valores={{
            eco: vista.eco,
            proveedor: d.proveedor ?? '',
            marca: d.marca ?? '',
            modelo: d.modelo ?? '',
            noSerie: d.noSerie ?? '',
            noMotor: d.noMotor ?? '',
            placas: d.placas ?? '',
            capacidad: d.capacidad ?? '',
            estatus: d.estatus ?? 'Activa',
            poliza: d.poliza ?? '',
            tarjetaCirculacion: d.tarjetaCirculacion ?? '',
            urlDocumentos: d.urlDocumentos ?? ''
          }}
          opcionesEstatus={opciones}
          onCancelar={cerrar}
          onGuardado={guardado}
          textoEnviar="Guardar cambios"
        />
      </div>
    </div>,
    document.body
  );
}

export function ListadoUnidades({
  unidades, vistaInicial, pie, puedeEditar, opcionesEstatus
}: {
  unidades: FilaListadoUnidad[];
  vistaInicial: VistaPreviaUnidad | null;
  pie: React.ReactNode;
  puedeEditar: boolean;
  opcionesEstatus: string[];
}) {
  const router = useRouter();
  const [idSel, setIdSel] = useState<string | null>(unidades[0]?.id ?? null);
  const cache = useRef(new Map<string, VistaPreviaUnidad | null>(vistaInicial ? [[claveVista(vistaInicial), vistaInicial]] : []));
  const [vista, setVista] = useState<VistaPreviaUnidad | null>(vistaInicial);
  const [cargando, setCargando] = useState(false);
  /** Sube al guardar/subir foto para volver a pedir la vista previa. */
  const [version, setVersion] = useState(0);
  const [visor, setVisor] = useState<number | null>(null);
  const [editando, setEditando] = useState(false);
  const panelRef = useRef<HTMLElement>(null);

  // Al cambiar de página o de filtros, vuelve a la primera fila de la lista.
  const primera = unidades[0]?.id ?? null;
  const [primeraPrevia, setPrimeraPrevia] = useState(primera);
  if (primera !== primeraPrevia) {
    setPrimeraPrevia(primera);
    setIdSel(primera);
  }

  const seleccion = unidades.find((u) => u.id === idSel) ?? unidades[0] ?? null;
  const claveSel = seleccion ? claveVista(seleccion) : null;

  useEffect(() => {
    if (!seleccion || !claveSel) return;
    const { eco, tipo } = seleccion;
    if (cache.current.has(claveSel)) {
      setVista(cache.current.get(claveSel) ?? null);
      setCargando(false);
      return;
    }
    let vigente = true;
    setCargando(true);
    vistaPreviaUnidadAccion(eco, tipo).then((v) => {
      cache.current.set(claveSel, v);
      if (vigente) { setVista(v); setCargando(false); }
    });
    return () => { vigente = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- se recarga por clave o al subir "version"
  }, [claveSel, version]);

  const recargar = useCallback(() => {
    if (claveSel) cache.current.delete(claveSel);
    setVersion((n) => n + 1);
    router.refresh();
  }, [claveSel, router]);

  function seleccionar(id: string) {
    setIdSel(id);
    setVisor(null);
    if (window.matchMedia('(max-width: 1023px)').matches) {
      requestAnimationFrame(() => panelRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' }));
    }
  }

  const v = vista && seleccion && claveVista(vista) === claveVista(seleccion) ? vista : null;
  const esRemolque = seleccion?.tipo === 'remolque';
  const titulo = seleccion ? `${esRemolque ? 'Remolque' : 'Unidad'} ${seleccion.eco}` : '';
  const fotos = v?.fotos ?? [];
  const poliza = v?.datos.poliza ?? seleccion?.poliza ?? null;

  const datos: [string, string | null | undefined][] = !seleccion
    ? []
    : esRemolque
      ? [
          ['Proveedor', v?.datos.proveedor ?? seleccion.proveedor],
          ['Marca', v?.datos.marca ?? seleccion.marca],
          ['Modelo', v?.datos.modelo ?? seleccion.modelo],
          ['No. de serie', v?.datos.noSerie],
          ['Tipo', v?.datos.tipo ?? seleccion.tipoRemolque],
          ['Placas', v?.datos.placas ?? seleccion.placas],
          ['Pólizas', poliza && (pareceArchivo(poliza) ? 'Archivo adjunto' : poliza)]
        ]
      : [
          ['Proveedor', v?.datos.proveedor ?? seleccion.proveedor],
          ['Marca', v?.datos.marca ?? seleccion.marca],
          ['Modelo', v?.datos.modelo ?? seleccion.modelo],
          ['No. de serie', v?.datos.noSerie],
          ['No. motor', v?.datos.noMotor],
          ['Placas', v?.datos.placas ?? seleccion.placas],
          ['Capacidad', v?.datos.capacidad],
          ['Póliza', poliza && (pareceArchivo(poliza) ? 'Archivo adjunto' : poliza)]
        ];

  return (
    <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_340px] xl:grid-cols-[minmax(0,1fr)_380px]">
      <section className="min-w-0 self-start overflow-hidden rounded-tarjeta border border-borde bg-white shadow-sm">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead className="border-b border-borde bg-superficie-suave text-tinta-suave">
              <tr>
                <th scope="col" className="px-4 py-3 font-semibold">ECO / Tipo</th>
                <th scope="col" className="px-4 py-3 font-semibold">Marca / Modelo</th>
                <th scope="col" className="px-4 py-3 font-semibold">Placas</th>
                <th scope="col" className="px-4 py-3 font-semibold">Proveedor</th>
                <th scope="col" className="px-4 py-3 font-semibold">Estado</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-borde">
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
                    className={`cursor-pointer outline-none focus-visible:bg-marca-50 ${activa ? 'bg-marca-50' : 'hover:bg-marca-50/60'}`}
                  >
                    <td className="whitespace-nowrap px-4 py-3 text-neutro-texto">
                      <span className="font-bold text-tinta">{u.eco}</span>
                      {' · '}{u.tipo === 'remolque' ? 'Remolque' : 'Tracto'}
                    </td>
                    <td className="px-4 py-3 text-neutro-texto">{[u.marca, u.modelo].filter(Boolean).join(' ') || '—'}</td>
                    <td className="px-4 py-3 text-neutro-texto">{u.placas ?? '—'}</td>
                    <td className="px-4 py-3 text-neutro-texto">{u.proveedor ?? '—'}</td>
                    <td className="px-4 py-3">
                      {u.tipo === 'remolque' ? <EtiquetaRemolque tipo={u.tipoRemolque} /> : <EstatusBadge estatus={u.estatus} />}
                    </td>
                  </tr>
                );
              })}
              {!unidades.length && (
                <tr>
                  <td colSpan={5} className="px-4 py-12 text-center text-tinta-suave">
                    No hay tractos ni remolques que coincidan con los filtros.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
        {pie}
      </section>

      {/* Toda la información de la unidad o remolque seleccionado */}
      <aside
        ref={panelRef}
        aria-label="Detalle de la unidad o remolque"
        className="scroll-mt-16 self-start rounded-tarjeta border border-borde bg-white p-5 shadow-sm lg:sticky lg:top-4"
      >
        {!seleccion ? (
          <p className="py-10 text-center text-sm text-tinta-suave">Selecciona una unidad para ver su información.</p>
        ) : (
          <>
            <div className="flex items-center justify-between gap-2">
              <div className="flex min-w-0 flex-wrap items-center gap-2">
                <h2 className="truncate text-2xl font-bold tracking-tight text-tinta">{titulo}</h2>
                {esRemolque ? <EtiquetaRemolque tipo={seleccion.tipoRemolque} /> : <EstatusBadge estatus={v?.datos.estatus ?? seleccion.estatus} />}
              </div>
              {puedeEditar && !esRemolque && (
                <button
                  type="button"
                  disabled={!v}
                  onClick={() => setEditando(true)}
                  className="inline-flex shrink-0 items-center gap-1 rounded-lg border border-borde bg-white px-2.5 py-1 text-xs font-semibold text-neutro-texto shadow-sm hover:bg-superficie-suave disabled:opacity-50"
                >
                  <span aria-hidden>✎</span> Editar
                </button>
              )}
            </div>

            {/* Foto principal: clic para ampliar */}
            <div className="relative mt-4 aspect-[16/10] w-full overflow-hidden rounded-lg border border-borde bg-superficie-suave">
              {fotos[0] ? (
                <button
                  type="button"
                  onClick={() => setVisor(0)}
                  aria-label={`Ampliar foto de ${titulo}`}
                  className="group block h-full w-full cursor-zoom-in"
                >
                  {/* eslint-disable-next-line @next/next/no-img-element -- URL firmada temporal de Storage */}
                  <img src={fotos[0]} alt={titulo} className="h-full w-full object-cover transition group-hover:scale-[1.02]" />
                  {fotos.length > 1 && (
                    <span className="absolute left-2 top-2 rounded-full bg-black/55 px-2 py-0.5 text-xs font-medium text-white">
                      {fotos.length} fotos
                    </span>
                  )}
                </button>
              ) : (
                <div className={`flex h-full flex-col items-center justify-center text-tinta-suave ${cargando ? 'animate-pulse' : ''}`}>
                  <svg aria-hidden viewBox="0 0 24 24" className="mb-2 h-10 w-10" fill="none" stroke="currentColor" strokeWidth="1.5">
                    <path d="M3 16V7a1 1 0 0 1 1-1h10v10M14 9h4l3 3v4h-7M6 19a2 2 0 1 0 0-4 2 2 0 0 0 0 4Zm11 0a2 2 0 1 0 0-4 2 2 0 0 0 0 4Z" />
                  </svg>
                  <p className="text-sm">
                    {esRemolque ? 'Remolque sin foto en el catálogo' : cargando ? 'Cargando foto…' : 'Sin foto registrada'}
                  </p>
                </div>
              )}
              {puedeEditar && !esRemolque && v && (
                <SubirArchivo
                  key={v.eco}
                  eco={v.eco}
                  clase="foto"
                  etiqueta="+ Foto"
                  accept="image/jpeg,image/png,image/webp"
                  limiteMb={LIMITE_FOTO_MB}
                  onSubido={recargar}
                  className="absolute bottom-2 right-2 flex flex-col items-end"
                  claseBoton="rounded-lg bg-white/90 px-2.5 py-1 text-xs font-semibold text-tinta shadow-sm ring-1 ring-borde backdrop-blur hover:bg-white disabled:opacity-60"
                />
              )}
            </div>

            {!esRemolque && (
              <div className="mt-4 flex items-start gap-3 text-sm">
                <svg aria-hidden viewBox="0 0 20 20" className="mt-0.5 h-5 w-5 shrink-0 text-tinta-suave" fill="none" stroke="currentColor" strokeWidth="1.6">
                  <circle cx="10" cy="6.5" r="3.5" /><path d="M3.5 17.5a6.5 6.5 0 0 1 13 0" strokeLinecap="round" />
                </svg>
                <div>
                  <p className="font-semibold text-tinta">Operador asignado:</p>
                  <p className="text-neutro-texto">{v ? v.operador ?? 'Sin operador asignado' : cargando ? 'Cargando…' : '—'}</p>
                </div>
              </div>
            )}

            <dl className="mt-4 grid grid-cols-[auto_1fr] gap-x-5 gap-y-1.5 border-t border-borde pt-4 text-sm">
              {datos.map(([k, valor]) => (
                <div key={k} className="contents">
                  <dt className="text-tinta-suave">{k}:</dt>
                  <dd className={`break-words font-medium text-tinta ${!v && cargando && valor === undefined ? 'animate-pulse text-tinta-suave/70' : ''}`}>
                    {valor || (!v && cargando ? '…' : '—')}
                  </dd>
                </div>
              ))}
            </dl>

            <div className="mt-4 flex items-center justify-between gap-3 border-t border-borde pt-3">
              <span className="flex min-w-0 items-center gap-2 text-sm text-tinta">
                <svg aria-hidden viewBox="0 0 20 20" className="h-4 w-4 shrink-0 text-tinta-suave" fill="none" stroke="currentColor" strokeWidth="1.6">
                  <path d="M6 2.5h5.5L15 6v11.5H6a1 1 0 0 1-1-1v-13a1 1 0 0 1 1-1ZM11 2.5V6.5h4M8 10h5M8 13h5" strokeLinejoin="round" strokeLinecap="round" />
                </svg>
                <span className="truncate">Documentos {esRemolque ? 'del remolque' : 'de la unidad'}</span>
              </span>
              {v?.enlaceDocumentos ? (
                <a href={v.enlaceDocumentos} target="_blank" rel="noopener noreferrer" className="shrink-0 text-sm font-semibold text-marca-600 hover:underline">
                  Ver documentos ↗
                </a>
              ) : (
                <span className="shrink-0 text-xs text-tinta-suave">{cargando && !v ? 'Cargando…' : 'Sin enlace registrado'}</span>
              )}
            </div>

            {/* Viaje vinculado */}
            <div className="-mx-5 -mb-5 mt-4 flex items-start gap-3 rounded-b-2xl border-t border-borde bg-superficie-suave px-5 py-3 text-sm">
              <svg aria-hidden viewBox="0 0 20 20" className="mt-0.5 h-4 w-4 shrink-0 text-tinta-suave" fill="none" stroke="currentColor" strokeWidth="1.6">
                <circle cx="5" cy="5" r="2" /><circle cx="15" cy="15" r="2" /><path d="M5 7v3a3 3 0 0 0 3 3h5" strokeLinecap="round" />
              </svg>
              {v?.viaje ? (
                <div className="min-w-0">
                  <p className="flex flex-wrap items-center gap-2">
                    <span className="text-tinta-suave">Viaje actual:</span>
                    <b className="text-tinta">{v.viaje.codigo}</b>
                    <span className={`rounded-full px-2 py-0.5 text-xs font-semibold ${ESTILO_VIAJE[v.viaje.estatus] ?? 'bg-neutro-pildora text-neutro-texto'}`}>
                      {v.viaje.estatus}
                    </span>
                  </p>
                  {(v.viaje.origen || v.viaje.destino) && (
                    <p className="truncate text-xs text-tinta-suave">{v.viaje.origen ?? '—'} → {v.viaje.destino ?? '—'}</p>
                  )}
                </div>
              ) : (
                <p className="text-tinta-suave">{cargando && !v ? 'Cargando viaje…' : 'Sin viaje en curso'}</p>
              )}
            </div>
          </>
        )}
      </aside>

      {visor !== null && fotos.length > 0 && (
        <Lightbox fotos={fotos} inicio={Math.min(visor, fotos.length - 1)} titulo={titulo} cerrar={() => setVisor(null)} />
      )}
      {editando && v && v.tipo === 'tracto' && (
        <ModalEditar
          vista={v}
          opcionesEstatus={opcionesEstatus}
          cerrar={() => setEditando(false)}
          guardado={() => { setEditando(false); recargar(); }}
        />
      )}
    </div>
  );
}
