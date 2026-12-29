'use client';

import { useEffect, useId, useMemo, useRef, useState, useTransition } from 'react';
import { useRouter } from 'next/navigation';
import {
  ChevronDown, Clock, IdCard, LoaderCircle, Route, Search, Truck, UserRound, X
} from 'lucide-react';
import {
  cargarCatalogosNuevaIncidencia, registrarNuevaIncidencia
} from '@/lib/acciones/incidencias';
import {
  OPCIONES_CONTESTO, coincideOperador, normalizarBusqueda, type CatalogosNuevaIncidencia, type OpcionContesto, type OperadorIncidencia
} from '@/lib/types/bitacoras';
import { situacionesDeTipo } from '@/lib/services/catalogos-reglas';
import { formatearNombreOperador } from '@/lib/utils/nombres';
import { Combobox, type OpcionCombobox } from '@/components/comunes/Combobox';

/**
 * Formulario deslizable "Nueva incidencia" (referencia 10). Reutilizable desde
 * cualquier pantalla: recibe el operador inicial y, opcionalmente, los
 * catálogos ya cargados; si no, los pide una vez al servidor.
 */
export interface PropsPanelNuevaIncidencia {
  abierto: boolean;
  /** Operador con su unidad/viaje. null = elegir con "Cambiar". */
  operador: OperadorIncidencia | null;
  catalogos?: CatalogosNuevaIncidencia;
  onCerrar: () => void;
  onGuardada?: (r: { id: string; folio: string | null }) => void;
}

let catalogosEnCache: Promise<CatalogosNuevaIncidencia> | null = null;
function pedirCatalogos() {
  catalogosEnCache ??= cargarCatalogosNuevaIncidencia().catch((e) => {
    catalogosEnCache = null;
    throw e;
  });
  return catalogosEnCache;
}

const dos = (n: number) => String(n).padStart(2, '0');
const fechaLocal = (d = new Date()) => `${d.getFullYear()}-${dos(d.getMonth() + 1)}-${dos(d.getDate())}`;
const horaLocal = (d = new Date()) => `${dos(d.getHours())}:${dos(d.getMinutes())}`;

