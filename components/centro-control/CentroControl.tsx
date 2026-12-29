'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import { ChevronDown, Search } from 'lucide-react';
import { IndicadorVivo, useTiempoReal } from '@/components/tiempo-real/TiempoReal';
import { alertaSeguimiento } from '@/lib/services/reglas';
import { PRIORIDADES } from '@/lib/types/operacion';
import type { AlertaSeguimiento } from '@/lib/types/dominio';
import { Pildora, tonoEstado, tonoPrioridad } from './Pildoras';
import { DetalleIncidencia } from './DetalleIncidencia';
import { TiempoAreaCompacto } from './TiempoArea';
import type { FiltroRapido, IncidenciaCentro } from './tipos';
import { BotonReportePdf } from '@/components/reportes/BotonReportePdf';
import { formatearNombreOperador } from '@/lib/utils/nombres';
import { compararIncidenciasRecientes } from '@/lib/utils/fechas';

export type IncidenciaConAlerta = IncidenciaCentro & { alerta: AlertaSeguimiento | null };

const SIN_AREA = '__sin_area__';
/** UNIDADES vive en supabaseFlotaStorage (solo servidor): se vuelve a leer periódicamente. */
const RELECTURA_FLOTA_MS = 60_000;
/** Recalcula "Vence en / Vencido hace" con la hora actual. */
const TICK_RELOJ_MS = 30_000;

const TABLAS_TIEMPO_REAL = ['INCIDENCIAS', 'SEGUIMIENTOS'] as const;

/* ------------------------------------------------------------------ */
/* Piezas visuales                                                     */
/* ------------------------------------------------------------------ */

const ESTILO_KPI = {
  neutro: { caja: 'border-borde bg-superficie', titulo: 'text-tinta', valor: 'text-tinta' },
  alerta: { caja: 'border-[#ecd28e] bg-alerta-fondo', titulo: 'text-alerta-texto', valor: 'text-alerta-texto' },
  critico: { caja: 'border-critico-borde bg-critico-fondo', titulo: 'text-critico-texto', valor: 'text-critico-texto' }
};

const CLASE_KPI = 'rounded-[10px] border px-3 pb-3 pt-2.5 text-left shadow-[0_1px_3px_rgba(6,18,36,0.06)]';

function ContenidoKpi({ titulo, valor, tono }: { titulo: string; valor: number; tono: keyof typeof ESTILO_KPI }) {
  const e = ESTILO_KPI[tono];
  return (
    <>
      <p className={`whitespace-nowrap text-[13px] font-semibold uppercase ${e.titulo}`}>{titulo}</p>
      <p className={`mt-0.5 text-[32px] font-bold leading-none tabular-nums ${e.valor}`}>{valor}</p>
    </>
  );
}

function Kpi(props: { titulo: string; valor: number; tono: keyof typeof ESTILO_KPI }) {
  return <div className={`${CLASE_KPI} ${ESTILO_KPI[props.tono].caja}`}><ContenidoKpi {...props} /></div>;
}

/** KPI que además filtra la tabla (vuelve a "Todas" al pulsarlo de nuevo). */
function KpiFiltro({ activo, alPulsar, anillo, ...props }: {
  titulo: string; valor: number; tono: keyof typeof ESTILO_KPI; activo: boolean; alPulsar: () => void; anillo: string;
}) {
  return (
    <button
      type="button"
      onClick={alPulsar}
      aria-pressed={activo}
      title={activo ? 'Quitar filtro' : `Filtrar: ${props.titulo.toLowerCase()}`}
      className={`${CLASE_KPI} ${ESTILO_KPI[props.tono].caja} cursor-pointer transition-shadow hover:shadow-[0_2px_8px_rgba(6,18,36,0.12)] focus-visible:outline-none focus-visible:ring-2 ${
        activo ? `ring-2 ${anillo}` : ''
      }`}
    >
      <ContenidoKpi {...props} />
    </button>
  );
}

const KPI_FILTRO: Record<Exclude<FiltroRapido, 'todas'>, { titulo: string; tono: keyof typeof ESTILO_KPI; anillo: string }> = {
  critica_sin_area: { titulo: 'Críticas sin área', tono: 'critico', anillo: 'ring-critico-texto/60' },
  por_vencer: { titulo: 'Por vencer', tono: 'alerta', anillo: 'ring-alerta-texto/60' },
  vencido: { titulo: 'Vencidas', tono: 'critico', anillo: 'ring-critico-texto/60' }
};

