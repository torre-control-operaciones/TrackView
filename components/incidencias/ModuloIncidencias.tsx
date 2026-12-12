'use client';

import { useCallback, useDeferredValue, useEffect, useMemo, useRef, useState } from 'react';
import { CheckCircle2, ChevronDown, Plus, Search } from 'lucide-react';
import { IndicadorVivo, useTiempoReal } from '@/components/tiempo-real/TiempoReal';
import { PanelNuevaIncidencia } from '@/components/incidencias/PanelNuevaIncidencia';
import { Pildora, tonoPrioridad } from '@/components/centro-control/Pildoras';
import type { IncidenciaCentro } from '@/components/centro-control/tipos';
import { alertaSeguimiento } from '@/lib/services/reglas';
import { PRIORIDADES } from '@/lib/types/operacion';
import { normalizarBusqueda, type CatalogosNuevaIncidencia } from '@/lib/types/bitacoras';
import { DetalleIncidenciaModulo } from './DetalleIncidenciaModulo';
import { ESTADOS_MODULO, estadoModulo, tonoEstadoModulo, type IncidenciaModulo } from './estado';


/* ------------------------------------------------------------------ */

const TABLAS_TIEMPO_REAL = ['INCIDENCIAS', 'SEGUIMIENTOS'] as const;
/** UNIDADES (cruce de ECO) vive en supabaseFlotaStorage: relectura periódica. */
const RELECTURA_FLOTA_MS = 60_000;
/** Recalcula "Vence en / Vencido hace" con la hora actual. */
const TICK_RELOJ_MS = 30_000;
const POR_PAGINA = 100;
const PESO_ALERTA = { vencido: 0, por_vencer: 1, critica_sin_area: 2, en_plazo: 3 } as const;
const PESO_ESTATUS = { abierta: 0, cerrada: 1, cancelada: 2 } as const;

const ESTILO_KPI = {
  neutro: { caja: 'border-borde bg-superficie', titulo: 'text-tinta-suave', valor: 'text-tinta' },
  critico: { caja: 'border-critico-borde bg-critico-fondo', titulo: 'text-critico-texto', valor: 'text-critico-texto' },
  alerta: { caja: 'border-[#ecd28e] bg-alerta-fondo', titulo: 'text-alerta-texto', valor: 'text-alerta-texto' }
};

function Kpi({ titulo, valor, tono, ayuda }: { titulo: string; valor: number; tono: keyof typeof ESTILO_KPI; ayuda: string }) {
  const e = ESTILO_KPI[tono];
  return (
    <div className={`rounded-[10px] border px-4 pb-3.5 pt-3 shadow-[0_1px_3px_rgba(6,18,36,0.06)] ${e.caja}`} title={ayuda}>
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
    <label className="flex items-center gap-1 text-[13.5px] text-tinta-suave">
      {etiqueta}:
      <span className="relative">
        <select
          value={valor}
          onChange={(e) => alCambiar(e.target.value)}
          className="h-10 w-[80px] appearance-none truncate rounded-lg border border-borde bg-superficie pl-2 pr-7 text-[13.5px] text-tinta outline-none focus:border-marca-500"
        >
          <option value="">Todos</option>
          {opciones.map((o) => <option key={o} value={o}>{o}</option>)}
        </select>
        <ChevronDown className="pointer-events-none absolute right-1.5 top-1/2 size-4 -translate-y-1/2 text-tinta" aria-hidden />
      </span>
    </label>
  );
}

/* ------------------------------------------------------------------ */
/* Pantalla                                                            */
/* ------------------------------------------------------------------ */

export interface PropsModuloIncidencias {
  incidencias: IncidenciaCentro[];
  catalogos: CatalogosNuevaIncidencia;
  /** Hora del servidor al generar la página (evita diferencias de hidratación). */
  generadoEn: string;
  puedeEditar: boolean;
  /** true si se alcanzó el límite de lectura. */
  truncado: boolean;
}

