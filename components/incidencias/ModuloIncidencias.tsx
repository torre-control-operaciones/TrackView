'use client';

import { useCallback, useDeferredValue, useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowRight, CheckCircle2, ChevronDown, Clock, MapPin, Plus, Search, Settings, TriangleAlert, Truck, User
} from 'lucide-react';
import { PanelNuevaIncidencia } from '@/components/incidencias/PanelNuevaIncidencia';
import { Pildora, tonoPrioridad } from '@/components/centro-control/Pildoras';
import { Siniestro } from '@/components/centro-control/DetalleIncidencia';
import { PanelSeguimiento } from '@/components/centro-control/PanelSeguimiento';
import { IndicadorVivo, useTiempoReal } from '@/components/tiempo-real/TiempoReal';
import { usePermisos } from '@/components/layout/SesionCliente';
import { PRIORIDADES } from '@/lib/types/operacion';
import { normalizarBusqueda, type CatalogosNuevaIncidencia } from '@/lib/types/bitacoras';
import { fechaHoraCompleta } from '@/lib/utils/formato';
import {
  ESTADOS_MODULO, estadoModulo, estadoTiempo, tonoEstadoModulo,
  type EstadoModulo, type EstadoTiempo, type IncidenciaModulo, type TipoTiempo
} from './tipos';

type Fila = IncidenciaModulo & { estado: EstadoModulo; tiempo: EstadoTiempo };

const TABLAS_TIEMPO_REAL = ['INCIDENCIAS', 'SEGUIMIENTOS'] as const;
/** Recalcula "Vence en / Vencido hace" con la hora actual. */
const TICK_RELOJ_MS = 30_000;
const POR_PAGINA = 100;
/** Máximo de incidencias vencidas listadas en "Otra alerta". */
const MAX_OTRAS_ALERTAS = 3;

/** Orden de la tabla: vencidas -> por vencer -> resto abiertas -> cerradas/canceladas. */
const PESO_TIEMPO: Record<TipoTiempo, number> = {
  vencido: 0, por_vencer: 1, en_plazo: 2, sin_limite: 2, concluido: 3, cancelado: 4
};

/* ------------------------------------------------------------------ */
/* Piezas visuales                                                     */
/* ------------------------------------------------------------------ */

const ESTILO_KPI = {
  neutro: { caja: 'border-borde bg-superficie', titulo: 'text-tinta-suave', valor: 'text-tinta' },
  critico: { caja: 'border-critico-borde bg-critico-fondo', titulo: 'text-critico-texto', valor: 'text-critico-texto' },
  alerta: { caja: 'border-[#ecd28e] bg-alerta-fondo', titulo: 'text-alerta-texto', valor: 'text-alerta-texto' }
};

function Kpi({ titulo, valor, tono }: { titulo: string; valor: number; tono: keyof typeof ESTILO_KPI }) {
  const e = ESTILO_KPI[tono];
  return (
    <div className={`rounded-[10px] border px-4 pb-3.5 pt-2.5 shadow-[0_1px_3px_rgba(6,18,36,0.06)] ${e.caja}`}>
      <p className={`text-[17px] font-semibold ${e.titulo}`}>{titulo}</p>
      <p className={`mt-1 text-[36px] font-bold leading-none tabular-nums ${e.valor}`}>{valor.toLocaleString('es-MX')}</p>
    </div>
  );
}

function Selector({ etiqueta, valor, alCambiar, opciones }: {
  etiqueta: string;
  valor: string;
  alCambiar: (v: string) => void;
  opciones: string[];
}) {
  return (
    <label className="flex items-center gap-1 whitespace-nowrap text-[13px] text-tinta-suave">
      {etiqueta}:
      <span className="relative">
        <select
          value={valor}
          onChange={(e) => alCambiar(e.target.value)}
          className="h-[34px] min-w-[70px] max-w-[170px] appearance-none [field-sizing:content] rounded-lg border border-borde bg-superficie pl-2 pr-6 text-[13px] text-tinta outline-none focus:border-marca-500 focus:ring-2 focus:ring-marca-100"
        >
          <option value="">Todos</option>
          {opciones.map((o) => <option key={o} value={o}>{o}</option>)}
        </select>
        <ChevronDown className="pointer-events-none absolute right-1.5 top-1/2 size-4 -translate-y-1/2 text-tinta" aria-hidden />
      </span>
    </label>
  );
}

