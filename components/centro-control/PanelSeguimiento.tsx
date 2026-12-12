'use client';

import { useRouter } from 'next/navigation';
import { useCallback, useEffect, useRef, useState, useTransition } from 'react';
import { createPortal } from 'react-dom';
import { CalendarClock, LoaderCircle, Lock, Settings, ShieldAlert, User, X } from 'lucide-react';
import { historialSeguimientos, nuevoSeguimiento } from '@/app/(app)/acciones';
import { fechaHoraOperacion } from '@/lib/utils/formato';
import { alertaSeguimiento } from '@/lib/services/reglas';
import type { Seguimiento } from '@/lib/types/dominio';
import { Pildora, tonoAlerta, tonoEstado, tonoPrioridad } from './Pildoras';
import { faltanDatosAseguradora, type IncidenciaCentro } from './tipos';
import { formatearNombreOperador } from '@/lib/utils/nombres';

/**
 * Historial de SEGUIMIENTOS de la incidencia + alta de una actualización.
 * Se recarga solo cuando llega un cambio en tiempo real (versionDatos).
 */
export function PanelSeguimiento({ incidencia, puedeEditar, versionDatos, alCerrar, selector }: {
  incidencia: IncidenciaCentro;
  puedeEditar: boolean;
  versionDatos: number;
  alCerrar: () => void;
  /** Contenido opcional bajo el encabezado (p. ej. alternar entre incidencias del operador en Bitácoras). */
  selector?: React.ReactNode;
}) {
  const router = useRouter();
  const [historial, setHistorial] = useState<Seguimiento[] | null>(null);
  const [errorCarga, setErrorCarga] = useState<string | null>(null);
  const [errorAlta, setErrorAlta] = useState<string | null>(null);
  const [guardando, iniciar] = useTransition();
  const formRef = useRef<HTMLFormElement>(null);
  // Lo guardado en esta sesión del panel, para ocultar la captura sin esperar a que llegue la incidencia actualizada.
  const [aseguradora, setAseguradora] = useState({ noSiniestro: incidencia.noSiniestro, ajustador: incidencia.ajustador });
  const datos = {
    tipo: incidencia.tipo,
    noSiniestro: incidencia.noSiniestro?.trim() || aseguradora.noSiniestro?.trim() || null,
    ajustador: incidencia.ajustador?.trim() || aseguradora.ajustador?.trim() || null
  };
  const capturarAseguradora = faltanDatosAseguradora(datos);
  const dialogoRef = useRef<HTMLDivElement>(null);

  const cargar = useCallback(async () => {
    const r = await historialSeguimientos(incidencia.id);
    if (r.ok) { setHistorial(r.datos); setErrorCarga(null); }
    else setErrorCarga(r.error);
  }, [incidencia.id]);

  useEffect(() => { void cargar(); }, [cargar, versionDatos]);

  // alCerrar cambia en cada render del padre (tick del reloj / tiempo real):
  // se guarda en una ref para no robar el foco del formulario.
  const cerrarRef = useRef(alCerrar);
  cerrarRef.current = alCerrar;

  useEffect(() => {
    dialogoRef.current?.focus();
    const tecla = (e: KeyboardEvent) => e.key === 'Escape' && cerrarRef.current();
    window.addEventListener('keydown', tecla);
    const overflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      window.removeEventListener('keydown', tecla);
      document.body.style.overflow = overflow;
    };
  }, []);

  function registrar(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const f = new FormData(e.currentTarget);
    const local = String(f.get('fechaLimite') ?? '');
    // Solo se envían los campos que siguen vacíos: lo ya registrado no se modifica.
    const noSiniestro = capturarAseguradora && !datos.noSiniestro ? String(f.get('noSiniestro') ?? '').trim() : '';
    const ajustador = capturarAseguradora && !datos.ajustador ? String(f.get('ajustador') ?? '').trim() : '';
    setErrorAlta(null);
    iniciar(async () => {
      const r = await nuevoSeguimiento({
        idIncidencia: incidencia.id,
        siguientePaso: String(f.get('siguientePaso') ?? ''),
        // datetime-local llega sin zona: se interpreta en la hora local del navegador.
        fechaLimite: local ? new Date(local).toISOString() : null,
        noSiniestro: noSiniestro || null,
        ajustador: ajustador || null
      });
      if (!r.ok) { setErrorAlta(r.error); return; }
      if (noSiniestro || ajustador) {
        setAseguradora((a) => ({ noSiniestro: a.noSiniestro || noSiniestro || null, ajustador: a.ajustador || ajustador || null }));
      }
      formRef.current?.reset();
      await cargar();
      router.refresh();
    });
  }

  return createPortal(
    <div className="fixed inset-0 z-50 flex justify-end">
      <div className="absolute inset-0 bg-tinta/40" onClick={alCerrar} aria-hidden />
      <div
        ref={dialogoRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby="titulo-seguimiento"
        tabIndex={-1}
        className="relative flex h-full w-full max-w-[460px] flex-col bg-superficie shadow-2xl outline-none"
      >
        <header className="flex items-start gap-3 border-b border-borde px-5 py-4">
          <div className="min-w-0 flex-1">
            <p className="text-[13px] font-medium uppercase tracking-wide text-tinta-suave">Seguimiento</p>
            <h2 id="titulo-seguimiento" className="truncate text-[20px] font-bold">
              {incidencia.folio ?? 'Sin folio'}{incidencia.tipo ? ` · ${incidencia.tipo}` : ''}
            </h2>
          </div>
          <button type="button" onClick={alCerrar} aria-label="Cerrar"
            className="grid size-9 place-items-center rounded-lg text-tinta-suave hover:bg-fondo">
            <X className="size-5" aria-hidden />
          </button>
        </header>
        {selector}

        <div className="flex-1 overflow-y-auto px-5 py-4">
          <Resumen incidencia={incidencia} />
          <h3 className="mt-5 text-[15px] font-semibold">Historial</h3>
          {errorCarga && <p role="alert" className="mt-3 rounded-lg bg-critico-fondo px-3 py-2 text-sm text-critico-texto">{errorCarga}</p>}
          {!historial && !errorCarga && (
            <p className="mt-4 flex items-center gap-2 text-sm text-tinta-suave">
              <LoaderCircle className="size-4 animate-spin" aria-hidden /> Cargando…
            </p>
          )}
          {historial && !historial.length && (
            <p className="mt-3 text-sm text-tinta-suave">Aún no hay seguimientos registrados.</p>
          )}
          {historial && historial.length > 0 && (
            <ol className="mt-3 space-y-0">
              {historial.map((s, n) => (
                <li key={s.id} className="relative border-l-2 border-borde pb-5 pl-5 last:pb-1">
                  <span className={`absolute -left-[7px] top-1 size-3 rounded-full ring-2 ring-superficie ${n === 0 ? 'bg-marca-500' : 'bg-borde'}`} aria-hidden />
                  <p className="text-[13px] text-tinta-suave">
                    {fechaHoraOperacion(s.fechaHora)}{s.coordinador ? ` · ${s.coordinador}` : ''}
                  </p>
                  <p className="mt-0.5 whitespace-pre-line text-[15px]">{s.siguientePaso ?? '—'}</p>
                  {s.fechaLimite && (
                    <p className="mt-1 inline-flex items-center gap-1.5 rounded-md bg-alerta-fondo px-2 py-0.5 text-[12.5px] text-alerta-texto">
                      <CalendarClock className="size-3.5" aria-hidden /> Límite: {fechaHoraOperacion(s.fechaLimite)}
                    </p>
                  )}
                </li>
              ))}
            </ol>
          )}
        </div>

        <footer className="border-t border-borde bg-superficie-suave px-5 py-4">
          {puedeEditar ? (
            <form ref={formRef} onSubmit={registrar} className="space-y-3">
              {capturarAseguradora && <CapturaAseguradora noSiniestro={datos.noSiniestro} ajustador={datos.ajustador} />}
              <label className="block text-[14px] font-medium">
                Actualización / siguiente paso
                <textarea name="siguientePaso" required maxLength={2000} rows={3}
                  placeholder="Describe lo que se hizo y el siguiente paso"
                  className="mt-1 w-full resize-none rounded-lg border border-borde bg-superficie px-3 py-2 text-[15px] outline-none focus:border-marca-500" />
              </label>
              <label className="block text-[14px] font-medium">
                Próximo seguimiento <span className="font-normal text-tinta-suave">(hora límite)</span>
                <input name="fechaLimite" type="datetime-local"
                  className="mt-1 h-10 w-full rounded-lg border border-borde bg-superficie px-3 text-[15px] outline-none focus:border-marca-500" />
              </label>
              {errorAlta && <p role="alert" className="text-sm text-critico-texto">{errorAlta}</p>}
              <button type="submit" disabled={guardando}
                className="flex h-11 w-full items-center justify-center gap-2 rounded-lg bg-marca-500 font-medium text-white hover:bg-marca-600 disabled:opacity-60">
                {guardando && <LoaderCircle className="size-4 animate-spin" aria-hidden />}
                Registrar actualización
              </button>
            </form>
          ) : (
            <p className="text-sm text-tinta-suave">Tu perfil es de solo lectura: no puedes registrar seguimientos.</p>
          )}
        </footer>
      </div>
    </div>,
    document.body
  );
}