export function PanelNuevaIncidencia(props: PropsPanelNuevaIncidencia) {
  const { abierto, onCerrar } = props;
  const [catalogos, setCatalogos] = useState<CatalogosNuevaIncidencia | null>(props.catalogos ?? null);
  const [errorCarga, setErrorCarga] = useState<string | null>(null);
  /** Mientras guarda no se puede cerrar: se perdería el error o el aviso del viaje. */
  const [guardando, setGuardando] = useState(false);

  // Cada apertura reinicia el formulario (sin perder el contenido durante la animación de cierre).
  const [apertura, setApertura] = useState(0);
  const [abiertoPrevio, setAbiertoPrevio] = useState(abierto);
  if (abierto !== abiertoPrevio) {
    setAbiertoPrevio(abierto);
    if (abierto) setApertura((n) => n + 1);
  }

  useEffect(() => {
    if (props.catalogos) setCatalogos(props.catalogos);
  }, [props.catalogos]);

  useEffect(() => {
    if (!abierto || catalogos) return;
    let vigente = true;
    setErrorCarga(null);
    pedirCatalogos()
      .then((c) => vigente && setCatalogos(c))
      .catch(() => vigente && setErrorCarga('No se pudieron cargar los catálogos.'));
    return () => { vigente = false; };
  }, [abierto, catalogos]);

  useEffect(() => {
    if (!abierto || guardando) return;
    const alTeclear = (e: KeyboardEvent) => e.key === 'Escape' && onCerrar();
    window.addEventListener('keydown', alTeclear);
    return () => window.removeEventListener('keydown', alTeclear);
  }, [abierto, guardando, onCerrar]);

  const idTitulo = useId();

  return (
    <div className={`fixed inset-0 z-[60] ${abierto ? '' : 'pointer-events-none'}`} aria-hidden={!abierto}>
      <div
        className={`absolute inset-0 bg-tinta/20 transition-opacity duration-200 ${abierto ? 'opacity-100' : 'opacity-0'}`}
        onClick={guardando ? undefined : onCerrar}
      />
      <section
        role="dialog"
        aria-modal="true"
        aria-labelledby={idTitulo}
        inert={!abierto}
        className={`absolute inset-y-0 right-0 flex w-full max-w-[560px] flex-col bg-superficie transition-transform duration-200 ease-out ${
          abierto ? 'translate-x-0 shadow-2xl' : 'translate-x-full'
        }`}
      >
        <header className="flex items-center justify-between px-5 pb-1.5 pt-2">
          <h2 id={idTitulo} className="text-[22px] font-bold leading-tight">Nueva incidencia</h2>
          <button
            type="button"
            onClick={onCerrar}
            disabled={guardando}
            className="grid size-8 place-items-center rounded-lg bg-fondo text-tinta-suave hover:bg-borde disabled:opacity-60"
            aria-label="Cerrar"
          >
            <X className="size-5" aria-hidden />
          </button>
        </header>

        {catalogos ? (
          <Formulario key={apertura} {...props} catalogos={catalogos} activo={abierto} alGuardar={setGuardando} />
        ) : (
          <div className="grid flex-1 place-items-center px-6 text-sm text-tinta-suave">
            {errorCarga ? (
              <div className="text-center">
                <p className="text-critico-texto">{errorCarga}</p>
                <button
                  type="button"
                  className="mt-3 font-semibold text-marca-500"
                  onClick={() => { setErrorCarga(null); setCatalogos(null); pedirCatalogos().then(setCatalogos).catch(() => setErrorCarga('No se pudieron cargar los catálogos.')); }}
                >
                  Reintentar
                </button>
              </div>
            ) : (
              <span className="flex items-center gap-2"><LoaderCircle className="size-4 animate-spin" aria-hidden /> Cargando catálogos…</span>
            )}
          </div>
        )}
      </section>
    </div>
  );
}

/** Sin altura: en el textarea, una altura con !important anularía el arrastre para agrandarlo. */
const claseCampoBase =
  'w-full rounded-lg border border-borde bg-superficie-suave px-2.5 text-[13.5px] text-tinta outline-none transition focus:border-marca-500 focus:bg-superficie focus:ring-2 focus:ring-marca-100 disabled:opacity-60';
/** En pantallas bajas (laptop 1366×768) los campos se reducen un poco más para que todo quepa sin scroll. */
const claseCampo = `h-9 [@media(max-height:720px)]:h-8 ${claseCampoBase}`;

/** "Reportado por" = Operador: el propio operador está llamando (no aplica ¿Op Contestó?). */
const esOperador = (v: string) => v.normalize('NFD').replace(/[\u0300-\u036f]/g, '').trim().toUpperCase() === 'OPERADOR';

function ErrorCampo({ id, children }: { id: string; children: React.ReactNode }) {
  return <p id={id} className="mt-0.5 text-[11px] font-medium leading-tight text-critico-texto">{children}</p>;
}

function Etiqueta({ htmlFor, children, requerido }: { htmlFor?: string; children: React.ReactNode; requerido?: boolean }) {
  return (
    <label htmlFor={htmlFor} className="mb-0.5 block text-[13px] font-semibold leading-4 text-tinta">
      {children}
      {requerido && <span className="ml-0.5 text-critico-texto" aria-hidden> *</span>}
    </label>
  );
}

