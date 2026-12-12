'use client';

import { useEffect, useId, useRef, useState, useTransition } from 'react';
import { useRouter } from 'next/navigation';
import { ChevronDown, LoaderCircle, Pencil, Phone, X } from 'lucide-react';
import { CONDICIONES_PRESTAMO, EQUIPOS_PRESTAMO, type CondicionPrestamo, type EquipoPrestamo } from '@/lib/types/operacion';
import type { EventoBitacora, IncidenciaCruzada, Operador, PrestamoMaterial, Viaje } from '@/lib/types/dominio';
import {
  registrarDevolucionFicha, registrarPrestamoFicha, registrarSeguimientoFicha, type ResultadoFicha
} from '@/lib/acciones/ficha360';
import {
  BarraAvance, Etiqueta, Pildora, claseBotonPrimario, claseBotonSecundario, claseCampo, fechaIncidencia,
  formatoFecha, hoyLocal, tonoViaje
} from './comunes';

/* ───────── Modal base ───────── */

export function Modal({
  abierto, titulo, onCerrar, children, ancho = 'max-w-lg'
}: {
  abierto: boolean; titulo: string; onCerrar: () => void; children: React.ReactNode; ancho?: string;
}) {
  const idTitulo = useId();
  const caja = useRef<HTMLDivElement>(null);
  // Ref: un re-render del padre (tiempo real) no debe reiniciar el foco del modal.
  const cerrar = useRef(onCerrar);
  useEffect(() => { cerrar.current = onCerrar; });

  useEffect(() => {
    if (!abierto) return;
    const previo = document.activeElement as HTMLElement | null;
    const alTeclear = (e: KeyboardEvent) => e.key === 'Escape' && cerrar.current();
    window.addEventListener('keydown', alTeclear);
    const t = setTimeout(() => {
      caja.current?.querySelector<HTMLElement>('input, textarea, select, button[data-foco]')?.focus();
    }, 30);
    return () => {
      window.removeEventListener('keydown', alTeclear);
      clearTimeout(t);
      previo?.focus?.();
    };
  }, [abierto]);

  if (!abierto) return null;
  return (
    <div className="fixed inset-0 z-50 grid place-items-center p-4">
      <div className="absolute inset-0 bg-tinta/25" onClick={onCerrar} />
      <div
        ref={caja}
        role="dialog"
        aria-modal="true"
        aria-labelledby={idTitulo}
        className={`relative flex max-h-[calc(100vh-2rem)] w-full ${ancho} flex-col rounded-tarjeta bg-superficie shadow-2xl`}
      >
        <header className="flex items-center justify-between gap-4 px-6 pb-3 pt-5">
          <h2 id={idTitulo} className="text-[22px] font-bold leading-tight">{titulo}</h2>
          <button
            type="button"
            onClick={onCerrar}
            className="grid size-9 shrink-0 place-items-center rounded-lg bg-fondo text-tinta-suave hover:bg-borde"
            aria-label="Cerrar"
          >
            <X className="size-5" aria-hidden />
          </button>
        </header>
        {children}
      </div>
    </div>
  );
}

function MensajeError({ error }: { error: string | null }) {
  if (!error) return null;
  return (
    <p role="alert" className="rounded-lg border border-critico-borde bg-critico-fondo px-3 py-2 text-sm text-critico-texto">
      {error}
    </p>
  );
}

function PieFormulario({ enviando, onCerrar, texto }: { enviando: boolean; onCerrar: () => void; texto: string }) {
  return (
    <footer className="flex justify-end gap-3 border-t border-borde px-6 py-4">
      <button type="button" onClick={onCerrar} disabled={enviando} className={claseBotonSecundario}>Cancelar</button>
      <button type="submit" disabled={enviando} className={claseBotonPrimario}>
        {enviando && <LoaderCircle className="size-4 animate-spin" aria-hidden />}
        {texto}
      </button>
    </footer>
  );
}