/**
 * No. de siniestro y ajustador: se capturan una sola vez junto con el seguimiento.
 * El dato que ya está registrado se muestra bloqueado; cuando ambos existen el apartado no se muestra.
 */
function CapturaAseguradora({ noSiniestro, ajustador }: { noSiniestro: string | null; ajustador: string | null }) {
  const campo = 'mt-1 h-10 w-full rounded-lg border border-borde bg-superficie px-3 text-[15px] outline-none focus:border-marca-500';
  const fijo = (valor: string) => (
    <p className="mt-1 flex h-10 items-center gap-2 rounded-lg border border-borde bg-fondo px-3 text-[15px] text-tinta-suave">
      <Lock className="size-3.5 shrink-0" aria-hidden /> <span className="truncate">{valor}</span>
    </p>
  );
  return (
    <fieldset className="rounded-[10px] border border-alerta-borde bg-alerta-fondo/40 px-3.5 pb-3.5 pt-2.5">
      <legend className="flex items-center gap-1.5 px-1 text-[14px] font-semibold text-alerta-texto">
        <ShieldAlert className="size-4" aria-hidden /> Datos de aseguradora
      </legend>
      <p className="text-[12.5px] text-tinta-suave">Se guardan una sola vez y ya no podrán modificarse desde aquí.</p>
      <div className="mt-2 grid grid-cols-2 gap-3">
        <label className="block text-[14px] font-medium">
          No. de siniestro
          {noSiniestro ? fijo(noSiniestro) : (
            <input name="noSiniestro" maxLength={100} autoComplete="off" placeholder="Ej. 0412345678" className={campo} />
          )}
        </label>
        <label className="block text-[14px] font-medium">
          Ajustador
          {ajustador ? fijo(ajustador) : (
            <input name="ajustador" maxLength={150} autoComplete="off" placeholder="Nombre del ajustador" className={campo} />
          )}
        </label>
      </div>
    </fieldset>
  );
}