const CAJA_TIEMPO: Record<TipoTiempo, { caja: string; titulo: string; pildora: string; encabezado: string }> = {
  vencido: {
    caja: 'border-critico-borde bg-critico-fondo', titulo: 'text-critico-texto',
    pildora: 'bg-critico-borde/70 text-critico-texto', encabezado: 'Seguimiento vencido'
  },
  por_vencer: {
    caja: 'border-[#efd38f] bg-alerta-fondo', titulo: 'text-alerta-texto',
    pildora: 'bg-alerta-pildora text-alerta-texto', encabezado: 'Seguimiento por vencer'
  },
  en_plazo: {
    caja: 'border-exito-borde bg-exito-fondo', titulo: 'text-exito-texto',
    pildora: 'bg-exito-pildora text-exito-texto', encabezado: 'Seguimiento en plazo'
  },
  sin_limite: {
    caja: 'border-borde bg-superficie-suave', titulo: 'text-tinta',
    pildora: 'bg-neutro-pildora text-neutro-texto', encabezado: 'Seguimiento sin fecha límite'
  },
  concluido: {
    caja: 'border-exito-borde bg-exito-fondo', titulo: 'text-exito-texto',
    pildora: 'bg-exito-pildora text-exito-texto', encabezado: 'Seguimiento concluido'
  },
  cancelado: {
    caja: 'border-borde bg-superficie-suave', titulo: 'text-tinta',
    pildora: 'bg-neutro-pildora text-neutro-texto', encabezado: 'Incidencia cancelada'
  }
};

function TiempoSeguimiento({ i }: { i: Fila }) {
  const c = CAJA_TIEMPO[i.tiempo.tipo];
  return (
    <section className={`mt-5 rounded-[10px] border px-4 pb-4 pt-3.5 ${c.caja}`} aria-label="Tiempo de seguimiento">
      <div className="flex items-start gap-3">
        <Clock className={`mt-0.5 size-7 shrink-0 ${c.titulo}`} strokeWidth={2} aria-hidden />
        <div className="min-w-0">
          <p className={`text-[20px] font-bold leading-tight xl:text-[22px] ${c.titulo}`}>{c.encabezado}</p>
          <span className={`mt-2 inline-block rounded-lg px-3 py-1 text-[17px] font-semibold ${c.pildora}`}>{i.tiempo.texto}</span>
        </div>
      </div>
      <dl className="mt-3 space-y-1 pl-1 text-[15px] text-tinta xl:pl-10">
        <div>
          <dt className="inline">Fecha y hora límite: </dt>
          <dd className="inline">{fechaHoraCompleta(i.proximoSeguimiento) ?? 'Sin definir'}</dd>
        </div>
        <div>
          <dt className="inline">Último seguimiento: </dt>
          <dd className="inline">{fechaHoraCompleta(i.ultimoSeguimientoFecha) ?? 'Sin registro'}</dd>
        </div>
      </dl>
      {i.ultimoSeguimientoTexto && (
        <p className="mt-2 line-clamp-2 pl-1 text-[13.5px] text-tinta-suave xl:pl-10" title={i.ultimoSeguimientoTexto}>
          “{i.ultimoSeguimientoTexto}”
        </p>
      )}
    </section>
  );
}