/** Envía una acción, refresca la ficha (Resumen incluido) y cierra. */
function useEnvio(onCerrar: () => void) {
  const router = useRouter();
  const [error, setError] = useState<string | null>(null);
  const [enviando, iniciar] = useTransition();
  const enviar = (accion: () => Promise<ResultadoFicha>) => {
    setError(null);
    iniciar(async () => {
      const r = await accion();
      if (!r.ok) return setError(r.error);
      router.refresh();
      onCerrar();
    });
  };
  return { error, setError, enviando, enviar };
}

/* ───────── Contacto de emergencia ───────── */

export function ModalContacto({
  abierto, operador, onCerrar, onEditar, puedeEditar
}: {
  abierto: boolean; operador: Operador; onCerrar: () => void; onEditar: () => void; puedeEditar: boolean;
}) {
  const filas: [string, string | null][] = [
    ['CONTACTO DE EMERGENCIA', operador.contactoEmergencia],
    ['PARENTESCO', operador.parentesco],
    ['TELEFONO', operador.telefonoEmergencia]
  ];
  return (
    <Modal abierto={abierto} titulo="Contacto de emergencia" onCerrar={onCerrar} ancho="max-w-md">
      <div className="space-y-4 px-6 pb-5">
        <dl className="divide-y divide-borde rounded-lg border border-borde">
          {filas.map(([etiqueta, valor]) => (
            <div key={etiqueta} className="flex items-center justify-between gap-4 px-4 py-3">
              <dt className="text-xs font-semibold tracking-wide text-tinta-suave">{etiqueta}</dt>
              <dd className="text-right text-[15px] font-semibold">
                {valor ?? <Pildora tono="alerta">No registrado</Pildora>}
              </dd>
            </div>
          ))}
        </dl>
        <div className="flex flex-wrap items-center justify-between gap-3">
          {operador.contactoVerificado
            ? <Pildora tono="exito">Contacto verificado</Pildora>
            : <Pildora tono="alerta">Pendiente de verificar</Pildora>}
          <div className="flex gap-2">
            {operador.telefonoEmergencia && (
              <a href={`tel:${operador.telefonoEmergencia.replace(/[^\d+]/g, '')}`} className={claseBotonPrimario}>
                <Phone className="size-4" aria-hidden /> Llamar
              </a>
            )}
            {puedeEditar && (
              <button type="button" data-foco onClick={onEditar} className={claseBotonSecundario}>
                <Pencil className="size-4" aria-hidden /> Editar
              </button>
            )}
          </div>
        </div>
      </div>
    </Modal>
  );
}

/* ───────── Registrar seguimiento ───────── */

