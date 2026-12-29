'use client';

import { useRouter } from 'next/navigation';
import { useCallback, useEffect, useId, useRef, useState, useTransition } from 'react';
import { createPortal } from 'react-dom';
import { CalendarClock, CircleCheck, FileText, LoaderCircle, Lock, Settings, TriangleAlert, User, X } from 'lucide-react';
import { historialSeguimientos, nuevoSeguimiento, opcionesPanelSeguimiento } from '@/app/(app)/acciones';
import { TEXTO_SOLO_REGISTRO, esSinSeguimiento, textoRegla } from '@/lib/services/catalogos-reglas';
import { fechaHoraOperacion } from '@/lib/utils/formato';
import { TEXTO_SEGUIMIENTO_FINALIZADO, alertaSeguimiento, esCerrada } from '@/lib/services/reglas';
import type { Seguimiento } from '@/lib/types/dominio';
import { Pildora, tonoAlerta, tonoEstado, tonoPrioridad } from './Pildoras';
import {
  OPCIONES_GENERO_COSTO, OPCIONES_RESPONSABILIDAD, faltanDatosAseguradora, faltantesCierreAseguradora, involucraAseguradora,
  opcionDe, type IncidenciaCentro
} from './tipos';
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
  // Cerrada o sin permiso: el panel queda en solo lectura (sin campos de captura).
  const captura = puedeEditar && !finalizada;
  // Captura solo si aplica aseguradora, falta algún dato y el perfil puede editar.
  const capturarAseguradora = captura && faltanDatosAseguradora(datos);
  const mostrarAseguradora = involucraAseguradora(datos);
  // Campos controlados del formulario (candados de obligatoriedad y de cierre).
  const [paso, setPaso] = useState('');
  const [estado, setEstado] = useState('');
  const [capturaSiniestro, setCapturaSiniestro] = useState({ noSiniestro: '', ajustador: '' });
  const [responsabilidad, setResponsabilidad] = useState<string>(() => opcionDe(OPCIONES_RESPONSABILIDAD, incidencia.responsabilidad) ?? '');
  const [generoCosto, setGeneroCosto] = useState<string>(() => opcionDe(OPCIONES_GENERO_COSTO, incidencia.generoCosto) ?? '');
  const [intento, setIntento] = useState(false);
  const exigeEstado = !!opciones && opciones.estados.length > 0;
  const faltaPaso = !paso.trim();
  const faltaEstado = exigeEstado && !estado;
  const faltantesCierre = esCerrada(estado) ? faltantesCierreAseguradora({
    tipo: incidencia.tipo,
    noSiniestro: datos.noSiniestro ?? (capturaSiniestro.noSiniestro.trim() || null),
    ajustador: datos.ajustador ?? (capturaSiniestro.ajustador.trim() || null),
    responsabilidad: responsabilidad || null,
    generoCosto: generoCosto || null
  }) : [];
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
    setIntento(true);
    setErrorAlta(null);
    // Candados: actualización y estado obligatorios; cierre de aseguradora con datos completos.
    if (faltaPaso || faltaEstado) {
      setErrorAlta(`Completa los campos obligatorios: ${[faltaPaso && 'Actualización / siguiente paso', faltaEstado && 'Estado'].filter(Boolean).join(' y ')}.`);
      return;
    }
    if (faltantesCierre.length) {
      setErrorAlta(`No se puede cerrar la incidencia: falta ${faltantesCierre.join(', ')}.`);
      return;
    }
    // Solo se envían los campos que siguen vacíos: lo ya registrado no se modifica.
    const noSiniestro = capturarAseguradora && !datos.noSiniestro ? capturaSiniestro.noSiniestro.trim() : '';
    const ajustador = capturarAseguradora && !datos.ajustador ? capturaSiniestro.ajustador.trim() : '';
    iniciar(async () => {
      const r = await nuevoSeguimiento({
        idIncidencia: incidencia.id,
        siguientePaso: paso,
        // La hora límite la calcula el servidor con la regla de tiempo del tipo.
        estado: estado || null,
        noSiniestro: noSiniestro || null,
        ajustador: ajustador || null,
        responsabilidad: mostrarAseguradora ? responsabilidad || null : null,
        generoCosto: mostrarAseguradora ? generoCosto || null : null,
        atencionArea: esperaArea && f.get('atencionArea') === 'on'
      });
      if (!r.ok) { setErrorAlta(r.error); return; }
      if (noSiniestro || ajustador) {
        setAseguradora((a) => ({ noSiniestro: a.noSiniestro || noSiniestro || null, ajustador: a.ajustador || ajustador || null }));
      }
      formRef.current?.reset();
      setPaso('');
      setEstado('');
      setIntento(false);
      setCapturaSiniestro({ noSiniestro: '', ajustador: '' });
      await Promise.all([cargar(), cargarOpciones()]);
      router.refresh();
    });
  }

  return createPortal(
    <div className="fixed inset-0 z-50 flex justify-end">
      <div className="absolute inset-0 animate-aparecer bg-tinta/40" onClick={alCerrar} aria-hidden />
      <div
        ref={dialogoRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby="titulo-seguimiento"
        tabIndex={-1}
        className="relative flex h-full w-full max-w-[460px] animate-deslizar flex-col bg-superficie shadow-2xl outline-none"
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
              captura={capturaSiniestro}
              alCapturar={(c) => setCapturaSiniestro((x) => ({ ...x, ...c }))}
              editarClasificacion={captura}
              responsabilidad={responsabilidad}
              generoCosto={generoCosto}
              responsabilidadGuardada={incidencia.responsabilidad}
              generoCostoGuardado={incidencia.generoCosto}
              alResponsabilidad={setResponsabilidad}
              alGeneroCosto={setGeneroCosto}
              resaltarFaltantes={faltantesCierre}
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
          {!puedeEditar ? (
            <p className="text-sm text-tinta-suave">Tu perfil es de solo lectura: no puedes registrar seguimientos.</p>
          ) : finalizada ? (
            <p className="flex items-center gap-2 text-sm text-tinta-suave">
              <Lock className="size-4 shrink-0" aria-hidden />
              Incidencia cerrada: el historial queda en modo solo lectura.
            </p>
          ) : (
            <form id={idForm} ref={formRef} onSubmit={registrar} noValidate className="space-y-3">
              <label className="block text-[14px] font-medium">
                Actualización / siguiente paso<span className="ml-0.5 text-critico-texto" aria-hidden> *</span>
                <textarea name="siguientePaso" required maxLength={2000} rows={3} value={paso}
                  onChange={(e) => setPaso(e.target.value)}
                  aria-invalid={intento && faltaPaso || undefined}
                  placeholder="Describe lo que se hizo y el siguiente paso"
                  className={`mt-1 w-full resize-none rounded-lg border bg-superficie px-3 py-2 text-[15px] outline-none focus:border-marca-500 ${
                    intento && faltaPaso ? 'border-critico-texto' : 'border-borde'
                  }`} />
                {intento && faltaPaso && <span className="mt-0.5 block text-[12.5px] text-critico-texto">Escribe la actualización.</span>}
              </label>
              {opciones && opciones.estados.length > 0 && (
                <label className="block text-[14px] font-medium">
                  Estado<span className="ml-0.5 text-critico-texto" aria-hidden> *</span>
                  <select name="estado" value={estado} onChange={(e) => setEstado(e.target.value)} required
                    aria-invalid={intento && faltaEstado || undefined}
                    className={`mt-1 h-10 w-full rounded-lg border bg-superficie px-3 text-[15px] outline-none focus:border-marca-500 ${
                      intento && faltaEstado ? 'border-critico-texto' : 'border-borde'
                    }`}>
                    <option value="" disabled>{opciones.estadoActual ? `Selecciona el estado (actual: ${opciones.estadoActual})` : 'Selecciona el estado…'}</option>
                    {opciones.estados.map((e) => <option key={e} value={e}>{e}</option>)}
                  </select>
                  {intento && faltaEstado && <span className="mt-0.5 block text-[12.5px] text-critico-texto">Selecciona el estado.</span>}
                </label>
              )}
              {faltantesCierre.length > 0 && (
                <p role="alert" className="flex items-start gap-2 rounded-lg border border-critico-borde bg-critico-fondo px-3 py-2 text-[13px] text-critico-texto">
                  <TriangleAlert className="mt-0.5 size-4 shrink-0" aria-hidden />
                  <span>
                    <span className="font-semibold">Cierre bloqueado.</span> Antes de cerrar completa en “Siniestro / aseguradora”: {faltantesCierre.join(', ')}.
                  </span>
                </p>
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
              <p className="flex items-center gap-1.5 text-[13px] text-tinta-suave">
                <CalendarClock className="size-3.5 shrink-0" aria-hidden />
                {opciones && esSinSeguimiento(opciones.reglaMinutos)
                  ? `${TEXTO_SOLO_REGISTRO}: este tipo de incidencia no programa próximo seguimiento ni hora límite.`
                  : opciones
                  ? `Próximo seguimiento automático: ${textoRegla(opciones.reglaMinutos)} después de registrar (regla de tiempo configurada).`
                  : 'El próximo seguimiento se programa automáticamente según la regla de tiempo configurada.'}
              </p>
              {errorAlta && <p role="alert" className="text-sm text-critico-texto">{errorAlta}</p>}
              <button type="submit" disabled={guardando || !opciones || faltantesCierre.length > 0}
                className="flex h-11 w-full items-center justify-center gap-2 rounded-lg bg-marca-500 font-medium text-white hover:bg-marca-600 disabled:opacity-60">
                {guardando && <LoaderCircle className="size-4 animate-spin" aria-hidden />}
                Registrar actualización
              </button>
            </form>
          )}
        </footer>
      </div>
    </div>,
    document.body
  );
}

/**
 * Recuadro "Siniestro / aseguradora" (mismo diseño que el detalle del Centro de control).
 * - No. de siniestro y Ajustador: si falta alguno y se puede capturar, el dato vacío
 *   se vuelve campo editable y se guarda con la actualización (una sola vez).
 * - Responsabilidad (Responsable / Afectado) y Generó costo (Con costo / Sin costo):
 *   selectores mientras la incidencia esté abierta; ambos son obligatorios para cerrar.
 */
function SiniestroAseguradora({
  noSiniestro, ajustador, capturar, captura, alCapturar, editarClasificacion, responsabilidad, generoCosto,
  responsabilidadGuardada, generoCostoGuardado, alResponsabilidad, alGeneroCosto, resaltarFaltantes, idForm
}: {
  noSiniestro: string | null;
  ajustador: string | null;
  capturar: boolean;
  captura: { noSiniestro: string; ajustador: string };
  alCapturar: (c: Partial<{ noSiniestro: string; ajustador: string }>) => void;
  editarClasificacion: boolean;
  responsabilidad: string;
  generoCosto: string;
  responsabilidadGuardada: string | null;
  generoCostoGuardado: string | null;
  alResponsabilidad: (v: string) => void;
  alGeneroCosto: (v: string) => void;
  resaltarFaltantes: string[];
  idForm: string;
}) {
  const campo = 'mt-0.5 h-9 w-full rounded-lg border bg-superficie px-2.5 text-[13.5px] font-medium outline-none focus:border-marca-500 focus:ring-2 focus:ring-marca-100';
  const borde = (etiqueta: string) => (resaltarFaltantes.includes(etiqueta) ? 'border-critico-texto' : 'border-borde');
  const columnas: [string, string | null, 'noSiniestro' | 'ajustador', number, string][] = [
    ['No. de siniestro', noSiniestro, 'noSiniestro', 100, 'Ej. 0412345678'],
    ['Ajustador', ajustador, 'ajustador', 150, 'Nombre del ajustador']
  ];
  const selectores: [string, string, readonly string[], string | null, (v: string) => void][] = [
    ['Responsabilidad', responsabilidad, OPCIONES_RESPONSABILIDAD, responsabilidadGuardada, alResponsabilidad],
    ['Generó costo', generoCosto, OPCIONES_GENERO_COSTO, generoCostoGuardado, alGeneroCosto]
  ];
  return (
    <section className="mt-3 rounded-[10px] border border-borde bg-superficie-suave px-3 py-2.5" aria-label="Siniestro y aseguradora">
      <p className="flex items-center gap-2 text-[13.5px] font-semibold">
        <FileText className="size-4 text-tinta-suave" aria-hidden />
        Siniestro / aseguradora
      </p>
      <dl className="mt-1.5 grid grid-cols-2 gap-x-3 gap-y-2 text-[12.5px]">
        {columnas.map(([etiqueta, valor, nombre, max, ejemplo]) => (
          <div key={nombre} className="min-w-0">
            <dt className="text-tinta-suave">
              {capturar && !valor ? <label htmlFor={`${idForm}-${nombre}`}>{etiqueta}</label> : etiqueta}
            </dt>
            {/* Sin truncate cuando hay campo: el overflow oculto recortaría el anillo de foco. */}
            <dd className={valor || !capturar ? 'truncate font-medium' : ''} title={valor ?? undefined}>
              {valor ?? (capturar ? (
                <input id={`${idForm}-${nombre}`} form={idForm} name={nombre} maxLength={max} autoComplete="off"
                  value={captura[nombre]} onChange={(e) => alCapturar({ [nombre]: e.target.value })}
                  placeholder={ejemplo} className={`${campo} ${borde(etiqueta)}`} />
              ) : <span className="font-normal text-tinta-suave">Sin registrar</span>)}
            </dd>
          </div>
        ))}
        {selectores.map(([etiqueta, valor, opciones, guardado, cambiar]) => (
          <div key={etiqueta} className="min-w-0">
            <dt className="text-tinta-suave">
              {editarClasificacion ? <label htmlFor={`${idForm}-${etiqueta}`}>{etiqueta}</label> : etiqueta}
            </dt>
            <dd className={editarClasificacion ? '' : 'truncate font-medium'}>
              {editarClasificacion ? (
                <select id={`${idForm}-${etiqueta}`} value={valor} onChange={(e) => cambiar(e.target.value)}
                  className={`${campo} ${borde(etiqueta)}`}>
                  <option value="">Selecciona…</option>
                  {opciones.map((o) => <option key={o} value={o}>{o}</option>)}
                </select>
              ) : guardado ?? <span className="font-normal text-tinta-suave">Sin registrar</span>}
            </dd>
          </div>
        ))}
      </dl>
      {(capturar || editarClasificacion) && (
        <p className="mt-2 text-[12px] text-tinta-suave">
          Se guardan al registrar la actualización{capturar ? '; el No. de siniestro y el ajustador ya no podrán modificarse' : ''}.
          Responsabilidad y Generó costo son obligatorios para cerrar la incidencia.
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
      {i.situacion && <p className="text-[14px]"><span className="text-tinta-suave">Situación: </span><span className="font-semibold">{i.situacion}</span></p>}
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