function Detalle({ i, otrasVencidas, puedeEditar, versionDatos, alElegirAlerta }: {
  i: Fila | null;
  otrasVencidas: Fila[];
  puedeEditar: boolean;
  versionDatos: number;
  alElegirAlerta: (id: string) => void;
}) {
  const [verSeguimiento, setVerSeguimiento] = useState(false);
  const cerrarSeguimiento = useCallback(() => setVerSeguimiento(false), []);

  if (!i) {
    return (
      <aside className="grid h-full min-h-[240px] place-items-center rounded-[12px] border border-borde bg-superficie p-6 text-center text-tinta-suave">
        Selecciona una incidencia para ver su detalle.
      </aside>
    );
  }

  const extra = otrasVencidas.length - MAX_OTRAS_ALERTAS;

  return (
    <aside
      aria-label="Detalle de la incidencia"
      className="flex h-full flex-col rounded-[12px] border border-borde bg-superficie px-4 pb-5 pt-5 shadow-[0_1px_4px_rgba(6,18,36,0.06)] xl:px-5"
    >
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5">
        <h2 className="text-[22px] font-bold leading-tight tracking-[-0.01em] xl:text-[25px]">
          {i.folio ?? 'Sin folio'}{i.tipo ? ` · ${i.tipo}` : ''}
        </h2>
        <Pildora tono={tonoEstadoModulo[i.estado]} className="rounded-lg px-2.5 py-1 text-[14px]">{i.estado}</Pildora>
      </div>

      <p className="mt-3 flex flex-wrap items-center gap-x-3 gap-y-1 text-[15.5px]">
        <span className="flex items-center gap-2">
          <User className="size-5 shrink-0 text-tinta-suave" strokeWidth={1.75} aria-hidden />
          <span className="sr-only">Operador: </span>{i.operador ?? 'Operador sin registrar'}
        </span>
        <span className="h-5 w-px bg-borde" aria-hidden />
        <span className="flex items-center gap-2">
          <Truck className="size-5 shrink-0 text-tinta-suave" strokeWidth={1.75} aria-hidden />
          <span className="sr-only">Unidad: </span>{i.unidad ?? 'Sin unidad'}
        </span>
        <span className="h-5 w-px bg-borde" aria-hidden />
        <span className="flex items-center gap-2">
          <MapPin className="size-5 shrink-0 text-tinta-suave" strokeWidth={1.75} aria-hidden />
          <span className="sr-only">Viaje: </span>{i.viajeCodigo ?? 'Sin viaje'}
        </span>
      </p>

      <p
        className={`mt-4 flex items-center gap-3 rounded-lg border px-4 py-2.5 text-[15.5px] ${
          i.areaEscalamiento
            ? 'border-borde bg-neutro-pildora/60'
            : 'border-critico-borde bg-critico-fondo text-critico-texto'
        }`}
      >
        <Settings className="size-5 shrink-0" strokeWidth={1.75} aria-hidden />
        {i.areaEscalamiento ? <span>Área asignada: <span className="font-medium">{i.areaEscalamiento}</span></span> : 'Sin área asignada'}
      </p>

      <TiempoSeguimiento i={i} />

      <Siniestro i={i} />

      {otrasVencidas.length > 0 && (
        <section className="mt-6" aria-label="Otras incidencias vencidas">
          <h3 className="text-[20px] font-bold">{otrasVencidas.length === 1 ? 'Otra alerta' : 'Otras alertas'}</h3>
          <ul className="mt-3 space-y-2">
            {otrasVencidas.slice(0, MAX_OTRAS_ALERTAS).map((o) => (
              <li key={o.id}>
                <button
                  type="button"
                  onClick={() => alElegirAlerta(o.id)}
                  className="flex w-full items-center gap-3 rounded-[10px] border border-critico-borde bg-critico-fondo px-4 py-3 text-left transition-colors hover:border-critico-texto/50"
                >
                  <TriangleAlert className="size-6 shrink-0 text-critico-texto" strokeWidth={1.75} aria-hidden />
                  <span className="min-w-0 flex-1 truncate text-[16px]">
                    <span className="font-bold">{o.folio ?? 'Sin folio'}</span>{o.tipo ? ` · ${o.tipo}` : ''}
                  </span>
                  <span className="shrink-0 whitespace-nowrap rounded-lg bg-critico-borde/70 px-2.5 py-1 text-[13.5px] font-medium text-critico-texto">
                    {o.tiempo.texto}
                  </span>
                </button>
              </li>
            ))}
          </ul>
          {extra > 0 && (
            <p className="mt-2 text-[13px] text-critico-texto">
              y {extra} {extra === 1 ? 'incidencia vencida más' : 'incidencias vencidas más'}
            </p>
          )}
        </section>
      )}

      <div className="mt-auto pt-8">
        <button
          type="button"
          onClick={() => setVerSeguimiento(true)}
          className="flex h-[52px] w-full items-center justify-center gap-3 rounded-lg bg-marca-500 text-[19px] font-medium text-white shadow-[0_2px_8px_rgba(0,72,240,0.3)] transition-colors hover:bg-marca-600"
        >
          Ver seguimiento
          <ArrowRight className="size-5" strokeWidth={2.25} aria-hidden />
        </button>
        <p className="mt-3 text-center text-[13px] text-tinta-suave">Consulta el historial y registra una actualización.</p>
      </div>

      {verSeguimiento && (
        <PanelSeguimiento
          incidencia={i}
          puedeEditar={puedeEditar}
          versionDatos={versionDatos}
          alCerrar={cerrarSeguimiento}
        />
      )}
    </aside>
  );
}