export function ModalSeguimiento({ incidencia, onCerrar }: { incidencia: IncidenciaCruzada | null; onCerrar: () => void }) {
  const ids = useId();
  const [paso, setPaso] = useState('');
  const [limite, setLimite] = useState('');
  const { error, setError, enviando, enviar } = useEnvio(onCerrar);

  // Reinicia al abrir con otra incidencia.
  const [previa, setPrevia] = useState(incidencia?.id);
  if (incidencia?.id !== previa) {
    setPrevia(incidencia?.id);
    setPaso(''); setLimite(''); setError(null);
  }

  function guardar(e: React.FormEvent) {
    e.preventDefault();
    if (!incidencia) return;
    if (!paso.trim()) return setError('Describe el seguimiento o siguiente paso.');
    // datetime-local está en hora local del navegador: se envía como ISO con zona.
    const limiteIso = limite ? new Date(limite).toISOString() : null;
    enviar(() => registrarSeguimientoFicha({ idIncidencia: incidencia.id, siguientePaso: paso, fechaLimite: limiteIso }));
  }

  return (
    <Modal abierto={!!incidencia} titulo="Registrar seguimiento" onCerrar={onCerrar}>
      {incidencia && (
        <form onSubmit={guardar} noValidate className="flex min-h-0 flex-col">
          <div className="space-y-4 overflow-y-auto px-6 pb-5">
            <p className="rounded-lg border border-marca-100 bg-marca-50/70 px-4 py-3 text-[15px]">
              <span className="font-bold">{incidencia.folio ?? 'Sin folio'}</span> · {incidencia.tipo ?? 'Incidencia'}
              <span className="block text-sm text-tinta-suave">{fechaIncidencia(incidencia.fecha, incidencia.hora, incidencia.creadoEn)}</span>
            </p>
            <div>
              <Etiqueta htmlFor={`${ids}-paso`} requerido>Seguimiento / siguiente paso</Etiqueta>
              <textarea
                id={`${ids}-paso`} value={paso} onChange={(e) => setPaso(e.target.value)} rows={4} maxLength={2000}
                placeholder="Qué se hizo y qué sigue" className={`${claseCampo} h-auto min-h-24 resize-y py-2.5 leading-snug`}
              />
            </div>
            <div>
              <Etiqueta htmlFor={`${ids}-limite`}>Próximo seguimiento</Etiqueta>
              <input id={`${ids}-limite`} type="datetime-local" value={limite} onChange={(e) => setLimite(e.target.value)} className={claseCampo} />
            </div>
            <MensajeError error={error} />
          </div>
          <PieFormulario enviando={enviando} onCerrar={onCerrar} texto="Guardar seguimiento" />
        </form>
      )}
    </Modal>
  );
}

/* ───────── Registrar préstamo ───────── */

export function ModalPrestamo({ abierto, operador, onCerrar }: { abierto: boolean; operador: Operador; onCerrar: () => void }) {
  const ids = useId();
  const [equipo, setEquipo] = useState<EquipoPrestamo | ''>('');
  const [fecha, setFecha] = useState(hoyLocal);
  const [condiciones, setCondiciones] = useState<CondicionPrestamo | ''>('');
  const [comentarios, setComentarios] = useState('');
  const { error, setError, enviando, enviar } = useEnvio(onCerrar);

  const [previo, setPrevio] = useState(abierto);
  if (abierto !== previo) {
    setPrevio(abierto);
    if (abierto) {
      setEquipo(''); setFecha(hoyLocal()); setCondiciones(''); setComentarios(''); setError(null);
    }
  }

  function guardar(e: React.FormEvent) {
    e.preventDefault();
    if (!equipo) return setError('Selecciona el equipo prestado.');
    if (!fecha) return setError('Indica la fecha de préstamo.');
    if (!condiciones) return setError('Selecciona las condiciones del préstamo.');
    enviar(() => registrarPrestamoFicha({
      noEmpleado: operador.noEmpleado, material: equipo, fechaPrestamo: fecha,
      condicionesPrestamo: condiciones, comentarios: comentarios || null
    }));
  }

  return (
    <Modal abierto={abierto} titulo="Registrar préstamo" onCerrar={onCerrar}>
      <form onSubmit={guardar} noValidate className="flex min-h-0 flex-col">
        <div className="space-y-4 overflow-y-auto px-6 pb-5">
          <div>
            <Etiqueta htmlFor={`${ids}-equipo`} requerido>Equipo</Etiqueta>
            <div className="relative">
              <select
                id={`${ids}-equipo`} value={equipo} onChange={(e) => setEquipo(e.target.value as EquipoPrestamo | '')}
                className={`${claseCampo} appearance-none pr-10 ${equipo ? '' : 'text-tinta-suave'}`}
              >
                <option value="" disabled>Selecciona el equipo</option>
                {EQUIPOS_PRESTAMO.map((e) => <option key={e} value={e} className="text-tinta">{e}</option>)}
              </select>
              <ChevronDown className="pointer-events-none absolute right-3 top-1/2 size-5 -translate-y-1/2 text-tinta-suave" aria-hidden />
            </div>
          </div>
          <div>
            <Etiqueta htmlFor={`${ids}-fecha`} requerido>Fecha de préstamo</Etiqueta>
            <input id={`${ids}-fecha`} type="date" value={fecha} max={hoyLocal()} onChange={(e) => setFecha(e.target.value)} className={claseCampo} />
          </div>
          <fieldset>
            <legend className="mb-1.5 block text-sm font-semibold text-tinta">
              Condiciones del préstamo<span className="ml-0.5 text-critico-texto" aria-hidden> *</span>
            </legend>
            <div role="radiogroup" className="grid grid-cols-2 gap-3">
              {CONDICIONES_PRESTAMO.map((c) => {
                const activo = condiciones === c;
                return (
                  <button
                    key={c}
                    type="button"
                    role="radio"
                    aria-checked={activo}
                    onClick={() => setCondiciones(c)}
                    className={`h-11 rounded-lg border text-[15px] font-semibold transition-colors focus-visible:outline-2 focus-visible:outline-marca-500 ${
                      activo
                        ? 'border-marca-500 bg-marca-500 text-white'
                        : 'border-borde bg-superficie-suave text-tinta hover:border-marca-500'
                    }`}
                  >
                    {c}
                  </button>
                );
              })}
            </div>
          </fieldset>
          <div>
            <Etiqueta htmlFor={`${ids}-coment`}>Comentarios</Etiqueta>
            <input id={`${ids}-coment`} value={comentarios} onChange={(e) => setComentarios(e.target.value)} maxLength={1000} className={claseCampo} />
          </div>
          <MensajeError error={error} />
        </div>
        <PieFormulario enviando={enviando} onCerrar={onCerrar} texto="Guardar préstamo" />
      </form>
    </Modal>
  );
}

