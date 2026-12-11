'use client';

import { useId, useState, useTransition } from 'react';
import { usePathname, useRouter } from 'next/navigation';
import { Activity, ChevronDown, Info, LoaderCircle } from 'lucide-react';
import {
  AREA_SIN_ASIGNAR, AREA_TODAS, PERIODOS_ANALISIS, UMBRAL_VELOCIDAD_CRITICA,
  type AnalisisOperativo, type PuntoTendencia, type Segmento
} from '@/lib/types/analisis';
import { nombreMes } from '@/lib/utils/fechas';
import { IconoTarjeta, Tarjeta, Vacio, claseCampo } from '@/components/ficha-360/comunes';

const entero = new Intl.NumberFormat('es-MX');
/** Porcentaje entero; los valores mayores a 0 que redondean a 0 se muestran como "<1". */
function pct(n: number, total: number): string {
  if (!total || !n) return '0';
  const v = Math.round((n / total) * 100);
  return v === 0 ? '<1' : String(v);
}

/** 45 -> "45 min"; 135 -> "2 h 15 min"; 1600 -> "1 d 2 h". */
function duracion(min: number | null): string {
  if (min === null) return '—';
  const m = Math.round(min);
  if (m < 60) return `${m} min`;
  const h = Math.floor(m / 60);
  if (h < 24) return m % 60 ? `${h} h ${m % 60} min` : `${h} h`;
  return h % 24 ? `${Math.floor(h / 24)} d ${h % 24} h` : `${Math.floor(h / 24)} d`;
}

/* ═════════════ Vista ═════════════ */

export function AnalisisOperativoVista({ datos }: { datos: AnalisisOperativo }) {
  const { kpis } = datos;
  const sinRegistros = kpis.total === 0;

  return (
    <main className="px-4 py-5 lg:px-5">
      <h1 className="text-[30px] font-bold leading-tight tracking-tight">Análisis</h1>
      <p className="mt-0.5 text-[16px] text-tinta-suave">Indicadores operativos de toda la flota</p>

      <Tarjeta className="mt-4 p-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h2 className="text-[22px] font-bold">Indicadores operativos de la flota</h2>
          <Selectores datos={datos} />
        </div>

        <div className="mt-4 grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-5">
          <Kpi titulo="Total de incidencias" valor={entero.format(kpis.total)} clase="border-borde bg-superficie"
            detalle={`${entero.format(kpis.abiertas)} abiertas`} />
          <Kpi titulo="Incidencias críticas" valor={entero.format(kpis.criticas)} clase="border-alerta-borde bg-alerta-fondo text-alerta-texto"
            detalle={`${pct(kpis.criticas, kpis.total)}% del total`} />
          <Kpi titulo="Tiempo de atención" valor={duracion(kpis.atencion.promedioMin)} clase="border-marca-100 bg-marca-50"
            detalle={kpis.atencion.atendidas
              ? `Promedio al 1er seguimiento · mediana ${duracion(kpis.atencion.medianaMin)}`
              : 'Sin seguimientos registrados en el período'} />
          <Kpi titulo="Generaron costo" valor={entero.format(kpis.generaronCosto)} clase="border-borde bg-superficie"
            detalle={`${pct(kpis.generaronCosto, kpis.total)}% · GENERO COSTO “Con costo”`} />
          <Kpi titulo="Siniestros" valor={entero.format(kpis.siniestros)} clase="border-alerta-borde bg-alerta-fondo text-alerta-texto"
            detalle={`NO. DE SINIESTRO en ${entero.format(kpis.incidenciasConSiniestro)} incidencias`} />
        </div>

        <div className="mt-4 grid grid-cols-1 gap-4 lg:grid-cols-[minmax(0,1fr)_minmax(260px,320px)]">
          <div className="rounded-tarjeta border border-borde p-4">
            <h3 className="text-lg font-bold">Tendencia mensual de incidencias</h3>
            <GraficaTendencia puntos={datos.tendencia} />
          </div>
          <PanelTelemetria datos={datos} />
        </div>

        <div className="mt-4 grid grid-cols-1 gap-4 lg:grid-cols-2 2xl:grid-cols-3">
          <Panel titulo="Por tipo de incidencia">
            {sinRegistros ? <Vacio>Sin incidencias en el período.</Vacio> : <Barras segmentos={datos.porTipo} total={kpis.total} />}
          </Panel>
          <Panel titulo="Por área asignada">
            {sinRegistros ? <Vacio>Sin incidencias en el período.</Vacio> : <Barras segmentos={datos.porArea} total={kpis.total} />}
          </Panel>
          <Panel titulo="Siniestralidad y responsabilidad" className="lg:col-span-2 2xl:col-span-1">
            {sinRegistros ? <Vacio>Sin incidencias en el período.</Vacio> : <Siniestralidad datos={datos} />}
          </Panel>
        </div>

        <p className="mt-4 flex gap-2 rounded-lg bg-marca-50 px-3 py-2.5 text-sm text-tinta-suave">
          <Info className="mt-0.5 size-4 shrink-0 text-marca-500" aria-hidden />
          <span>
            Indicadores calculados con INCIDENCIAS, SEGUIMIENTOS, ESTADIAS y VELOCIDADES según la fecha operativa de cada registro.
            El área solo filtra incidencias; la telemetría corresponde a toda la flota.
            {datos.sinFecha > 0 && ` ${entero.format(datos.sinFecha)} incidencias sin fecha válida no se incluyen.`}
          </span>
        </p>
      </Tarjeta>
    </main>
  );
}

