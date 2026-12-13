'use client';

import { useRouter } from 'next/navigation';
import { useCallback, useEffect, useId, useRef, useState, useTransition } from 'react';
import { createPortal } from 'react-dom';
import { CalendarClock, CircleCheck, FileText, LoaderCircle, Settings, User, X } from 'lucide-react';
import { historialSeguimientos, nuevoSeguimiento, opcionesPanelSeguimiento } from '@/app/(app)/acciones';
import { TEXTO_SOLO_REGISTRO, esSinSeguimiento, textoRegla } from '@/lib/services/catalogos-reglas';
import { fechaHoraOperacion } from '@/lib/utils/formato';
import { TEXTO_SEGUIMIENTO_FINALIZADO, alertaSeguimiento, esCerrada } from '@/lib/services/reglas';
import type { Seguimiento } from '@/lib/types/dominio';
import { Pildora, tonoAlerta, tonoEstado, tonoPrioridad } from './Pildoras';
import { faltanDatosAseguradora, involucraAseguradora, type IncidenciaCentro } from './tipos';
import { CajaTiempoArea } from './TiempoArea';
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
  // Estados del tipo de incidencia y regla de tiempo (cat_tipos_incidencia).
  const [opciones, setOpciones] = useState<{
    estados: string[]; estadoActual: string | null; reglaMinutos: number; finalizada: boolean;
    transferencia: { area: string; transferidaEn: string; atendidaAreaEn: string | null } | null;
  } | null>(null);
  // Cerrada (estatus o estado elegido): el reloj de seguimiento está detenido.
  const finalizada = incidencia.estatus !== 'abierta' || esCerrada(opciones?.estadoActual) || !!opciones?.finalizada;
  const [guardando, iniciar] = useTransition();
  const formRef = useRef<HTMLFormElement>(null);
  // Lo guardado en esta sesión del panel, para ocultar la captura sin esperar a que llegue la incidencia actualizada.
  const [aseguradora, setAseguradora] = useState({ noSiniestro: incidencia.noSiniestro, ajustador: incidencia.ajustador });
  const datos = {
    tipo: incidencia.tipo,
    noSiniestro: incidencia.noSiniestro?.trim() || aseguradora.noSiniestro?.trim() || null,
    ajustador: incidencia.ajustador?.trim() || aseguradora.ajustador?.trim() || null
  };
  // Captura solo si aplica aseguradora, falta algún dato y el perfil puede editar.
  const capturarAseguradora = puedeEditar && faltanDatosAseguradora(datos);
  const mostrarAseguradora = involucraAseguradora(datos);
  const idForm = useId();
  // Cronómetro del área: lo más reciente del servidor (opciones) o lo que trae la incidencia.
  const transferencia = {
    areaEscalamiento: opciones?.transferencia?.area ?? incidencia.areaEscalamiento,
    transferidaEn: opciones ? opciones.transferencia?.transferidaEn ?? null : incidencia.transferidaEn ?? null,
    atendidaAreaEn: opciones ? opciones.transferencia?.atendidaAreaEn ?? null : incidencia.atendidaAreaEn ?? null,
    metaRespuestaAreaMin: incidencia.metaRespuestaAreaMin ?? null
  };
  const esperaArea = !!transferencia.areaEscalamiento && !!transferencia.transferidaEn && !transferencia.atendidaAreaEn;
  const dialogoRef = useRef<HTMLDivElement>(null);

  const cargar = useCallback(async () => {
    const r = await historialSeguimientos(incidencia.id);
    if (r.ok) { setHistorial(r.datos); setErrorCarga(null); }
    else setErrorCarga(r.error);
  }, [incidencia.id]);

  useEffect(() => { void cargar(); }, [cargar, versionDatos]);

  const cargarOpciones = useCallback(async () => {
    const r = await opcionesPanelSeguimiento(incidencia.id);
    if (r.ok) setOpciones(r.datos);
  }, [incidencia.id]);

  useEffect(() => { void cargarOpciones(); }, [cargarOpciones, versionDatos]);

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
    // Solo se envían los campos que siguen vacíos: lo ya registrado no se modifica.
    const noSiniestro = capturarAseguradora && !datos.noSiniestro ? String(f.get('noSiniestro') ?? '').trim() : '';
    const ajustador = capturarAseguradora && !datos.ajustador ? String(f.get('ajustador') ?? '').trim() : '';
    setErrorAlta(null);
    iniciar(async () => {
      const r = await nuevoSeguimiento({
        idIncidencia: incidencia.id,
        siguientePaso: String(f.get('siguientePaso') ?? ''),
        // La hora límite la calcula el servidor con la regla de tiempo del tipo.
        estado: String(f.get('estado') ?? '') || null,
        noSiniestro: noSiniestro || null,
        ajustador: ajustador || null,
        atencionArea: esperaArea && f.get('atencionArea') === 'on'
      });
      if (!r.ok) { setErrorAlta(r.error); return; }
      if (noSiniestro || ajustador) {
        setAseguradora((a) => ({ noSiniestro: a.noSiniestro || noSiniestro || null, ajustador: a.ajustador || ajustador || null }));
      }
      formRef.current?.reset();
      await Promise.all([cargar(), cargarOpciones()]);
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
          <Resumen incidencia={incidencia} estadoOperativo={opciones?.estadoActual ?? null} finalizada={finalizada} />
          <CajaTiempoArea incidencia={transferencia} className="mt-3" />
          {mostrarAseguradora && (
            <SiniestroAseguradora
              noSiniestro={datos.noSiniestro}
              ajustador={datos.ajustador}
              capturar={capturarAseguradora}
              idForm={idForm}
            />
          )}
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
            <form id={idForm} ref={formRef} onSubmit={registrar} className="space-y-3">
              <label className="block text-[14px] font-medium">
                Actualización / siguiente paso
                <textarea name="siguientePaso" required maxLength={2000} rows={3}
                  placeholder="Describe lo que se hizo y el siguiente paso"
                  className="mt-1 w-full resize-none rounded-lg border border-borde bg-superficie px-3 py-2 text-[15px] outline-none focus:border-marca-500" />
              </label>
              {opciones && opciones.estados.length > 0 && (
                <label className="block text-[14px] font-medium">
                  Estado
                  <select name="estado" defaultValue="" key={opciones.estadoActual ?? ''}
                    className="mt-1 h-10 w-full rounded-lg border border-borde bg-superficie px-3 text-[15px] outline-none focus:border-marca-500">
                    <option value="">{opciones.estadoActual ? `Sin cambio (${opciones.estadoActual})` : 'Sin cambio'}</option>
                    {opciones.estados.map((e) => <option key={e} value={e}>{e}</option>)}
                  </select>
                </label>
              )}
              {esperaArea && (
                <label className="flex items-start gap-2.5 rounded-lg border border-borde bg-superficie px-3 py-2.5 text-[14px]">
                  <input type="checkbox" name="atencionArea" className="mt-0.5 size-4 shrink-0 accent-[var(--color-marca-500)]" />
                  <span>
                    <span className="font-semibold">El área {transferencia.areaEscalamiento} ya atendió</span>
                    <span className="block text-[12.5px] text-tinta-suave">
                      Detiene el cronómetro del área y guarda su tiempo de respuesta. Cerrar la incidencia también lo detiene.
                    </span>
                  </span>
                </label>
              )}
              {finalizada ? (
                <p className="flex items-center gap-1.5 text-[13px] text-tinta-suave">
                  <CircleCheck className="size-3.5 shrink-0 text-exito-texto" aria-hidden />
                  {TEXTO_SEGUIMIENTO_FINALIZADO}: no se programa próximo seguimiento. Elegir otro estado la reabre.
                </p>
              ) : (
              <p className="flex items-center gap-1.5 text-[13px] text-tinta-suave">
                <CalendarClock className="size-3.5 shrink-0" aria-hidden />
                {opciones && esSinSeguimiento(opciones.reglaMinutos)
                  ? `${TEXTO_SOLO_REGISTRO}: este tipo de incidencia no programa próximo seguimiento ni hora límite.`
                  : opciones
                  ? `Próximo seguimiento automático: ${textoRegla(opciones.reglaMinutos)} después de registrar (regla del tipo de incidencia).`
                  : 'El próximo seguimiento se programa automáticamente según el tipo de incidencia.'}
              </p>
              )}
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
 * Recuadro "Siniestro / aseguradora" (mismo diseño que el detalle del Centro de control).
 * - Con ambos datos registrados: solo lectura.
 * - Si falta alguno y se puede capturar: el dato vacío se vuelve campo editable
 *   (asociado al formulario del pie con `form`) y se guarda con la actualización.
 *   Lo ya registrado se muestra fijo: se capturan una sola vez.
 */
function SiniestroAseguradora({ noSiniestro, ajustador, capturar, idForm }: {
  noSiniestro: string | null;
  ajustador: string | null;
  capturar: boolean;
  idForm: string;
}) {
  const campo = 'mt-0.5 h-9 w-full rounded-lg border border-borde bg-superficie px-2.5 text-[13.5px] font-medium outline-none focus:border-marca-500 focus:ring-2 focus:ring-marca-100';
  const columnas: [string, string | null, string, number, string][] = [
    ['No. de siniestro', noSiniestro, 'noSiniestro', 100, 'Ej. 0412345678'],
    ['Ajustador', ajustador, 'ajustador', 150, 'Nombre del ajustador']
  ];
  return (
    <section className="mt-3 rounded-[10px] border border-borde bg-superficie-suave px-3 py-2.5" aria-label="Siniestro y aseguradora">
      <p className="flex items-center gap-2 text-[13.5px] font-semibold">
        <FileText className="size-4 text-tinta-suave" aria-hidden />
        Siniestro / aseguradora
      </p>
      <dl className="mt-1.5 grid grid-cols-2 gap-x-3 gap-y-1 text-[12.5px]">
        {columnas.map(([etiqueta, valor, nombre, max, ejemplo]) => (
          <div key={nombre} className="min-w-0">
            <dt className="text-tinta-suave">
              {capturar && !valor ? <label htmlFor={`${idForm}-${nombre}`}>{etiqueta}</label> : etiqueta}
            </dt>
            {/* Sin truncate cuando hay campo: el overflow oculto recortaría el anillo de foco. */}
            <dd className={valor || !capturar ? 'truncate font-medium' : ''} title={valor ?? undefined}>
              {valor ?? (capturar ? (
                <input id={`${idForm}-${nombre}`} form={idForm} name={nombre} maxLength={max} autoComplete="off"
                  placeholder={ejemplo} className={campo} />
              ) : <span className="font-normal text-tinta-suave">Sin registrar</span>)}
            </dd>
          </div>
        ))}
      </dl>
      {capturar && (
        <p className="mt-2 text-[12px] text-tinta-suave">
          Se guardan al registrar la actualización y ya no podrán modificarse.
        </p>
      )}
    </section>
  );
}

/** Datos clave de la incidencia (se abre también desde Entrega de turno). */
function Resumen({ incidencia: i, estadoOperativo, finalizada }: {
  incidencia: IncidenciaCentro;
  estadoOperativo: string | null;
  finalizada: boolean;
}) {
  const alerta = finalizada ? null : alertaSeguimiento(i);
  return (
    <section aria-label="Detalle de la incidencia" className="space-y-2.5 rounded-[10px] border border-borde bg-superficie-suave px-4 py-3">
      <div className="flex flex-wrap gap-1.5">
        <Pildora tono={tonoEstado[i.estadoVisual]}>{i.estadoVisual}</Pildora>
        {estadoOperativo && estadoOperativo !== i.estadoVisual && !(finalizada && esCerrada(estadoOperativo) && i.estadoVisual === 'Cerrada') && (
          <Pildora tono="neutro">{estadoOperativo}</Pildora>
        )}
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
      {finalizada ? (
        <p className="flex items-center gap-2 rounded-lg border border-exito-borde bg-exito-fondo px-3 py-2 text-[14px] font-semibold text-exito-texto">
          <CircleCheck className="size-4 shrink-0" aria-hidden />
          {TEXTO_SEGUIMIENTO_FINALIZADO}
        </p>
      ) : i.proximoSeguimiento && !i.soloRegistro && (
        <p className="flex items-center gap-2 text-[14px]">
          <CalendarClock className="size-4 shrink-0 text-tinta-suave" aria-hidden />
          Hora límite: {fechaHoraOperacion(i.proximoSeguimiento)}
        </p>
      )}
    </section>
  );
}