/* ───────── Registrar devolución ───────── */

export function ModalDevolucion({ prestamo, onCerrar }: { prestamo: PrestamoMaterial | null; onCerrar: () => void }) {
  const ids = useId();
  const [fecha, setFecha] = useState(hoyLocal);
  const [condiciones, setCondiciones] = useState('');
  const [reposicion, setReposicion] = useState(false);
  const { error, setError, enviando, enviar } = useEnvio(onCerrar);

  const [previo, setPrevio] = useState(prestamo?.id);
  if (prestamo?.id !== previo) {
    setPrevio(prestamo?.id);
    setFecha(hoyLocal()); setCondiciones(''); setReposicion(false); setError(null);
  }

  function guardar(e: React.FormEvent) {
    e.preventDefault();
    if (!prestamo) return;
    if (!fecha) return setError('Indica la fecha real de entrega.');
    if (!condiciones.trim()) return setError('Describe las condiciones de la entrega.');
    enviar(() => registrarDevolucionFicha({ id: prestamo.id, fechaEntrega: fecha, condicionesEntrega: condiciones, reposicion }));
  }

  return (
    <Modal abierto={!!prestamo} titulo="Registrar devolución" onCerrar={onCerrar}>
      {prestamo && (
        <form onSubmit={guardar} noValidate className="flex min-h-0 flex-col">
          <div className="space-y-4 overflow-y-auto px-6 pb-5">
            <div className="rounded-lg border border-marca-100 bg-marca-50/70 px-4 py-3 text-[15px]">
              <p className="font-bold">{prestamo.material ?? 'Material'}</p>
              <p className="text-sm text-tinta-suave">
                Prestado el {formatoFecha(prestamo.fechaPrestamo, { hora: false })}
                {prestamo.fechaPrevistaDevolucion && ` · devolución prevista ${formatoFecha(prestamo.fechaPrevistaDevolucion)}`}
              </p>
              {prestamo.condicionesPrestamo && <p className="mt-1 text-sm">Condiciones del préstamo: {prestamo.condicionesPrestamo}</p>}
            </div>
            <div>
              <Etiqueta htmlFor={`${ids}-fecha`} requerido>Fecha real de entrega</Etiqueta>
              <input id={`${ids}-fecha`} type="date" value={fecha} max={hoyLocal()} onChange={(e) => setFecha(e.target.value)} className={claseCampo} />
            </div>
            <div>
              <Etiqueta htmlFor={`${ids}-cond`} requerido>Condiciones de la entrega</Etiqueta>
              <textarea
                id={`${ids}-cond`} value={condiciones} onChange={(e) => setCondiciones(e.target.value)} rows={3} maxLength={1000}
                placeholder="Estado en que se recibe el equipo" className={`${claseCampo} h-auto min-h-20 resize-y py-2.5 leading-snug`}
              />
            </div>
            <label className="flex items-center gap-2 text-[15px]">
              <input type="checkbox" checked={reposicion} onChange={(e) => setReposicion(e.target.checked)} className="size-4 accent-marca-500" />
              Requiere reposición del equipo
            </label>
            <MensajeError error={error} />
          </div>
          <PieFormulario enviando={enviando} onCerrar={onCerrar} texto="Guardar devolución" />
        </form>
      )}
    </Modal>
  );
}