/* ═════════════ Selectores (período y área en la URL) ═════════════ */

function Selectores({ datos }: { datos: AnalisisOperativo }) {
  const router = useRouter();
  const ruta = usePathname();
  const [cargando, iniciar] = useTransition();

  function cambiar(clave: 'periodo' | 'area', valor: string) {
    const p = new URLSearchParams({ periodo: datos.periodo, area: datos.area });
    p.set(clave, valor);
    if (p.get('area') === AREA_TODAS) p.delete('area');
    iniciar(() => router.replace(`${ruta}?${p.toString()}`, { scroll: false }));
  }

  return (
    <div className="flex flex-wrap items-center gap-3">
      {cargando && <LoaderCircle className="size-5 animate-spin text-marca-500" aria-label="Actualizando" />}
      <Selector etiqueta="Área" valor={datos.area} onCambio={(v) => cambiar('area', v)} ancho="w-56">
        <option value={AREA_TODAS}>Todas las áreas</option>
        {datos.areas.map((a) => <option key={a} value={a}>{a}</option>)}
        <option value={AREA_SIN_ASIGNAR}>Sin asignar</option>
      </Selector>
      <Selector etiqueta="Período" valor={datos.periodo} onCambio={(v) => cambiar('periodo', v)} ancho="w-56">
        {PERIODOS_ANALISIS.map((p) => <option key={p.clave} value={p.clave}>{p.nombre}</option>)}
      </Selector>
    </div>
  );
}

function Selector({ etiqueta, valor, onCambio, ancho, children }: {
  etiqueta: string; valor: string; onCambio: (v: string) => void; ancho: string; children: React.ReactNode;
}) {
  return (
    <div className="relative">
      <select
        value={valor}
        onChange={(e) => onCambio(e.target.value)}
        aria-label={etiqueta}
        className={`${claseCampo} ${ancho} appearance-none bg-superficie pr-10`}
      >
        {children}
      </select>
      <ChevronDown className="pointer-events-none absolute right-3 top-1/2 size-5 -translate-y-1/2 text-tinta-suave" aria-hidden />
    </div>
  );
}

/* ═════════════ Piezas ═════════════ */

function Kpi({ titulo, valor, detalle, clase }: { titulo: string; valor: string; detalle: string; clase: string }) {
  return (
    <div className={`rounded-tarjeta border p-4 ${clase}`}>
      <p className="text-[17px] font-medium">{titulo}</p>
      <p className="mt-1 whitespace-nowrap text-4xl font-bold tabular-nums xl:text-[clamp(1.75rem,2.4vw,2.25rem)]">{valor}</p>
      <p className="mt-1 text-sm opacity-80">{detalle}</p>
    </div>
  );
}

function Panel({ titulo, children, className = '' }: { titulo: string; children: React.ReactNode; className?: string }) {
  return (
    <section className={`rounded-tarjeta border border-borde p-4 ${className}`}>
      <h3 className="text-lg font-bold">{titulo}</h3>
      <div className="mt-3">{children}</div>
    </section>
  );
}

