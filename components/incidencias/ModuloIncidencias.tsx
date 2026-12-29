'use client';

import { useCallback, useDeferredValue, useEffect, useMemo, useRef, useState } from 'react';
import { ChevronDown, Search } from 'lucide-react';
import { IndicadorVivo, useTiempoReal } from '@/components/tiempo-real/TiempoReal';
import { Pildora, tonoEstado, tonoPrioridad } from '@/components/centro-control/Pildoras';
import { DetalleIncidencia } from '@/components/centro-control/DetalleIncidencia';
import { BotonEstado } from '@/components/centro-control/BotonEstado';
import { TiempoAreaCompacto } from '@/components/centro-control/TiempoArea';
import type { IncidenciaCentro } from '@/components/centro-control/tipos';
import { alertaSeguimiento } from '@/lib/services/reglas';
import { PRIORIDADES } from '@/lib/types/operacion';
import { normalizarBusqueda, type CatalogosNuevaIncidencia } from '@/lib/types/bitacoras';
import { ESTADOS_MODULO, estadoModulo, type IncidenciaModulo } from './estado';
import { BotonReportePdf } from '@/components/reportes/BotonReportePdf';
import { formatearNombreOperador } from '@/lib/utils/nombres';
import { compararIncidenciasRecientes } from '@/lib/utils/fechas';
import { AREA_SIN_ASIGNAR } from '@/lib/auth/areas';
import { metasVencidas, mismaArea, textoDuracion, tiemposArea } from '@/lib/services/transferencia-reglas';


/* ------------------------------------------------------------------ */

const TABLAS_TIEMPO_REAL = ['INCIDENCIAS', 'SEGUIMIENTOS'] as const;
/** UNIDADES (cruce de ECO) vive en supabaseFlotaStorage: relectura periódica. */
const RELECTURA_FLOTA_MS = 60_000;
/** Recalcula "Vence en / Vencido hace" con la hora actual. */
const TICK_RELOJ_MS = 30_000;
const POR_PAGINA = 100;

const FUERA_DE_META = 'Fuera de meta';

const ESTILO_KPI = {
  neutro: { caja: 'border-borde bg-superficie', titulo: 'text-tinta-suave', valor: 'text-tinta' },
  critico: { caja: 'border-critico-borde bg-critico-fondo', titulo: 'text-critico-texto', valor: 'text-critico-texto' },
  alerta: { caja: 'border-[#ecd28e] bg-alerta-fondo', titulo: 'text-alerta-texto', valor: 'text-alerta-texto' }
};

export function Kpi({ titulo, valor, tono, ayuda }: { titulo: string; valor: number; tono: keyof typeof ESTILO_KPI; ayuda: string }) {
  const e = ESTILO_KPI[tono];
  return (
    <div className={`rounded-[10px] border px-4 pb-3.5 pt-3 shadow-[0_1px_3px_rgba(6,18,36,0.06)] ${e.caja}`} title={ayuda}>
      <p className={`text-[17px] font-semibold ${e.titulo}`}>{titulo}</p>
      <p className={`mt-1 text-[36px] font-bold leading-none tabular-nums ${e.valor}`}>{valor.toLocaleString('es-MX')}</p>
    </div>
  );
}

