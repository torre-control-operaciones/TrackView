'use client';

import { useRouter } from 'next/navigation';
import { useEffect, useMemo, useRef, useState } from 'react';
import { ChevronDown, Search } from 'lucide-react';
import { clienteOperacionNavegador } from '@/lib/supabase/navegador';
import { alertaSeguimiento } from '@/lib/services/reglas';
import { PRIORIDADES } from '@/lib/types/operacion';
import type { AlertaSeguimiento } from '@/lib/types/dominio';
import { Pildora, tonoAlerta, tonoEstado, tonoPrioridad } from './Pildoras';
import { DetalleIncidencia } from './DetalleIncidencia';
import type { FiltroRapido, IncidenciaCentro } from './tipos';

type EstadoConexion = 'conectando' | 'en_vivo' | 'reconectando';

export type IncidenciaConAlerta = IncidenciaCentro & { alerta: AlertaSeguimiento | null };

const SIN_AREA = '__sin_area__';
/** UNIDADES vive en supabaseFlotaStorage (solo servidor): se vuelve a leer periódicamente. */
const RELECTURA_FLOTA_MS = 60_000;
/** Recalcula "Vence en / Vencido hace" con la hora actual. */
const TICK_RELOJ_MS = 30_000;

const PESO_ALERTA = { vencido: 0, por_vencer: 1, critica_sin_area: 2, en_plazo: 3 } as const;

/* ------------------------------------------------------------------ */
/* Tiempo real                                                         */
/* ------------------------------------------------------------------ */

function useTiempoReal(alCambiar: () => void): EstadoConexion {
  const router = useRouter();
  const [estado, setEstado] = useState<EstadoConexion>('conectando');
  const ref = useRef(alCambiar);
  ref.current = alCambiar;

  useEffect(() => {
    let espera: ReturnType<typeof setTimeout> | undefined;
    const refrescar = () => {
      clearTimeout(espera);
      // Agrupa ráfagas de cambios (INSERT en SEGUIMIENTOS + UPDATE del trigger en INCIDENCIAS).
      espera = setTimeout(() => {
        router.refresh();
        ref.current();
      }, 350);
    };

    // supabaseOperacion: INCIDENCIAS y SEGUIMIENTOS por Realtime (RLS con la sesión del usuario).
    let quitarCanal = () => {};
    try {
      const cliente = clienteOperacionNavegador();
      const canal = cliente
        .channel('centro-control')
        .on('postgres_changes', { event: '*', schema: 'public', table: 'INCIDENCIAS' }, refrescar)
        .on('postgres_changes', { event: '*', schema: 'public', table: 'SEGUIMIENTOS' }, refrescar)
        .subscribe((s) => {
          if (s === 'SUBSCRIBED') setEstado('en_vivo');
          else if (s === 'CHANNEL_ERROR' || s === 'TIMED_OUT' || s === 'CLOSED') setEstado('reconectando');
        });
      quitarCanal = () => void cliente.removeChannel(canal);
    } catch {
      setEstado('reconectando');
    }

    // supabaseFlotaStorage: relectura del servidor (Unidades en taller).
    const intervalo = setInterval(() => router.refresh(), RELECTURA_FLOTA_MS);
    const alVolver = () => document.visibilityState === 'visible' && router.refresh();
    document.addEventListener('visibilitychange', alVolver);

    return () => {
      clearTimeout(espera);
      clearInterval(intervalo);
      document.removeEventListener('visibilitychange', alVolver);
      quitarCanal();
    };
  }, [router]);

  return estado;
}

/* ------------------------------------------------------------------ */
/* Piezas visuales                                                     */
/* ------------------------------------------------------------------ */

function IndicadorVivo({ estado }: { estado: EstadoConexion }) {
  const vivo = estado === 'en_vivo';
  return (
    <span
      role="status"
      className={`inline-flex h-[30px] items-center gap-2 rounded-full border px-3.5 text-[16px] font-semibold ${
        vivo
          ? 'border-exito-borde bg-exito-fondo text-exito-texto shadow-[0_0_12px_rgba(8,84,20,0.18)]'
          : 'border-alerta-borde bg-alerta-fondo text-alerta-texto'
      }`}
    >
      <span className={`size-2 rounded-full ${vivo ? 'animate-pulse bg-[#1f9a3a]' : 'bg-alerta-texto'}`} aria-hidden />
      {vivo ? 'En vivo' : estado === 'conectando' ? 'Conectando…' : 'Reconectando…'}
    </span>
  );
}