export function ModuloIncidencias({ incidencias, catalogos, generadoEn, puedeEditar, truncado }: PropsModuloIncidencias) {
  const [ahora, setAhora] = useState(() => new Date(generadoEn));
  const [versionDatos, setVersionDatos] = useState(0);
  const conexion = useTiempoReal('incidencias', TABLAS_TIEMPO_REAL, () => setVersionDatos((v) => v + 1), RELECTURA_FLOTA_MS);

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

  // Orden operativo: abiertas primero (vencidas -> por vencer -> críticas sin área -> resto), luego cerradas.
  const lista = useMemo<IncidenciaModulo[]>(() =>
    incidencias
      .map((i) => ({ ...i, alerta: alertaSeguimiento(i, ahora), estado: estadoModulo(i) }))
      .sort((a, b) =>
        PESO_ESTATUS[a.estatus] - PESO_ESTATUS[b.estatus] ||
        (a.alerta ? PESO_ALERTA[a.alerta.tipo] : 9) - (b.alerta ? PESO_ALERTA[b.alerta.tipo] : 9) ||
        (a.alerta?.minutos ?? Infinity) - (b.alerta?.minutos ?? Infinity)
      ),
  [incidencias, ahora]);

  const kpis = useMemo(() => {
    const r = { abiertas: 0, criticas: 0, sinAsignar: 0 };
    for (const i of lista) {
      if (i.estatus !== 'abierta') continue;
      r.abiertas++;
      if (i.prioridad === 'Crítica') r.criticas++;
      if (!i.areaEscalamiento) r.sinAsignar++;
    }
    return r;
  }, [lista]);

  const opcionesTipo = useMemo(() => {
    const s = new Set(catalogos.tipos.map((t) => t.descripcion));
    for (const i of incidencias) if (i.tipo) s.add(i.tipo);
    return [...s].sort((a, b) => a.localeCompare(b, 'es'));
  }, [catalogos.tipos, incidencias]);

  const visibles = useMemo(() => lista.filter((i) => {
    if (tipo && i.tipo !== tipo) return false;
    if (prioridad && i.prioridad !== prioridad) return false;
    if (estado && i.estado !== estado) return false;
    if (q && ![i.folio, i.operador, i.unidad].some((v) => normalizarBusqueda(v).includes(q))) return false;
    return true;
  }), [lista, tipo, prioridad, estado, q]);

  // La selección puede venir de "Otra alerta" aunque no pase los filtros.
  const seleccion = (seleccionId && lista.find((i) => i.id === seleccionId)) || visibles[0] || null;

  const vencidas = useMemo(
    () => lista.filter((i) => i.alerta?.tipo === 'vencido' && i.id !== seleccion?.id),
    [lista, seleccion?.id]
  );

  const seleccionar = useCallback((id: string) => {
    setSeleccionId(id);
    if (window.matchMedia('(max-width: 1023px)').matches) {
      requestAnimationFrame(() => panelRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' }));
    }
  }, []);

  const cerrarForm = useCallback(() => setFormAbierto(false), []);

  return (
    <main className="flex min-h-[calc(100vh-3.5rem)] flex-col px-3 pb-3 pt-2.5 sm:px-5 lg:min-h-screen">
      {/* Encabezado */}
      <header className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <div className="flex flex-wrap items-center gap-x-4 gap-y-1">
            <h1 className="text-[30px] font-bold leading-tight tracking-[-0.01em] sm:text-[32px]">Incidencias</h1>
            <IndicadorVivo estado={conexion} />
          </div>
          <p className="text-[16.5px] leading-snug text-tinta-suave">Registro, atención y cierre</p>
        </div>
        <button
          type="button"
          onClick={() => setFormAbierto(true)}
          disabled={!puedeEditar}
          title={puedeEditar ? undefined : 'Tu perfil es de solo lectura'}
          className="flex h-11 items-center gap-2 rounded-lg bg-marca-500 px-5 text-[17px] font-medium text-white shadow-[0_2px_8px_rgba(0,72,240,0.3)] transition-colors hover:bg-marca-600 disabled:cursor-not-allowed disabled:opacity-50"
        >
          <Plus className="size-5" strokeWidth={2.25} aria-hidden />
          Nueva incidencia
        </button>
      </header>

      <div className="mt-4 grid flex-1 grid-cols-1 gap-4 lg:grid-cols-[minmax(0,1fr)_340px] xl:grid-cols-[minmax(0,1fr)_400px]">
        {/* Columna izquierda */}
        <div className="flex min-w-0 flex-col">
          <section aria-label="Indicadores" className="grid grid-cols-3 gap-3 xl:max-w-[600px]">
            <Kpi titulo="Abiertas" valor={kpis.abiertas} tono="neutro" ayuda="Incidencias con estatus abierta" />
            <Kpi titulo="Críticas" valor={kpis.criticas} tono="critico" ayuda="Incidencias abiertas con prioridad Crítica" />
            <Kpi titulo="Sin asignar" valor={kpis.sinAsignar} tono="alerta" ayuda="Incidencias abiertas sin área de escalamiento" />
          </section>

          {/* Buscador y filtros */}
          <div className="mt-4 flex flex-wrap items-center gap-x-2 gap-y-2.5">
            <label className="relative min-w-[130px] flex-1 basis-[130px]">
              <span className="sr-only">Buscar folio, operador o unidad</span>
              <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-tinta-suave" aria-hidden />
              <input
                type="search"
                value={busqueda}
                onChange={(e) => setBusqueda(e.target.value)}
                placeholder="Buscar folio, operador o unidad"
                className="h-10 w-full rounded-lg border border-borde bg-superficie pl-9 pr-2 text-[13px] outline-none placeholder:text-tinta-suave focus:border-marca-500 focus:ring-2 focus:ring-marca-100"
              />
            </label>
            <Selector etiqueta="Tipo" valor={tipo} alCambiar={setTipo} opciones={opcionesTipo} />
            <Selector etiqueta="Prioridad" valor={prioridad} alCambiar={setPrioridad} opciones={[...PRIORIDADES]} />
            <Selector etiqueta="Estado" valor={estado} alCambiar={setEstado} opciones={ESTADOS_MODULO} />
          </div>

          {/* Tabla */}
          <div className="mt-4 overflow-hidden rounded-[10px] border border-borde bg-superficie shadow-[0_1px_3px_rgba(6,18,36,0.05)]">
            <div className="overflow-x-auto">
              <table className="w-full min-w-[600px] border-collapse text-left text-[14px]">
                <thead>
                  <tr className="h-[46px] border-b border-borde bg-superficie-suave text-[14px] text-tinta">
                    <th scope="col" className="pl-3.5 pr-2 font-semibold">Folio / Tipo</th>
                    <th scope="col" className="px-2 font-semibold">Operador</th>
                    <th scope="col" className="px-2 font-semibold">Unidad</th>
                    <th scope="col" className="px-2 text-center font-semibold">Prioridad</th>
                    <th scope="col" className="pl-2 pr-3.5 text-center font-semibold">Estado</th>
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
                        className={`h-[38px] cursor-pointer border-b border-borde-suave outline-none transition-colors last:border-b-0 focus-visible:bg-marca-50 ${
                          activa ? 'bg-marca-100' : 'hover:bg-superficie-suave'
                        }`}
                      >
                        <td className="whitespace-nowrap py-1.5 pl-3.5 pr-2">
                          <span className="font-bold">{i.folio ?? 'Sin folio'}</span>
                          {i.tipo && <span> · {i.tipo}</span>}
                        </td>
                        <td className="whitespace-nowrap px-2">{i.operador ?? '—'}</td>
                        <td className="whitespace-nowrap px-2">{i.unidad ?? '—'}</td>
                        <td className="px-2 text-center">
                          <Pildora tono={tonoPrioridad[i.prioridad]} className="rounded-full px-2.5 text-[13px]">{i.prioridad}</Pildora>
                        </td>
                        <td className="pl-2 pr-3.5 text-center">
                          <Pildora tono={tonoEstadoModulo[i.estado]} className="rounded-full px-2.5 text-[13px]">{i.estado}</Pildora>
                        </td>
                      </tr>
                    );
                  })}
                  {!visibles.length && (
                    <tr>
                      <td colSpan={5} className="px-4 py-14 text-center text-tinta-suave">
                        {incidencias.length ? 'Ninguna incidencia coincide con la búsqueda o los filtros.' : 'Aún no hay incidencias registradas.'}
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          </div>
          <div className="mt-2 flex flex-wrap items-center justify-between gap-2 text-[13px] text-tinta-suave">
            <span>
              {visibles.length.toLocaleString('es-MX')} de {incidencias.length.toLocaleString('es-MX')} incidencias
              {truncado && ' (se muestran las más recientes)'}
            </span>
            {visibles.length > limite && (
              <button
                type="button"
                onClick={() => setLimite((l) => l + POR_PAGINA)}
                className="h-9 rounded-lg border border-borde bg-superficie px-4 font-semibold text-marca-500 hover:bg-marca-50"
              >
                Mostrar más ({(visibles.length - limite).toLocaleString('es-MX')} restantes)
              </button>
            )}
          </div>
        </div>

        {/* Panel derecho */}
        <div ref={panelRef} className="scroll-mt-16 lg:self-stretch">
          <DetalleIncidenciaModulo
            incidencia={seleccion}
            vencidas={vencidas}
            puedeEditar={puedeEditar}
            versionDatos={versionDatos}
            alSeleccionar={seleccionar}
          />
        </div>
      </div>

      <PanelNuevaIncidencia
        abierto={formAbierto}
        operador={null}
        catalogos={catalogos}
        onCerrar={cerrarForm}
        onGuardada={({ id, folio }) => {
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