function Selector({ etiqueta, valor, alCambiar, opciones, textoTodos = 'Todos' }: {
  etiqueta: string;
  valor: string;
  alCambiar: (v: string) => void;
  opciones: string[];
  textoTodos?: string;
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
          <option value="">{textoTodos}</option>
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
  /** Opciones del filtro Área: solo las áreas que el usuario tiene permitidas (incluye "Sin asignar"). */
  areas: string[];
  /** Hora del servidor al generar la página (evita diferencias de hidratación). */
  generadoEn: string;
  puedeEditar: boolean;
  /** Abre con el filtro «Fuera de meta» aplicado. */
  fueraDeMeta?: boolean;
  /** true si se alcanzó el límite de lectura. */
  truncado: boolean;
  /** Pestañas Incidencias activas / Historial. */
  pestanas: React.ReactNode;
}

export function ModuloIncidencias({
  incidencias, catalogos, areas, generadoEn, puedeEditar, fueraDeMeta = false, truncado, pestanas
}: PropsModuloIncidencias) {
  const [ahora, setAhora] = useState(() => new Date(generadoEn));
  const [versionDatos, setVersionDatos] = useState(0);
  const conexion = useTiempoReal('incidencias', TABLAS_TIEMPO_REAL, () => setVersionDatos((v) => v + 1), RELECTURA_FLOTA_MS);

  const [busqueda, setBusqueda] = useState('');
  const [tipo, setTipo] = useState('');
  const [area, setArea] = useState('');
  const [prioridad, setPrioridad] = useState('');
  const [estado, setEstado] = useState('');
  const [meta, setMeta] = useState(fueraDeMeta ? FUERA_DE_META : '');
  const [limite, setLimite] = useState(POR_PAGINA);
  const [seleccionId, setSeleccionId] = useState<string | null>(null);
  const panelRef = useRef<HTMLDivElement>(null);
  const q = normalizarBusqueda(useDeferredValue(busqueda));

  useEffect(() => {
    setAhora(new Date());
    const t = setInterval(() => setAhora(new Date()), TICK_RELOJ_MS);
    return () => clearInterval(t);
  }, [generadoEn]);

  // Al cambiar cualquier filtro: vuelve a la primera página y selecciona la primera fila visible.
  useEffect(() => {
    setLimite(POR_PAGINA);
    setSeleccionId(null);
  }, [q, tipo, area, prioridad, estado, meta]);

  // Orden cronológico estricto: de la más reciente a la más antigua (fecha/hora del evento).
  const ordenadas = useMemo(() => [...incidencias].sort(compararIncidenciasRecientes), [incidencias]);
  const lista = useMemo<IncidenciaModulo[]>(
    () => ordenadas.map((i) => ({ ...i, alerta: alertaSeguimiento(i, ahora), estado: estadoModulo(i) })),
    [ordenadas, ahora]
  );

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
    if (area && (area === AREA_SIN_ASIGNAR ? !!i.areaEscalamiento?.trim() : !mismaArea(i.areaEscalamiento, area))) return false;
    if (prioridad && i.prioridad !== prioridad) return false;
    if (meta && !metasVencidas(tiemposArea(i, ahora)).length) return false;
    // Por defecto ("Todos") se ocultan las cerradas; solo se ven al elegir Estado = Cerrada.
    if (estado ? i.estado !== estado : i.estatus.toLowerCase() === 'cerrada') return false;
    if (q && ![i.folio, i.operador, i.unidad, i.remolque1, i.remolque2, i.noSiniestro, i.ajustador, i.situacion]
      .some((v) => normalizarBusqueda(v).includes(q))) return false;
    return true;
  }), [lista, tipo, area, prioridad, estado, meta, ahora, q]);

  // La selección puede venir de "Otra alerta" aunque no pase los filtros.
  const seleccion = (seleccionId && lista.find((i) => i.id === seleccionId)) || visibles[0] || null;

  // "Otras alertas" (como en Centro de control): vencidas primero y luego críticas abiertas, sin la seleccionada.
  const otrasAlertas = useMemo(() => {
    const abiertas = lista.filter((i) => i.estatus === 'abierta' && i.id !== seleccion?.id);
    return [
      ...abiertas.filter((i) => i.alerta?.tipo === 'vencido'),
      ...abiertas.filter((i) => i.alerta?.tipo !== 'vencido' && i.prioridad === 'Crítica')
    ];
  }, [lista, seleccion?.id]);

  const seleccionar = useCallback((id: string) => {
    setSeleccionId(id);
    if (window.matchMedia('(max-width: 1023px)').matches) {
      requestAnimationFrame(() => panelRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' }));
    }
  }, []);

  return (
    <main className="flex min-h-[calc(100vh-3.5rem)] flex-col px-3 pb-3 pt-2.5 sm:px-5 lg:min-h-screen">
      {/* El panel derecho arranca a la altura del encabezado y queda fijo al hacer scroll. */}
      <div className="grid flex-1 grid-cols-1 gap-4 lg:grid-cols-[minmax(0,1fr)_300px] xl:grid-cols-[minmax(0,1fr)_338px]">
        {/* Columna izquierda */}
        <div className="flex min-w-0 flex-col">
          {/* Encabezado (el registro de incidencias se hace desde Bitácoras y Ficha 360) */}
          <header>
            <div className="flex flex-wrap items-center gap-x-4 gap-y-1">
              <h1 className="text-[30px] font-bold leading-tight tracking-tight">Incidencias</h1>
              <IndicadorVivo estado={conexion} />
            </div>
            <p className="text-[16.5px] leading-snug text-tinta-suave">Registro, atención y cierre</p>
          </header>
          {pestanas}

          <section aria-label="Indicadores" className="mt-4 grid grid-cols-3 gap-3 xl:max-w-[600px]">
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
            <Selector etiqueta="Área" valor={area} alCambiar={setArea} opciones={areas} textoTodos="Todas" />
            <Selector etiqueta="Prioridad" valor={prioridad} alCambiar={setPrioridad} opciones={[...PRIORIDADES]} />
            <Selector etiqueta="Estado" valor={estado} alCambiar={setEstado} opciones={ESTADOS_MODULO} />
            <Selector etiqueta="Meta" valor={meta} alCambiar={setMeta} opciones={[FUERA_DE_META]} textoTodos="Todas" />
          </div>

          {/* Tabla (misma presentación que Centro de control) */}
          <div className="mt-4 overflow-hidden rounded-[10px] border border-borde bg-superficie shadow-[0_1px_3px_rgba(6,18,36,0.05)]">
            <div className="h-full overflow-x-auto">
              <table className="w-full min-w-[660px] border-collapse text-left text-[13px] tracking-[-0.01em]">
                <thead>
                  <tr className="h-[47px] border-b border-borde bg-superficie-suave text-[13px] font-medium text-tinta">
                    <th scope="col" className="pl-3 pr-1.5 font-medium">Folio</th>
                    <th scope="col" className="px-1 font-medium">Incidencia</th>
                    {/* Fuera de meta: los tiempos ocupan el lugar de operador, unidad y prioridad (siguen en el panel de detalle). */}
                    {!meta && <th scope="col" className="px-1 font-medium">Operador</th>}
                    {!meta && <th scope="col" className="px-1 font-medium">Unidad</th>}
                    <th scope="col" className="px-1 font-medium">Área</th>
                    {meta ? <>
                      <th scope="col" className="px-1 font-medium">Transcurrido</th>
                      <th scope="col" className="px-1 font-medium">Meta excedida</th>
                      <th scope="col" className="px-1 font-medium">Retraso</th>
                    </> : <th scope="col" className="px-1 text-center font-medium">Prioridad</th>}
                    <th scope="col" className="px-1 text-center font-medium">Estado</th>
                    <th scope="col" className="pl-1 pr-3 font-medium">Reportes</th>
                    <th scope="col" className="sticky right-0 bg-superficie-suave pl-2 pr-3 font-medium">Acciones</th>
                  </tr>
                </thead>
                <tbody>
                  {visibles.slice(0, limite).map((i) => {
                    const activa = seleccion?.id === i.id;
                    const vencidas = meta ? metasVencidas(tiemposArea(i, ahora)) : [];
                    return (
                      <tr
                        key={i.id}
                        tabIndex={0}
                        aria-selected={activa}
                        onClick={() => seleccionar(i.id)}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); seleccionar(i.id); }
                        }}
                        className={`h-[56px] cursor-pointer border-b border-borde-suave outline-none transition-colors focus-visible:bg-marca-50 ${
                          activa ? 'bg-marca-100' : 'bg-superficie hover:bg-superficie-suave'
                        }`}
                      >
                        <td className="whitespace-nowrap pl-3 pr-1.5 font-bold">{i.folio ?? 'Sin folio'}</td>
                        <td className="whitespace-nowrap px-1">
                          {i.tipo ?? '—'}
                          {i.situacion && <span className="block text-[12px] text-tinta-suave">{i.situacion}</span>}
                        </td>
                        {!meta && <td className="whitespace-nowrap px-1">{formatearNombreOperador(i.operador) ?? '—'}</td>}
                        {!meta && <td className="whitespace-nowrap px-1">{i.unidad ?? '—'}</td>}
                        <td className="whitespace-nowrap px-1">
                          {i.areaEscalamiento ?? 'Sin asignar'}
                          {!meta && <TiempoAreaCompacto incidencia={i} ahora={ahora} />}
                        </td>
                        {meta ? <>
                          <td className="whitespace-nowrap px-1 tabular-nums">{textoDuracion(vencidas[0].minutos)}</td>
                          <td className="whitespace-nowrap px-1">
                            {vencidas.map((v) => (
                              <span key={v.hito} className="block">{v.hito === 'respuesta' ? 'Respuesta' : 'Resolución'} · {textoDuracion(v.meta)}</span>
                            ))}
                          </td>
                          <td className="whitespace-nowrap px-1 font-semibold tabular-nums text-critico-texto">
                            {vencidas.map((v) => (
                              <span key={v.hito} className="block">{Math.floor(v.minutos - v.meta).toLocaleString('es-MX')} min</span>
                            ))}
                          </td>
                        </> : <td className="px-1 text-center"><Pildora tono={tonoPrioridad[i.prioridad]}>{i.prioridad}</Pildora></td>}
                        <td className="px-1 text-center"><Pildora tono={tonoEstado[i.estadoVisual]}>{i.estadoVisual}</Pildora></td>
                        <td className="pl-1 pr-3"><BotonReportePdf incidenciaId={i.id} folio={i.folio} /></td>
                        {/* Fija a la derecha: en teléfono se actualiza sin desplazar la tabla. */}
                        <td className="sticky right-0 bg-inherit pl-2 pr-3"><BotonEstado incidencia={i} compacto /></td>
                      </tr>
                    );
                  })}
                  {!visibles.length && (
                    <tr>
                      <td colSpan={9} className="px-4 py-14 text-center text-tinta-suave">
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
        <div ref={panelRef} className="scroll-mt-16 lg:sticky lg:top-4 lg:max-h-[calc(100vh-2rem)] lg:self-start">
          <DetalleIncidencia
            incidencia={seleccion}
            ahora={ahora}
            otrasAlertas={otrasAlertas}
            puedeEditar={puedeEditar}
            versionDatos={versionDatos}
            alSeleccionar={seleccionar}
          />
        </div>
      </div>

    </main>
  );
}