/** Barras horizontales de un solo tono (magnitud) con valor y porcentaje en texto. */
function Barras({ segmentos, total }: { segmentos: Segmento[]; total: number }) {
  const max = Math.max(1, ...segmentos.map((s) => s.valor));
  return (
    <ul className="space-y-3">
      {segmentos.map((s) => (
        <li key={s.etiqueta} title={`${s.etiqueta}: ${entero.format(s.valor)} (${pct(s.valor, total)}%)`}>
          <div className="flex items-baseline justify-between gap-3 text-[15px]">
            <span className="truncate">{s.etiqueta}</span>
            <span className="shrink-0 font-semibold tabular-nums">
              {entero.format(s.valor)} <span className="font-normal text-tinta-suave">· {pct(s.valor, total)}%</span>
            </span>
          </div>
          <div className="mt-1 h-2 overflow-hidden rounded-full bg-borde-suave">
            <div className="h-full rounded-full bg-marca-500" style={{ width: `${s.valor ? Math.max(2, (s.valor / max) * 100) : 0}%` }} />
          </div>
        </li>
      ))}
    </ul>
  );
}

function Siniestralidad({ datos }: { datos: AnalisisOperativo }) {
  const { siniestralidad: s, kpis } = datos;
  return (
    <div className="space-y-5">
      <div className="grid grid-cols-2 gap-3">
        <div className="rounded-lg border border-marca-100 bg-marca-50 px-3 py-2.5">
          <p className="text-sm text-tinta-suave">Con NO. DE SINIESTRO</p>
          <p className="text-2xl font-bold tabular-nums">{entero.format(s.conSiniestro)}
            <span className="ml-1.5 text-sm font-normal text-tinta-suave">{pct(s.conSiniestro, kpis.total)}%</span></p>
        </div>
        <div className="rounded-lg border border-borde bg-superficie-suave px-3 py-2.5">
          <p className="text-sm text-tinta-suave">Sin siniestro</p>
          <p className="text-2xl font-bold tabular-nums">{entero.format(s.sinSiniestro)}
            <span className="ml-1.5 text-sm font-normal text-tinta-suave">{pct(s.sinSiniestro, kpis.total)}%</span></p>
        </div>
      </div>
      <div className="grid grid-cols-1 gap-5 lg:grid-cols-2 lg:gap-8 2xl:grid-cols-1 2xl:gap-5">
        <div>
          <h4 className="mb-2 text-[15px] font-semibold text-tinta-suave">Responsabilidad</h4>
          <Barras segmentos={s.responsabilidad} total={kpis.total} />
        </div>
        <div>
          <h4 className="mb-2 text-[15px] font-semibold text-tinta-suave">Generó costo</h4>
          <Barras segmentos={s.costo} total={kpis.total} />
        </div>
      </div>
    </div>
  );
}

function PanelTelemetria({ datos }: { datos: AnalisisOperativo }) {
  const { estadias: e, velocidades: v } = datos;
  return (
    <div className="rounded-tarjeta border border-borde p-5">
      <div className="flex items-center gap-3">
        <IconoTarjeta><Activity aria-hidden /></IconoTarjeta>
        <h3 className="text-xl font-bold">Telemetría de la flota</h3>
      </div>

      <h4 className="mt-4 text-[15px] font-semibold text-tinta-suave">Estadías</h4>
      {e.disponible ? (
        <dl className="mt-1 space-y-1 text-[15px]">
          <Fila etiqueta="Registradas" valor={entero.format(e.total)} />
          <Fila etiqueta="No autorizadas" valor={`${entero.format(e.noAutorizadas)} · ${pct(e.noAutorizadas, e.total)}%`} />
          <Fila etiqueta="Duración promedio" valor={duracion(e.duracionPromedioMin)} />
        </dl>
      ) : <p className="mt-1 text-sm text-tinta-suave">ESTADIAS no está disponible en este momento.</p>}

      <h4 className="mt-4 text-[15px] font-semibold text-tinta-suave">Velocidades</h4>
      {v.disponible ? (
        <dl className="mt-1 space-y-1 text-[15px]">
          <Fila etiqueta="Eventos registrados" valor={entero.format(v.total)} />
          <Fila etiqueta="Velocidad máxima" valor={v.maximaKmh === null ? '—' : `${entero.format(Math.round(v.maximaKmh))} km/h`} />
          <Fila etiqueta={`${UMBRAL_VELOCIDAD_CRITICA} km/h o más`} valor={entero.format(v.criticos)} />
        </dl>
      ) : <p className="mt-1 text-sm text-tinta-suave">VELOCIDADES no está disponible en este momento.</p>}
    </div>
  );
}