function Selector({ etiqueta, valor, alCambiar, opciones }: {
  etiqueta: string;
  valor: string;
  alCambiar: (v: string) => void;
  opciones: { valor: string; texto: string }[];
}) {
  return (
    <label className="flex items-center gap-2 text-[15px] text-tinta-suave">
      {etiqueta}:
      <span className="relative">
        <select
          value={valor}
          onChange={(e) => alCambiar(e.target.value)}
          className="h-10 min-w-[100px] appearance-none rounded-lg border border-borde bg-superficie pl-2.5 pr-8 text-[15px] text-tinta outline-none focus:border-marca-500"
        >
          <option value="">Todas</option>
          {opciones.map((o) => <option key={o.valor} value={o.valor}>{o.texto}</option>)}
        </select>
        <ChevronDown className="pointer-events-none absolute right-2.5 top-1/2 size-5 -translate-y-1/2 text-tinta" aria-hidden />
      </span>
    </label>
  );
}

/* ------------------------------------------------------------------ */
/* Pantalla                                                            */
/* ------------------------------------------------------------------ */

export interface PropsCentroControl {
  incidencias: IncidenciaCentro[];
  areas: string[];
  /** Hora del servidor al generar la página (evita diferencias de hidratación). */
  generadoEn: string;
  puedeEditar: boolean;
}