/* ------------------------------------------------------------------ */
/* Pantalla                                                            */
/* ------------------------------------------------------------------ */

export interface PropsModuloIncidencias {
  incidencias: IncidenciaModulo[];
  catalogos: CatalogosNuevaIncidencia;
  /** Hora del servidor al generar la página (evita diferencias de hidratación). */
  generadoEn: string;
}

export function ModuloIncidencias({ incidencias, catalogos, generadoEn }: PropsModuloIncidencias) {
  const { editar: puedeEditar } = usePermisos();
  const [ahora, setAhora] = useState(() => new Date(generadoEn));
  const [versionDatos, setVersionDatos] = useState(0);
  const conexion = useTiempoReal('incidencias', TABLAS_TIEMPO_REAL, () => setVersionDatos((v) => v + 1));

  const [busqueda, setBusqueda] = useState('');
  const [tipo, setTipo] = useState('');
  const [prioridad, setPrioridad] = useState('');
  const [estado, setEstado] = useState('');
  const [limite, setLimite] = useState(POR_PAGINA);
  const [seleccionId, setSeleccionId] = useState<string | null>(null);
  const [formAbierto, setFormAbierto] = useState(false);
  const [aviso, setAviso] = useState<string | null>(null);
  const panelRef = useRef<HTMLDivElement>(null);
  const q = normalizarBusqueda(useDeferredValue(busqueda));

  useEffect(() => {
    setAhora(new Date());
    const t = setInterval(() => setAhora(new Date()), TICK_RELOJ_MS);
    return () => clearInterval(t);
  }, [generadoEn]);

  useEffect(() => {
    if (!aviso) return;
    const t = setTimeout(() => setAviso(null), 5000);
    return () => clearTimeout(t);
  }, [aviso]);

  useEffect(() => setLimite(POR_PAGINA), [q, tipo, prioridad, estado]);

  const filas = useMemo<Fila[]>(() =>
    incidencias
      .map((i) => ({ ...i, estado: estadoModulo(i), tiempo: estadoTiempo(i, ahora) }))
      .sort((a, b) =>
        PESO_TIEMPO[a.tiempo.tipo] - PESO_TIEMPO[b.tiempo.tipo] ||
        (a.tiempo.minutos ?? Infinity) - (b.tiempo.minutos ?? Infinity)
      ),
  [incidencias, ahora]);

  // KPIs sobre las incidencias abiertas (no dependen de los filtros).
  const kpis = useMemo(() => {
    const r = { abiertas: 0, criticas: 0, sinAsignar: 0 };
    for (const i of filas) {
      if (i.estatus !== 'abierta') continue;
      r.abiertas++;
      if (i.prioridad === 'Crítica') r.criticas++;
      if (!i.areaEscalamiento) r.sinAsignar++;
    }
    return r;
  }, [filas]);

  const vencidas = useMemo(() => filas.filter((i) => i.tiempo.tipo === 'vencido'), [filas]);

  const opcionesTipo = useMemo(() => {
    const todos = new Set(catalogos.tipos.map((t) => t.descripcion));
    for (const i of incidencias) if (i.tipo) todos.add(i.tipo);
    return [...todos].sort((a, b) => a.localeCompare(b, 'es'));
  }, [catalogos.tipos, incidencias]);

  const visibles = useMemo(() => filas.filter((i) => {
    if (tipo && i.tipo !== tipo) return false;
    if (prioridad && i.prioridad !== prioridad) return false;
    if (estado && i.estado !== estado) return false;
    if (q && ![i.folio, i.operador, i.noEmpleado, i.unidad, i.tipo].some((v) => normalizarBusqueda(v).includes(q))) return false;
    return true;
  }), [filas, tipo, prioridad, estado, q]);

  const seleccion = visibles.find((i) => i.id === seleccionId) ?? visibles[0] ?? null;
  const otrasVencidas = vencidas.filter((i) => i.id !== seleccion?.id);

  function limpiarFiltros() {
    setBusqueda(''); setTipo(''); setPrioridad(''); setEstado('');
  }

  function seleccionar(id: string) {
    setSeleccionId(id);
    // En pantallas angostas el panel queda debajo de la tabla.
    if (window.matchMedia('(max-width: 1023px)').matches) {
      requestAnimationFrame(() => panelRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' }));
    }
  }

  function elegirAlerta(id: string) {
    // La incidencia vencida puede estar oculta por los filtros.
    if (!visibles.some((i) => i.id === id)) limpiarFiltros();
    setSeleccionId(id);
  }

  const cerrarFormulario = useCallback(() => setFormAbierto(false), []);

  return (
    <main className="flex min-h-[calc(100vh-3.5rem)] flex-col px-4 pb-4 pt-3 sm:px-5 lg:min-h-screen">
      {/* Encabezado */}
      <header className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <div className="flex flex-wrap items-center gap-x-4 gap-y-1">
            <h1 className="text-[30px] font-bold leading-tight tracking-[-0.01em] sm:text-[33px]">Incidencias</h1>
            <IndicadorVivo estado={conexion} />
          </div>
          <p className="text-[17px] leading-snug text-tinta-suave">Registro, atención y cierre</p>
        </div>
        {puedeEditar && (
          <button
            type="button"
            onClick={() => setFormAbierto(true)}
            className="inline-flex h-11 items-center gap-2 rounded-lg bg-marca-500 px-5 text-[17px] font-medium text-white shadow-[0_2px_8px_rgba(0,72,240,0.3)] transition-colors hover:bg-marca-600"
          >
            <Plus className="size-5" strokeWidth={2.25} aria-hidden />
            Nueva incidencia
          </button>
        )}
      </header>

      <div className="mt-4 grid flex-1 grid-cols-1 gap-3 lg:grid-cols-[minmax(0,1fr)_380px] xl:grid-cols-[minmax(0,1fr)_420px]">
        {/* Columna principal */}
        <div className="flex min-w-0 flex-col">
          {/* KPIs */}
          <section aria-label="Indicadores" className="grid grid-cols-3 gap-3">
            <Kpi titulo="Abiertas" valor={kpis.abiertas} tono="neutro" />
            <Kpi titulo="Críticas" valor={kpis.criticas} tono="critico" />
            <Kpi titulo="Sin asignar" valor={kpis.sinAsignar} tono="alerta" />
          </section>

          {/* Buscador + filtros */}
          <div className="mt-4 flex flex-wrap items-center gap-x-2.5 gap-y-2.5 xl:flex-nowrap">
            <label className="relative min-w-[160px] flex-1 basis-[200px]">
              <span className="sr-only">Buscar folio, operador o unidad</span>
              <Search className="pointer-events-none absolute left-2.5 top-1/2 size-[18px] -translate-y-1/2 text-tinta" aria-hidden />
              <input
                type="search"
                value={busqueda}
                onChange={(e) => setBusqueda(e.target.value)}
                placeholder="Buscar folio, operador o unidad"
                className="h-[38px] w-full rounded-lg border border-borde bg-superficie pl-9 pr-2 text-[13px] outline-none placeholder:text-tinta-suave focus:border-marca-500 focus:ring-2 focus:ring-marca-100"
              />
            </label>
            <Selector etiqueta="Tipo" valor={tipo} alCambiar={setTipo} opciones={opcionesTipo} />
            <Selector etiqueta="Prioridad" valor={prioridad} alCambiar={setPrioridad} opciones={PRIORIDADES} />
            <Selector etiqueta="Estado" valor={estado} alCambiar={setEstado} opciones={ESTADOS_MODULO} />
          </div>

          {/* Tabla */}
          <div className="mt-4 overflow-hidden rounded-[10px] border border-borde bg-superficie shadow-[0_1px_3px_rgba(6,18,36,0.05)]">
            <div className="overflow-x-auto">
              <table className="w-full min-w-[580px] border-collapse text-left text-[14px]">
                <thead>
                  <tr className="h-[44px] border-b border-borde bg-superficie-suave text-[13.5px] text-tinta">
                    <th scope="col" className="pl-4 pr-2 font-semibold">Folio / Tipo</th>
                    <th scope="col" className="px-2 font-semibold">Operador</th>
                    <th scope="col" className="px-2 font-semibold">Unidad</th>
                    <th scope="col" className="px-2 text-center font-semibold">Prioridad</th>
                    <th scope="col" className="pl-2 pr-4 text-center font-semibold">Estado</th>
                  </tr>
                </thead>
                <tbody>
                  {visibles.slice(0, limite).map((i) => {
                    const activa = seleccion?.id === i.id;
                    return (
                      <tr
                        key={i.id}
                        tabIndex={0}
                        aria-selected={activa}
                        onClick={() => seleccionar(i.id)}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); seleccionar(i.id); }
                        }}
                        className={`h-[38px] cursor-pointer border-b border-borde-suave outline-none transition-colors last:border-0 focus-visible:bg-marca-50 ${
                          activa ? 'bg-marca-100' : 'hover:bg-superficie-suave'
                        }`}
                      >
                        <td className="whitespace-nowrap pl-4 pr-2">
                          <span className="font-bold">{i.folio ?? 'Sin folio'}</span>
                          {i.tipo && <span> · {i.tipo}</span>}
                        </td>
                        <td className="whitespace-nowrap px-2">{i.operador ?? '—'}</td>
                        <td className="whitespace-nowrap px-2">{i.unidad ?? '—'}</td>
                        <td className="px-2 text-center"><Pildora tono={tonoPrioridad[i.prioridad]} className="rounded-full px-2.5">{i.prioridad}</Pildora></td>
                        <td className="pl-2 pr-4 text-center"><Pildora tono={tonoEstadoModulo[i.estado]} className="rounded-full px-2.5">{i.estado}</Pildora></td>
                      </tr>
                    );
                  })}
                  {!visibles.length && (
                    <tr>
                      <td colSpan={5} className="px-4 py-14 text-center text-tinta-suave">
                        {incidencias.length ? 'Ninguna incidencia coincide con la búsqueda o los filtros.' : 'No hay incidencias registradas.'}
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          </div>
          {visibles.length > limite && (
            <div className="mt-3 flex justify-center">
              <button
                type="button"
                onClick={() => setLimite((l) => l + POR_PAGINA)}
                className="h-10 rounded-lg border border-borde bg-superficie px-4 text-sm font-semibold text-marca-500 hover:bg-marca-50"
              >
                Mostrar más ({visibles.length - limite} restantes)
              </button>
            </div>
          )}
        </div>

        {/* Panel derecho */}
        <div ref={panelRef} className="scroll-mt-16 lg:self-stretch">
          <Detalle
            key={seleccion?.id ?? 'vacio'}
            i={seleccion}
            otrasVencidas={otrasVencidas}
            puedeEditar={puedeEditar}
            versionDatos={versionDatos}
            alElegirAlerta={elegirAlerta}
          />
        </div>
      </div>

      <PanelNuevaIncidencia
        abierto={formAbierto}
        operador={null}
        catalogos={catalogos}
        onCerrar={cerrarFormulario}
        onGuardada={({ id, folio }) => {
          limpiarFiltros();
          setSeleccionId(id);
          setAviso(folio ? `Incidencia ${folio} registrada` : 'Incidencia registrada');
        }}
      />

      {aviso && (
        <div role="status" className="fixed bottom-6 right-6 z-40 flex items-center gap-2 rounded-lg border border-exito-borde bg-exito-fondo px-4 py-3 text-sm font-semibold text-exito-texto shadow-lg">
          <CheckCircle2 className="size-5" aria-hidden /> {aviso}
        </div>
      )}
    </main>
  );
}