function Fila({ etiqueta, valor }: { etiqueta: string; valor: string }) {
  return (
    <div className="flex items-baseline justify-between gap-3">
      <dt className="text-tinta-suave">{etiqueta}</dt>
      <dd className="font-semibold tabular-nums">{valor}</dd>
    </div>
  );
}

/* ═════════════ Tendencia (línea + área, como la referencia) ═════════════ */

function GraficaTendencia({ puntos }: { puntos: PuntoTendencia[] }) {
  const id = useId();
  const [activo, setActivo] = useState<number | null>(null);
  const W = 640, H = 240, izq = 44, der = 36, arr = 14, abj = 30;
  const maxDato = Math.max(0, ...puntos.map((p) => p.total));
  const paso = maxDato <= 6 ? 1 : Math.ceil(maxDato / 5 / 5) * 5 || 1;
  const max = Math.max(paso * Math.ceil(maxDato / paso), paso === 1 ? 4 : paso);
  const marcas = Array.from({ length: Math.floor(max / paso) + 1 }, (_, i) => i * paso);
  const ancho = W - izq - der;
  const x = (i: number) => izq + (puntos.length <= 1 ? ancho / 2 : (i * ancho) / (puntos.length - 1));
  const y = (v: number) => arr + (H - arr - abj) * (1 - v / max);
  const linea = puntos.map((p, i) => `${i ? 'L' : 'M'}${x(i)},${y(p.total)}`).join(' ');
  const area = `${linea} L${x(puntos.length - 1)},${y(0)} L${x(0)},${y(0)} Z`;
  const cadaCuanto = Math.ceil(puntos.length / 8);
  const franja = puntos.length > 1 ? ancho / (puntos.length - 1) : ancho;
  const p = activo !== null ? puntos[activo] : null;

  return (
    <figure className="relative mt-2" onMouseLeave={() => setActivo(null)}>
      <svg viewBox={`0 0 ${W} ${H}`} className="h-auto w-full" role="img" aria-labelledby={`${id}-desc`}>
        <desc id={`${id}-desc`}>
          Incidencias por mes: {puntos.map((q) => `${nombreMes(q.mes)} ${q.total}`).join(', ')}.
        </desc>
        {marcas.map((v) => (
          <g key={v}>
            <line x1={izq} x2={W - der} y1={y(v)} y2={y(v)} className="stroke-borde" strokeWidth={1} />
            <text x={izq - 10} y={y(v)} dy="0.35em" textAnchor="end" className="fill-tinta-suave text-[12px]">{v}</text>
          </g>
        ))}
        <path d={area} className="fill-marca-500/10" />
        <path d={linea} className="fill-none stroke-marca-500" strokeWidth={2.5} strokeLinejoin="round" />
        {activo !== null && (
          <line x1={x(activo)} x2={x(activo)} y1={arr} y2={y(0)} className="stroke-tinta-suave/40" strokeWidth={1} strokeDasharray="3 3" />
        )}
        {puntos.map((q, i) => (
          <g key={q.mes}>
            <circle cx={x(i)} cy={y(q.total)} r={activo === i ? 6.5 : 5} className="fill-superficie stroke-marca-500" strokeWidth={2.5} />
            {(i % cadaCuanto === 0 || i === puntos.length - 1) && (
              <text x={x(i)} y={H - 8} textAnchor="middle" className="fill-tinta-suave text-[12px]">{nombreMes(q.mes)}</text>
            )}
            {/* Zona de detección más ancha que el punto. */}
            <rect
              x={x(i) - franja / 2} y={arr} width={franja} height={H - arr - abj} fill="transparent"
              onMouseEnter={() => setActivo(i)} onFocus={() => setActivo(i)} onBlur={() => setActivo(null)}
              tabIndex={0} aria-label={`${nombreMes(q.mes)}: ${q.total} incidencias, ${q.criticas} críticas`}
              className="outline-none"
            />
          </g>
        ))}
      </svg>
      {p && activo !== null && (
        <div
          className="pointer-events-none absolute top-0 z-10 -translate-x-1/2 rounded-lg border border-borde bg-superficie px-3 py-2 text-sm shadow-md"
          style={{ left: `${(x(activo) / W) * 100}%` }}
        >
          <p className="font-semibold">{nombreMes(p.mes)}</p>
          <p className="tabular-nums">{entero.format(p.total)} incidencias</p>
          <p className="tabular-nums text-tinta-suave">{entero.format(p.criticas)} críticas</p>
        </div>
      )}
    </figure>
  );
}