export function CentroControl({ incidencias, areas, generadoEn, puedeEditar }: PropsCentroControl) {
  const [ahora, setAhora] = useState(() => new Date(generadoEn));
  const [versionDatos, setVersionDatos] = useState(0);
  const conexion = useTiempoReal('centro-control', TABLAS_TIEMPO_REAL, () => setVersionDatos((v) => v + 1), RELECTURA_FLOTA_MS);

  const [filtro, setFiltro] = useState<FiltroRapido>('todas');
  const [busqueda, setBusqueda] = useState('');
  const [area, setArea] = useState('');
  const [prioridad, setPrioridad] = useState('');
  const [seleccionId, setSeleccionId] = useState<string | null>(null);
  const panelRef = useRef<HTMLDivElement>(null);

  // Reloj: la alerta se recalcula comparando proximo_seguimiento con la hora actual.
  useEffect(() => {
    setAhora(new Date());
    const t = setInterval(() => setAhora(new Date()), TICK_RELOJ_MS);
    return () => clearInterval(t);
  }, [generadoEn]);

  // Orden cronológico estricto: de la más reciente a la más antigua (fecha/hora del evento).
  const ordenadas = useMemo(() => [...incidencias].sort(compararIncidenciasRecientes), [incidencias]);
  const conAlerta = useMemo<IncidenciaConAlerta[]>(
    () => ordenadas.map((i) => ({ ...i, alerta: alertaSeguimiento(i, ahora) })),
    [ordenadas, ahora]
  );

  const kpis = useMemo(() => {
    const r = { criticas: 0, porAtender: 0, enSeguimiento: 0, critica_sin_area: 0, por_vencer: 0, vencido: 0 };
    for (const i of conAlerta) {
      if (i.estatus !== 'abierta') continue;
      if (i.prioridad === 'Crítica') r.criticas++;
      if (i.estadoVisual === 'Por atender') r.porAtender++;
      if (i.estadoVisual === 'En seguimiento') r.enSeguimiento++;
      if (i.prioridad === 'Crítica' && !i.areaEscalamiento) r.critica_sin_area++;
      if (i.alerta?.tipo === 'por_vencer') r.por_vencer++;
      if (i.alerta?.tipo === 'vencido') r.vencido++;
    }
    return r;
  }, [conAlerta]);

  const visibles = useMemo(() => {
    const q = busqueda.trim().toUpperCase();
    return conAlerta.filter((i) => {
      if (filtro === 'critica_sin_area' && !(i.prioridad === 'Crítica' && !i.areaEscalamiento)) return false;
      if ((filtro === 'por_vencer' || filtro === 'vencido') && i.alerta?.tipo !== filtro) return false;
      if (area === SIN_AREA ? i.areaEscalamiento : area && i.areaEscalamiento !== area) return false;
      if (prioridad && i.prioridad !== prioridad) return false;
      if (q && ![i.folio, i.operador, formatearNombreOperador(i.operador), i.unidad, i.tipo].some((v) => (v ?? '').toUpperCase().includes(q))) return false;
      return true;
    });
  }, [conAlerta, filtro, busqueda, area, prioridad]);

  // La selección puede venir de "Otra alerta" aunque no pase los filtros.
  const seleccion = (seleccionId && conAlerta.find((i) => i.id === seleccionId)) || visibles[0] || null;

  // "Otra alerta": vencidas primero y luego críticas abiertas (sin la seleccionada).
  const otrasAlertas = useMemo(() => {
    const abiertas = conAlerta.filter((i) => i.estatus === 'abierta' && i.id !== seleccion?.id);
    return [
      ...abiertas.filter((i) => i.alerta?.tipo === 'vencido'),
      ...abiertas.filter((i) => i.alerta?.tipo !== 'vencido' && i.prioridad === 'Crítica')
    ];
  }, [conAlerta, seleccion?.id]);

  const opcionesArea = useMemo(() => {
    const todas = new Set(areas);
    for (const i of incidencias) if (i.areaEscalamiento) todas.add(i.areaEscalamiento);
    return [
      ...[...todas].sort((a, b) => a.localeCompare(b, 'es')).map((a) => ({ valor: a, texto: a })),
      { valor: SIN_AREA, texto: 'Sin asignar' }
    ];
  }, [areas, incidencias]);

  function seleccionar(id: string) {
    setSeleccionId(id);
    // En móvil el panel queda debajo de la tabla.
    if (window.matchMedia('(max-width: 1023px)').matches) {
      requestAnimationFrame(() => panelRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' }));
    }
  }

  return (
    <main className="flex min-h-[calc(100vh-3.5rem)] flex-col px-3 pb-3 pt-2.5 sm:px-5 lg:min-h-screen lg:pl-2.5 lg:pr-1">
      {/* Encabezado */}
      <header className="flex flex-wrap items-center gap-x-4 gap-y-2 lg:pl-2.5">
        <h1 className="text-[30px] font-bold leading-tight tracking-tight">Centro de control</h1>
        <IndicadorVivo estado={conexion} />
      </header>
      <p className="text-[16.5px] leading-snug text-tinta-suave lg:pl-2.5">Operación, incidencias y alertas</p>

      {/* KPIs */}
      <section aria-label="Indicadores" className="mt-3 grid grid-cols-2 gap-2.5 sm:grid-cols-3 lg:ml-2 xl:grid-cols-6 2xl:w-[1100px]">
        <Kpi titulo="Críticas abiertas" valor={kpis.criticas} tono="neutro" />
        <Kpi titulo="Por atender" valor={kpis.porAtender} tono="neutro" />
        <Kpi titulo="En seguimiento" valor={kpis.enSeguimiento} tono="alerta" />
        {(Object.keys(KPI_FILTRO) as (keyof typeof KPI_FILTRO)[]).map((k) => (
          <KpiFiltro
            key={k}
            {...KPI_FILTRO[k]}
            valor={kpis[k]}
            activo={filtro === k}
            alPulsar={() => setFiltro(filtro === k ? 'todas' : k)}
          />
        ))}
      </section>

      <div className="mt-4 grid flex-1 grid-cols-1 gap-2.5 lg:grid-cols-[minmax(0,1fr)_300px] xl:grid-cols-[minmax(0,1fr)_338px]">
        {/* Columna principal */}
        <div className="flex min-w-0 flex-col">
          {/* Barra de filtros: buscador + selectores (el filtro de KPI se quita pulsando de nuevo la tarjeta) */}
          <div className="flex flex-wrap items-center gap-x-4 gap-y-2.5">
            <label className="relative min-w-[220px] flex-1 basis-[250px]">
              <span className="sr-only">Buscar operador, unidad o folio</span>
              <Search className="pointer-events-none absolute left-3.5 top-1/2 size-5 -translate-y-1/2 text-tinta" aria-hidden />
              <input
                type="search"
                value={busqueda}
                onChange={(e) => setBusqueda(e.target.value)}
                placeholder="Buscar operador, unidad o folio"
                className="h-10 w-full rounded-lg border border-borde bg-superficie pl-11 pr-3 text-[15px] outline-none placeholder:text-tinta-suave focus:border-marca-500"
              />
            </label>
            <Selector etiqueta="Área" valor={area} alCambiar={setArea} opciones={opcionesArea} />
            <Selector
              etiqueta="Prioridad"
              valor={prioridad}
              alCambiar={setPrioridad}
              opciones={PRIORIDADES.map((p) => ({ valor: p, texto: p }))}
            />
          </div>

          {/* Tabla */}
          <div className="mt-4 min-h-[320px] flex-1 overflow-hidden rounded-[10px] border border-borde bg-superficie shadow-[0_1px_3px_rgba(6,18,36,0.05)]">
            <div className="h-full overflow-x-auto">
              <table className="w-full min-w-[660px] border-collapse text-left text-[13px] tracking-[-0.01em]">
                <thead>
                  <tr className="h-[47px] border-b border-borde bg-superficie-suave text-[13px] font-medium text-tinta">
                    <th scope="col" className="pl-3 pr-1.5 font-medium">Folio</th>
                    <th scope="col" className="px-1 font-medium">Incidencia</th>
                    <th scope="col" className="px-1 font-medium">Operador</th>
                    <th scope="col" className="px-1 font-medium">Unidad</th>
                    <th scope="col" className="px-1 font-medium">Área</th>
                    <th scope="col" className="px-1 text-center font-medium">Prioridad</th>
                    <th scope="col" className="px-1 text-center font-medium">Estado</th>
                    <th scope="col" className="pl-1 pr-3"><span className="sr-only">Reporte PDF</span></th>
                  </tr>
                </thead>
                <tbody>
                  {visibles.map((i) => {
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
                        className={`h-[56px] cursor-pointer border-b border-borde-suave outline-none transition-colors focus-visible:bg-marca-50 ${
                          activa ? 'bg-marca-100' : 'hover:bg-superficie-suave'
                        }`}
                      >
                        <td className="whitespace-nowrap pl-3 pr-1.5 font-bold">{i.folio ?? 'Sin folio'}</td>
                        <td className="whitespace-nowrap px-1">
                          {i.tipo ?? '—'}
                          {i.situacion && <span className="block text-[12px] text-tinta-suave">{i.situacion}</span>}
                        </td>
                        <td className="whitespace-nowrap px-1">{formatearNombreOperador(i.operador) ?? '—'}</td>
                        <td className="whitespace-nowrap px-1">{i.unidad ?? '—'}</td>
                        <td className="whitespace-nowrap px-1">
                          {i.areaEscalamiento ?? 'Sin asignar'}
                          <TiempoAreaCompacto incidencia={i} ahora={ahora} />
                        </td>
                        <td className="px-1 text-center"><Pildora tono={tonoPrioridad[i.prioridad]}>{i.prioridad}</Pildora></td>
                        <td className="px-1 text-center"><Pildora tono={tonoEstado[i.estadoVisual]}>{i.estadoVisual}</Pildora></td>
                        <td className="pl-1 pr-3 text-right"><BotonReportePdf incidenciaId={i.id} folio={i.folio} /></td>
                      </tr>
                    );
                  })}
                  {!visibles.length && (
                    <tr>
                      <td colSpan={8} className="px-4 py-14 text-center text-tinta-suave">
                        {incidencias.length ? 'Ninguna incidencia coincide con los filtros.' : 'No hay incidencias abiertas.'}
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </div>

        {/* Panel derecho */}
        <div ref={panelRef} className="scroll-mt-16 lg:sticky lg:top-4 lg:max-h-[calc(100vh-2rem)] lg:self-start">
          <DetalleIncidencia
            incidencia={seleccion}
            ahora={ahora}
            puedeEditar={puedeEditar}
            versionDatos={versionDatos}
            otrasAlertas={otrasAlertas}
            alSeleccionar={seleccionar}
          />
        </div>
      </div>
    </main>
  );
}