function Formulario({
  operador: operadorInicial, catalogos, activo, alGuardar, onCerrar, onGuardada
}: PropsPanelNuevaIncidencia & { catalogos: CatalogosNuevaIncidencia; activo: boolean; alGuardar: (guardando: boolean) => void }) {
  const router = useRouter();
  const ids = useId();
  const [operador, setOperador] = useState<OperadorIncidencia | null>(operadorInicial);
  const [cambiando, setCambiando] = useState(!operadorInicial);
  const [busqueda, setBusqueda] = useState('');

  const [tipo, setTipo] = useState('');
  const [situacion, setSituacion] = useState('');
  const [fecha, setFecha] = useState(fechaLocal);
  const [hora, setHora] = useState(horaLocal);
  const [ubicacion, setUbicacion] = useState('');
  const [contesto, setContesto] = useState<OpcionContesto | null>(null);
  const [reporta, setReporta] = useState(() =>
    catalogos.reporta.find(esOperador) ?? (catalogos.reporta[0] ?? ''));
  const [reportaNombre, setReportaNombre] = useState('');
  const [comentarios, setComentarios] = useState('');
  const [unidad, setUnidad] = useState(operadorInicial?.unidad ?? '');
  const [remolque1, setRemolque1] = useState(operadorInicial?.remolque1 ?? '');
  const [remolque2, setRemolque2] = useState(operadorInicial?.remolque2 ?? '');
  const [coordenadas, setCoordenadas] = useState('');
  const [origen, setOrigen] = useState('');
  const [destino, setDestino] = useState('');

  const [error, setError] = useState<string | null>(null);
  /** Ya se guardó, pero con un aviso: el panel sigue abierto y no permite guardar de nuevo. */
  const [guardada, setGuardada] = useState(false);
  const [intento, setIntento] = useState(false);
  const [masDatos, setMasDatos] = useState(false);
  const [enviando, iniciar] = useTransition();
  // ¿Op Contestó? solo aplica cuando reporta alguien distinto al operador.
  const aplicaContesto = !!reporta && !esOperador(reporta);
  const primerCampo = useRef<HTMLSelectElement>(null);
  const campoBusqueda = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (!activo) return;
    const t = setTimeout(() => (cambiando ? campoBusqueda.current : primerCampo.current)?.focus(), 320);
    return () => clearTimeout(t);
  }, [activo, cambiando]);

  const candidatos = useMemo(() => {
    const q = normalizarBusqueda(busqueda);
    return catalogos.operadores.filter((o) => coincideOperador(o, q)).slice(0, 8);
  }, [busqueda, catalogos.operadores]);

  // Opciones de los buscadores (número económico + placas), calculadas una sola vez por catálogo.
  const opcionesRemolque = useMemo<OpcionCombobox[]>(
    () => catalogos.remolques.map((r) => ({ valor: r.eco, texto: r.eco, detalle: [r.tipo, r.placas].filter(Boolean).join(' · ') || null })),
    [catalogos.remolques]
  );
  const opcionesUnidad = useMemo<OpcionCombobox[]>(
    () => catalogos.unidades.map((u) => ({ valor: u.eco, texto: u.eco, detalle: [u.marca, u.placas].filter(Boolean).join(' · ') || null })),
    [catalogos.unidades]
  );
  // Conserva valores precargados que no estén en los catálogos de UNIDADES / REMOLQUES.
  const conPrecargado = (lista: OpcionCombobox[], ...valores: string[]) => {
    const extra = valores.filter((v) => v && !lista.some((o) => o.valor === v));
    return extra.length ? [...extra.map((v) => ({ valor: v, texto: v })), ...lista] : lista;
  };
  const unidades = useMemo(() => conPrecargado(opcionesUnidad, unidad), [opcionesUnidad, unidad]);
  const remolques = useMemo(() => conPrecargado(opcionesRemolque, remolque1, remolque2), [opcionesRemolque, remolque1, remolque2]);

  // Vacío = el tipo elegido no pide situación y el campo no se muestra.
  const situaciones = situacionesDeTipo(catalogos.situaciones, catalogos.tipos.find((t) => t.descripcion === tipo)?.codigo);

  // Campos obligatorios: tipo, situación (si aplica), fecha y hora, ubicación, unidad, reportado por y comentarios.
  const faltantes = {
    tipo: !tipo,
    situacion: situaciones.length > 0 && !situacion,
    fecha: !fecha || !hora,
    ubicacion: !ubicacion.trim(),
    unidad: !unidad,
    reporta: !reporta && catalogos.reporta.length > 0,
    comentarios: !comentarios.trim()
  };
  const err = (k: keyof typeof faltantes) => intento && faltantes[k];

  /**
   * Si el operador no tiene unidad o remolque asignado, los selectores se
   * muestran a la vista; si ya los tiene, quedan en el desplegable "Más datos".
   * Se evalúa con lo asignado al operador (no con lo que se va eligiendo), para
   * que el bloque no se oculte mientras el monitorista captura.
   * Remolque 2 es opcional (unidades sencillas), por eso no cuenta como faltante.
   */
  const faltanDatosUnidad = !operador?.unidad || !operador?.remolque1;


  function elegirOperador(o: OperadorIncidencia) {
    setOperador(o);
    setUnidad(o.unidad ?? '');
    setRemolque1(o.remolque1 ?? '');
    setRemolque2(o.remolque2 ?? '');
    setCambiando(false);
    setBusqueda('');
  }

  function guardar(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setIntento(true);
    if (!operador) return setError('Selecciona un operador.');
    const nombres: Record<keyof typeof faltantes, string> = {
      tipo: 'Tipo de incidencia', situacion: 'Situación', fecha: 'Fecha y hora', ubicacion: 'Ubicación', unidad: 'Unidad',
      reporta: 'Reportado por', comentarios: 'Comentarios'
    };
    const pendientes = (Object.keys(faltantes) as (keyof typeof faltantes)[]).filter((k) => faltantes[k]);
    if (pendientes.length) {
      // La unidad puede estar dentro de "Más datos": se despliega para mostrar el error.
      if (faltantes.unidad) setMasDatos(true);
      return setError(`Completa los campos obligatorios: ${pendientes.map((k) => nombres[k]).join(', ')}.`);
    }
    if (!origen.trim() !== !destino.trim()) return setError('Captura Origen y Destino, o deja ambos vacíos.');

    alGuardar(true);
    iniciar(async () => {
      const r = await registrarNuevaIncidencia({
        noEmpleado: operador.noEmpleado,
        unidad: unidad || null,
        viajeCodigo: operador.viaje,
        tipo,
        situacion: situacion || null,
        fecha,
        hora,
        ubicacion: ubicacion.trim() || null,
        contesto: aplicaContesto ? contesto : null,
        reporta: reporta || null,
        reportaNombre: aplicaContesto ? reportaNombre.trim() || null : null,
        comentarios: comentarios || null,
        remolque1: remolque1 || null,
        remolque2: remolque2 || null,
        coordenadas: coordenadas || null,
        origen: origen || null,
        destino: destino || null
      }).finally(() => alGuardar(false));
      if (!r.ok) return setError(r.error);
      router.refresh();
      onGuardada?.({ id: r.id, folio: r.folio });
      if (r.aviso) {
        setGuardada(true);
        return setError(`La incidencia ${r.folio ?? ''} sí se guardó, pero ${r.aviso}`);
      }
      onCerrar();
    });
  }

  // Función de render (no componente) para no remontar los selectores en cada render.
  const camposUnidadRemolques = () => (
    <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-3">
      <div>
        <Etiqueta htmlFor={`${ids}-unidad`} requerido>Unidad (tracto)</Etiqueta>
        <Combobox
          id={`${ids}-unidad`}
          valor={unidad}
          alCambiar={setUnidad}
          opciones={unidades}
          placeholder="No. económico o placas"
          invalido={err('unidad')}
          describedBy={err('unidad') ? `${ids}-unidad-error` : undefined}
          claseEntrada={claseCampo}
        />
        {err('unidad') && <ErrorCampo id={`${ids}-unidad-error`}>Selecciona la unidad.</ErrorCampo>}
      </div>
      {([
        ['Remolque 1', remolque1, setRemolque1],
        ['Remolque 2', remolque2, setRemolque2]
      ] as const).map(([nombre, valor, cambiar]) => (
        <div key={nombre}>
          <Etiqueta htmlFor={`${ids}-${nombre}`}>{nombre}</Etiqueta>
          <Combobox
            id={`${ids}-${nombre}`}
            valor={valor}
            alCambiar={cambiar}
            opciones={remolques}
            textoVacio="Sin remolque"
            placeholder="Sin remolque"
            claseEntrada={claseCampo}
          />
        </div>
      ))}
    </div>
  );

  return (
    <form onSubmit={guardar} className="min-h-0 flex-1 overflow-y-auto" noValidate>
      <div className="space-y-1.5 px-5">
        {/* Encabezado: operador, unidad, viaje y "Cambiar" */}
        <div className="rounded-tarjeta border border-marca-100 bg-marca-50/70 px-3 py-1.5">
          <div className="flex items-start gap-2">
            <UserRound className="mt-0.5 size-5 shrink-0 text-tinta-suave" aria-hidden />
            <div className="min-w-0 flex-1">
              {operador ? (
                <>
                  <p className="truncate text-base font-bold leading-6">{formatearNombreOperador(operador.nombre) ?? 'Sin nombre'}</p>
                  <div className="mt-1 flex flex-wrap gap-1.5 text-xs">
                    <span className="inline-flex items-center gap-1 rounded-full border border-borde bg-superficie px-2 py-0.5">
                      <IdCard className="size-3.5 text-tinta-suave" aria-hidden /> No. Empleado {operador.etiqueta}
                    </span>
                    <span className="inline-flex items-center gap-1 rounded-full border border-borde bg-superficie px-2 py-0.5">
                      <Truck className="size-3.5 text-tinta-suave" aria-hidden /> Unidad {operador.unidad ?? 'sin asignar'}
                    </span>
                    <span className="inline-flex items-center gap-1 rounded-full border border-borde bg-superficie px-2 py-0.5">
                      <Route className="size-3.5 text-tinta-suave" aria-hidden /> Viaje {operador.viaje ?? 'sin viaje'}
                    </span>
                  </div>
                </>
              ) : (
                <p className="py-1 text-base font-semibold text-tinta-suave">Selecciona un operador</p>
              )}
            </div>
            {operador && (
              <button
                type="button"
                onClick={() => setCambiando((v) => !v)}
                className="self-center border-l border-marca-100 pl-3 text-[13.5px] font-semibold text-marca-500 hover:text-marca-700"
                aria-expanded={cambiando}
              >
                {cambiando ? 'Cancelar' : 'Cambiar'}
              </button>
            )}
          </div>

          {cambiando && (
            <div className="mt-2">
              <div className="relative">
                <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-tinta-suave" aria-hidden />
                <input
                  ref={campoBusqueda}
                  value={busqueda}
                  onChange={(e) => setBusqueda(e.target.value)}
                  placeholder="Nombre, número de empleado, unidad o viaje"
                  aria-label="Buscar operador"
                  className={`${claseCampo} bg-superficie pl-9`}
                />
              </div>
              <ul className="mt-2 max-h-64 overflow-y-auto rounded-lg border border-borde bg-superficie" role="listbox" aria-label="Operadores">
                {candidatos.length ? candidatos.map((o) => (
                  <li key={o.noEmpleado}>
                    <button
                      type="button"
                      role="option"
                      aria-selected={o.noEmpleado === operador?.noEmpleado}
                      onClick={() => elegirOperador(o)}
                      className="flex w-full items-center justify-between gap-3 px-3 py-2 text-left text-sm hover:bg-marca-50"
                    >
                      <span className="w-[76px] shrink-0 text-xs font-semibold tabular-nums text-tinta-suave">{o.etiqueta}</span>
                      <span className="min-w-0 flex-1 truncate font-semibold">{formatearNombreOperador(o.nombre) ?? 'Sin nombre'}</span>
                      <span className="shrink-0 text-xs text-tinta-suave">{[o.unidad, o.viaje].filter(Boolean).join(' · ')}</span>
                    </button>
                  </li>
                )) : <li className="px-3 py-2 text-sm text-tinta-suave">Sin coincidencias.</li>}
              </ul>
            </div>
          )}
        </div>

        {/* Tipo de incidencia */}
        <div>
          <Etiqueta htmlFor={`${ids}-tipo`} requerido>Tipo de incidencia</Etiqueta>
          <div className="relative">
            <select
              id={`${ids}-tipo`}
              ref={primerCampo}
              value={tipo}
              onChange={(e) => { setTipo(e.target.value); setSituacion(''); }}
              required
              aria-invalid={err('tipo') || undefined}
              className={`${claseCampo} appearance-none pr-10 ${err('tipo') ? '!border-critico-texto' : ''}`}
            >
              <option value="" disabled>Selecciona…</option>
              {catalogos.tipos.map((t) => (
                <option key={t.codigo || t.descripcion} value={t.descripcion}>
                  {t.descripcion}{t.critica ? ' (crítica)' : ''}
                </option>
              ))}
            </select>
            <ChevronDown className="pointer-events-none absolute right-3 top-1/2 size-5 -translate-y-1/2 text-tinta-suave" aria-hidden />
          </div>
          {!catalogos.tipos.length && (
            <p className="mt-1 text-xs text-critico-texto">El catálogo cat_tipos_incidencia está vacío.</p>
          )}
          {err('tipo') && <ErrorCampo id={`${ids}-tipo-error`}>Selecciona el tipo de incidencia.</ErrorCampo>}
        </div>

        {/* Situación: solo si el tipo tiene situaciones activas en Administrar */}
        {situaciones.length > 0 && (
          <div>
            <Etiqueta htmlFor={`${ids}-situacion`} requerido>Situación</Etiqueta>
            <div className="relative">
              <select
                id={`${ids}-situacion`}
                value={situacion}
                onChange={(e) => setSituacion(e.target.value)}
                required
                aria-invalid={err('situacion') || undefined}
                aria-describedby={err('situacion') ? `${ids}-situacion-error` : undefined}
                className={`${claseCampo} appearance-none pr-10 ${err('situacion') ? '!border-critico-texto' : ''}`}
              >
                <option value="" disabled>Selecciona…</option>
                {situaciones.map((s) => <option key={s} value={s}>{s}</option>)}
              </select>
              <ChevronDown className="pointer-events-none absolute right-3 top-1/2 size-5 -translate-y-1/2 text-tinta-suave" aria-hidden />
            </div>
            {err('situacion') && <ErrorCampo id={`${ids}-situacion-error`}>Selecciona la situación.</ErrorCampo>}
          </div>
        )}

        {/* Fecha y hora */}
        <fieldset>
          <legend className="mb-0.5 text-[13px] font-semibold leading-4">Fecha y hora<span className="ml-0.5 text-critico-texto" aria-hidden> *</span></legend>
          <div className="flex gap-2.5">
            <input
              type="date"
              aria-label="Fecha"
              value={fecha}
              max={fechaLocal()}
              onChange={(e) => setFecha(e.target.value)}
              required
              aria-invalid={(err('fecha') && !fecha) || undefined}
              className={`${claseCampo} flex-[1.3] ${err('fecha') && !fecha ? '!border-critico-texto' : ''}`}
            />
            <input
              type="time"
              aria-label="Hora"
              value={hora}
              onChange={(e) => setHora(e.target.value)}
              required
              aria-invalid={(err('fecha') && !hora) || undefined}
              className={`${claseCampo} flex-1 ${err('fecha') && !hora ? '!border-critico-texto' : ''}`}
            />
            <button
              type="button"
              onClick={() => { setFecha(fechaLocal()); setHora(horaLocal()); }}
              className="inline-flex h-9 [@media(max-height:720px)]:h-8 shrink-0 items-center gap-1.5 rounded-lg border border-borde bg-superficie px-3 text-[13.5px] font-semibold text-marca-500 hover:bg-marca-50"
            >
              <Clock className="size-4" aria-hidden /> Ahora
            </button>
          </div>
          {err('fecha') && <ErrorCampo id={`${ids}-fecha-error`}>Indica la fecha y la hora.</ErrorCampo>}
        </fieldset>

        {/* Unidad y remolques a la vista cuando el operador no los tiene asignados */}
        {operador && faltanDatosUnidad && (
          <div>
            {camposUnidadRemolques()}
            <p className="mt-0.5 text-[11px] leading-tight text-tinta-suave">
              El operador no tiene unidad o remolque asignado; selecciónalos para esta incidencia.
            </p>
          </div>
        )}

        {/* Más datos: unidad y remolques (ya asignados; se pueden modificar) */}
        {operador && !faltanDatosUnidad && (
          <details
            open={masDatos}
            onToggle={(e) => setMasDatos(e.currentTarget.open)}
            className={`group rounded-lg border bg-superficie-suave ${err('unidad') ? 'border-critico-texto' : 'border-borde'}`}
          >
            <summary className="flex cursor-pointer list-none items-center justify-between px-3 py-2 text-[13.5px] font-medium [&::-webkit-details-marker]:hidden">
              Más datos: unidad y remolques{unidad ? ` · ${unidad}` : ''}
              <ChevronDown className="size-5 text-tinta-suave transition-transform group-open:rotate-180" aria-hidden />
            </summary>
            <div className="border-t border-borde bg-superficie px-3 py-2">
              {camposUnidadRemolques()}
            </div>
          </details>
        )}

        {/* Ubicación + Coordenadas */}
        <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-[1.4fr_1fr]">
          <div>
            <Etiqueta htmlFor={`${ids}-ubic`} requerido>Ubicación</Etiqueta>
            <input
              id={`${ids}-ubic`}
              value={ubicacion}
              onChange={(e) => setUbicacion(e.target.value)}
              maxLength={200}
              required
              aria-invalid={err('ubicacion') || undefined}
              placeholder="Km, tramo, ciudad o referencia"
              className={`${claseCampo} ${err('ubicacion') ? '!border-critico-texto' : ''}`}
            />
            {err('ubicacion') && <ErrorCampo id={`${ids}-ubic-error`}>Indica la ubicación.</ErrorCampo>}
          </div>
          <div>
            <Etiqueta htmlFor={`${ids}-coords`}>Coordenadas</Etiqueta>
            <input
              id={`${ids}-coords`}
              value={coordenadas}
              onChange={(e) => setCoordenadas(e.target.value)}
              placeholder="19.432608, -99.133209"
              maxLength={60}
              inputMode="decimal"
              className={claseCampo}
            />
          </div>
        </div>

        {/* Origen + Destino (opcionales, juntos): abren un viaje nuevo del operador */}
        <div className="grid grid-cols-2 gap-2.5">
          {([
            ['Origen', origen, setOrigen],
            ['Destino', destino, setDestino]
          ] as const).map(([nombre, valor, cambiar]) => (
            <div key={nombre}>
              <Etiqueta htmlFor={`${ids}-${nombre}`}>{nombre}</Etiqueta>
              <input
                id={`${ids}-${nombre}`}
                value={valor}
                onChange={(e) => cambiar(e.target.value)}
                maxLength={120}
                placeholder="Opcional"
                className={claseCampo}
              />
            </div>
          ))}
        </div>

        {/* ¿Contestó? + Reportado por */}
        <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-[1.25fr_1fr]">
          <div>
            <p id={`${ids}-contesto`} className={`mb-0.5 truncate text-[13px] font-semibold leading-4 ${aplicaContesto ? '' : 'text-tinta-suave'}`}>
              ¿Op Contestó?
              {!aplicaContesto && <span id={`${ids}-contesto-ayuda`} className="text-[11px] font-normal"> No aplica: reporta el operador</span>}
            </p>
            <div
              role="radiogroup"
              aria-labelledby={`${ids}-contesto`}
              aria-disabled={!aplicaContesto}
              aria-describedby={aplicaContesto ? undefined : `${ids}-contesto-ayuda`}
              className={`flex h-9 [@media(max-height:720px)]:h-8 overflow-hidden rounded-lg border border-borde ${aplicaContesto ? 'bg-superficie' : 'bg-superficie-suave opacity-60'}`}
            >
              {OPCIONES_CONTESTO.map((op, i) => {
                const sel = aplicaContesto && contesto === op;
                return (
                  <button
                    key={op}
                    type="button"
                    role="radio"
                    aria-checked={sel}
                    disabled={!aplicaContesto}
                    onClick={() => setContesto(sel ? null : op)}
                    className={`flex-1 whitespace-nowrap px-2 text-[13.5px] transition-colors disabled:cursor-not-allowed ${i ? 'border-l border-borde' : ''} ${
                      sel ? 'bg-marca-500 font-semibold text-white' : aplicaContesto ? 'text-tinta hover:bg-fondo' : 'text-tinta-suave'
                    }`}
                  >
                    {op}
                  </button>
                );
              })}
            </div>
          </div>
          <div>
            <Etiqueta htmlFor={`${ids}-reporta`} requerido>Reportado por</Etiqueta>
            <div className="relative">
              <select
                id={`${ids}-reporta`}
                value={reporta}
                onChange={(e) => { setReporta(e.target.value); if (esOperador(e.target.value)) setContesto(null); }}
                required
                aria-invalid={err('reporta') || undefined}
                className={`${claseCampo} appearance-none pr-10 ${err('reporta') ? '!border-critico-texto' : ''}`}
              >
                <option value="" disabled>Selecciona…</option>
                {catalogos.reporta.map((r) => <option key={r} value={r}>{r}</option>)}
              </select>
              <ChevronDown className="pointer-events-none absolute right-3 top-1/2 size-5 -translate-y-1/2 text-tinta-suave" aria-hidden />
            </div>
            {err('reporta') && <ErrorCampo id={`${ids}-reporta-error`}>Indica quién reporta.</ErrorCampo>}
          </div>
        </div>

        {/* Si reporta el operador, su nombre ya está en la incidencia. */}
        {aplicaContesto && (
          <div>
            <Etiqueta htmlFor={`${ids}-reporta-nombre`}>Nombre de quien reporta</Etiqueta>
            <input
              id={`${ids}-reporta-nombre`}
              value={reportaNombre}
              onChange={(e) => setReportaNombre(e.target.value)}
              maxLength={120}
              autoComplete="off"
              placeholder="Opcional"
              className={claseCampo}
            />
          </div>
        )}

        {/* Comentarios */}
        <div>
          <Etiqueta htmlFor={`${ids}-coment`} requerido>Comentarios</Etiqueta>
          <textarea
            id={`${ids}-coment`}
            value={comentarios}
            onChange={(e) => setComentarios(e.target.value)}
            maxLength={2000}
            rows={3}
            required
            aria-invalid={err('comentarios') || undefined}
            placeholder="Describe lo ocurrido"
            className={`${claseCampoBase} block min-h-[50px] resize-y py-1.5 leading-snug ${err('comentarios') ? '!border-critico-texto' : ''}`}
          />
          {err('comentarios') && <ErrorCampo id={`${ids}-coment-error`}>Describe lo ocurrido.</ErrorCampo>}
        </div>
      </div>

      {error && (
        <p role="alert" className="mx-5 mt-2 rounded-lg border border-critico-borde bg-critico-fondo px-3 py-1.5 text-[13px] text-critico-texto">
          {error}
        </p>
      )}

      <footer className="mt-4 flex items-center gap-3 border-t border-borde px-5 py-2">
        <p className="mr-auto text-xs text-tinta-suave">Se reflejará en la bitácora y en Incidencias.</p>
        <button
          type="button"
          onClick={onCerrar}
          disabled={enviando}
          className="h-9 shrink-0 rounded-lg border border-borde bg-superficie px-4 text-[13.5px] font-semibold hover:bg-fondo disabled:opacity-60"
        >
          {guardada ? 'Cerrar' : 'Cancelar'}
        </button>
        <button
          type="submit"
          disabled={enviando || guardada || !operador}
          className="inline-flex h-9 shrink-0 items-center gap-2 whitespace-nowrap rounded-lg bg-marca-500 px-4 text-[13.5px] font-semibold text-white hover:bg-marca-600 disabled:opacity-60"
        >
          {enviando && <LoaderCircle className="size-4 animate-spin" aria-hidden />}
          Guardar incidencia
        </button>
      </footer>
    </form>
  );
}