/** Datos clave de la incidencia (se abre también desde Entrega de turno). */
function Resumen({ incidencia: i }: { incidencia: IncidenciaCentro }) {
  const alerta = alertaSeguimiento(i);
  return (
    <section aria-label="Detalle de la incidencia" className="space-y-2.5 rounded-[10px] border border-borde bg-superficie-suave px-4 py-3">
      <div className="flex flex-wrap gap-1.5">
        <Pildora tono={tonoEstado[i.estadoVisual]}>{i.estadoVisual}</Pildora>
        <Pildora tono={tonoPrioridad[i.prioridad]}>{i.prioridad}</Pildora>
        {alerta && <Pildora tono={tonoAlerta[alerta.tipo]} className="rounded-full px-2.5">{alerta.texto}</Pildora>}
      </div>
      <p className="flex items-center gap-2 text-[14px]">
        <User className="size-4 shrink-0 text-tinta-suave" aria-hidden />
        {[formatearNombreOperador(i.operador) ?? 'Operador sin registrar', i.unidad].filter(Boolean).join(' · ')}
      </p>
      <p className="flex items-center gap-2 text-[14px]">
        <Settings className="size-4 shrink-0 text-tinta-suave" aria-hidden />
        {i.areaEscalamiento ? `Área asignada: ${i.areaEscalamiento}` : 'Sin área asignada'}
      </p>
      {i.proximoSeguimiento && (
        <p className="flex items-center gap-2 text-[14px]">
          <CalendarClock className="size-4 shrink-0 text-tinta-suave" aria-hidden />
          Hora límite: {fechaHoraOperacion(i.proximoSeguimiento)}
        </p>
      )}
    </section>
  );
}