/* ───────── Ver viaje ───────── */

export function ModalViaje({
  viaje, eventos, onCerrar
}: { viaje: Viaje | null; eventos: EventoBitacora[]; onCerrar: () => void }) {
  const propios = viaje ? eventos.filter((e) => e.viaje_codigo === viaje.codigo) : [];
  const datos: [string, string | null][] = viaje ? [
    ['Origen', viaje.origen], ['Destino', viaje.destino], ['Cliente', viaje.cliente], ['Ruta', viaje.ruta],
    ['Unidad', viaje.unidadEco], ['Remolques', [viaje.remolque1, viaje.remolque2].filter(Boolean).join(' · ') || null],
    ['Salida', formatoFecha(viaje.fechaSalida, { vacio: '' }) || null], ['ETA', formatoFecha(viaje.eta, { vacio: '' }) || null],
    ['Llegada', formatoFecha(viaje.fechaLlegada, { vacio: '' }) || null]
  ] : [];
  return (
    <Modal abierto={!!viaje} titulo={viaje ? `Viaje ${viaje.codigo}` : 'Viaje'} onCerrar={onCerrar} ancho="max-w-2xl">
      {viaje && (
        <div className="space-y-5 overflow-y-auto px-6 pb-6">
          <div className="flex items-center gap-3">
            <Pildora tono={tonoViaje(viaje.estatus)}>{viaje.estatus}</Pildora>
          </div>
          <dl className="grid grid-cols-2 gap-x-6 gap-y-3 sm:grid-cols-3">
            {datos.map(([k, v]) => (
              <div key={k}>
                <dt className="text-sm text-tinta-suave">{k}</dt>
                <dd className="text-[15px] font-semibold">{v ?? '—'}</dd>
              </div>
            ))}
          </dl>
          <BarraAvance pct={viaje.estatus === 'Finalizado' ? 100 : viaje.avancePct} />
          {viaje.comentarios && <p className="text-[15px]"><span className="text-tinta-suave">Comentarios:</span> {viaje.comentarios}</p>}
          <div>
            <h3 className="mb-2 font-bold">Eventos del viaje</h3>
            {propios.length ? (
              <ul className="divide-y divide-borde rounded-lg border border-borde">
                {[...propios].sort((a, b) => a.fecha_hora.localeCompare(b.fecha_hora)).map((e) => (
                  <li key={e.id} className="px-4 py-2.5 text-[15px]">
                    <span className="font-semibold">{e.titulo}</span>
                    <span className="block text-sm text-tinta-suave">
                      {formatoFecha(e.fecha_hora)}{e.detalle ? ` · ${e.detalle}` : ''}
                    </span>
                  </li>
                ))}
              </ul>
            ) : <p className="text-sm text-tinta-suave">Sin eventos registrados en la bitácora para este viaje.</p>}
          </div>
        </div>
      )}
    </Modal>
  );
}