const ESTILO_KPI = {
  neutro: { caja: 'border-borde bg-superficie', titulo: 'text-tinta', valor: 'text-tinta' },
  alerta: { caja: 'border-[#ecd28e] bg-alerta-fondo', titulo: 'text-alerta-texto', valor: 'text-alerta-texto' },
  critico: { caja: 'border-critico-borde bg-critico-fondo', titulo: 'text-critico-texto', valor: 'text-critico-texto' }
};

function Kpi({ titulo, valor, tono }: { titulo: string; valor: number; tono: keyof typeof ESTILO_KPI }) {
  const e = ESTILO_KPI[tono];
  return (
    <div className={`rounded-[10px] border px-3 pb-3 pt-2.5 shadow-[0_1px_3px_rgba(6,18,36,0.06)] ${e.caja}`}>
      <p className={`whitespace-nowrap text-[13px] font-semibold uppercase ${e.titulo}`}>{titulo}</p>
      <p className={`mt-0.5 text-[32px] font-bold leading-none tabular-nums ${e.valor}`}>{valor}</p>
    </div>
  );
}

const PILDORA_FILTRO: Record<Exclude<FiltroRapido, 'todas'>, { etiqueta: string; caja: string; punto: string; activo: string }> = {
  critica_sin_area: {
    etiqueta: 'Críticas sin área', caja: 'bg-critico-fondo text-critico-texto', punto: 'bg-critico-texto', activo: 'ring-critico-texto/60'
  },
  por_vencer: {
    etiqueta: 'Por vencer', caja: 'bg-alerta-fondo text-alerta-texto', punto: 'bg-alerta-texto', activo: 'ring-alerta-texto/60'
  },
  vencido: {
    etiqueta: 'Vencidas', caja: 'bg-critico-fondo text-critico-texto', punto: 'bg-critico-texto', activo: 'ring-critico-texto/60'
  }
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
  unidadesEnTaller: number;
  areas: string[];
  /** Hora del servidor al generar la página (evita diferencias de hidratación). */
  generadoEn: string;
  puedeEditar: boolean;
}

export function CentroControl({ incidencias, unidadesEnTaller, areas, generadoEn, puedeEditar }: PropsCentroControl) {
  const [ahora, setAhora] = useState(() => new Date(generadoEn));
  const [versionDatos, setVersionDatos] = useState(0);
  const conexion = useTiempoReal(() => setVersionDatos((v) => v + 1));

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

  const conAlerta = useMemo<IncidenciaConAlerta[]>(() =>
    incidencias
      .map((i) => ({ ...i, alerta: alertaSeguimiento(i, ahora) }))
      .sort((a, b) => (a.alerta ? PESO_ALERTA[a.alerta.tipo] : 9) - (b.alerta ? PESO_ALERTA[b.alerta.tipo] : 9)),
  [incidencias, ahora]);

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
      if (q && ![i.folio, i.operador, i.unidad, i.tipo].some((v) => (v ?? '').toUpperCase().includes(q))) return false;
      return true;
    });
  }, [conAlerta, filtro, busqueda, area, prioridad]);

  const seleccion = visibles.find((i) => i.id === seleccionId) ?? visibles[0] ?? null;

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
        <h1 className="text-[28px] font-bold leading-tight tracking-[-0.01em] sm:text-[31px]">Centro de control</h1>
        <IndicadorVivo estado={conexion} />
      </header>
      <p className="text-[16.5px] leading-snug text-tinta-suave lg:pl-2.5">Operación, incidencias y alertas</p>

      {/* KPIs */}
      <section aria-label="Indicadores" className="mt-3 grid grid-cols-2 gap-2.5 sm:grid-cols-4 lg:ml-2 lg:w-[728px]">
        <Kpi titulo="Críticas abiertas" valor={kpis.criticas} tono="neutro" />
        <Kpi titulo="Por atender" valor={kpis.porAtender} tono="neutro" />
        <Kpi titulo="En seguimiento" valor={kpis.enSeguimiento} tono="alerta" />
        <Kpi titulo="Unidades en taller" valor={unidadesEnTaller} tono="critico" />
      </section>

      <div className="mt-4 grid flex-1 grid-cols-1 gap-2.5 lg:grid-cols-[minmax(0,1fr)_300px] xl:grid-cols-[minmax(0,1fr)_338px]">
        {/* Columna principal */}
        <div className="flex min-w-0 flex-col">
          {/* Filtros rápidos */}
          <div className="flex flex-wrap gap-3 rounded-[12px] border border-borde bg-superficie/90 px-3 py-3 shadow-[0_1px_3px_rgba(6,18,36,0.05)]">
            <button
              type="button"
              onClick={() => setFiltro('todas')}
              aria-pressed={filtro === 'todas'}
              className={`h-[38px] rounded-lg px-6 text-[16px] font-medium transition-colors ${
                filtro === 'todas' ? 'bg-marca-500 text-white' : 'bg-neutro-pildora text-neutro-texto hover:bg-borde'
              }`}
            >
              Todas
            </button>
            {(Object.keys(PILDORA_FILTRO) as (keyof typeof PILDORA_FILTRO)[]).map((k) => {
              const p = PILDORA_FILTRO[k];
              const activo = filtro === k;
              return (
                <button
                  key={k}
                  type="button"
                  onClick={() => setFiltro(activo ? 'todas' : k)}
                  aria-pressed={activo}
                  className={`flex h-[38px] items-center gap-2.5 rounded-lg px-5 text-[16px] font-medium ${p.caja} ${
                    activo ? `ring-2 ${p.activo}` : ''
                  }`}
                >
                  <span className={`size-[7px] rounded-full ${p.punto}`} aria-hidden />
                  {p.etiqueta}
                  <span className="ml-1.5 tabular-nums">{kpis[k]}</span>
                </button>
              );
            })}
          </div>

          {/* Buscador y selectores */}
          <div className="mt-4 flex flex-wrap items-center gap-x-4 gap-y-2.5">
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
              <table className="w-full min-w-[640px] border-collapse text-left text-[13px] tracking-[-0.01em]">
                <thead>
                  <tr className="h-[47px] border-b border-borde bg-superficie-suave text-[13px] font-medium text-tinta">
                    <th scope="col" className="pl-3 pr-1.5 font-medium">Folio / Incidencia</th>
                    <th scope="col" className="px-1 font-medium">Operador / Unidad</th>
                    <th scope="col" className="px-1 font-medium">Área</th>
                    <th scope="col" className="px-1 text-center font-medium">Prioridad</th>
                    <th scope="col" className="px-1 text-center font-medium">Estado</th>
                    <th scope="col" className="pl-1.5 pr-3 text-center font-medium">Alerta de seguimiento</th>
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
                        <td className="whitespace-nowrap pl-3 pr-1.5">
                          <span className="font-bold">{i.folio ?? 'Sin folio'}</span>
                          {i.tipo && <span> · {i.tipo}</span>}
                        </td>
                        <td className="whitespace-nowrap px-1">
                          {[i.operador, i.unidad].filter(Boolean).join(' · ') || '—'}
                        </td>
                        <td className="whitespace-nowrap px-1">{i.areaEscalamiento ?? 'Sin asignar'}</td>
                        <td className="px-1 text-center"><Pildora tono={tonoPrioridad[i.prioridad]}>{i.prioridad}</Pildora></td>
                        <td className="px-1 text-center"><Pildora tono={tonoEstado[i.estadoVisual]}>{i.estadoVisual}</Pildora></td>
                        <td className="pl-1.5 pr-3 text-center">
                          {i.alerta
                            ? <Pildora tono={tonoAlerta[i.alerta.tipo]} className="rounded-full px-2.5">{i.alerta.texto}</Pildora>
                            : '—'}
                        </td>
                      </tr>
                    );
                  })}
                  {!visibles.length && (
                    <tr>
                      <td colSpan={6} className="px-4 py-14 text-center text-tinta-suave">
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
        <div ref={panelRef} className="scroll-mt-16 lg:self-stretch">
          <DetalleIncidencia
            incidencia={seleccion}
            ahora={ahora}
            puedeEditar={puedeEditar}
            versionDatos={versionDatos}
          />
        </div>
      </div>
    </main>
  );
}
