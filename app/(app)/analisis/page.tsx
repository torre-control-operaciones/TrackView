import type { Metadata } from 'next';
import { unstable_rethrow } from 'next/navigation';
import { Info } from 'lucide-react';
import {
  DISTANCIA_CERCANA_M, ErrorServicio, exigirRuta, META_VISIBILIDAD, PESTANAS_ANALISIS, SIN_AREA_ANALISIS, UMBRAL_VELOCIDAD, ZONAS,
  analisisCamaras, analisisEstadias, analisisIncidencias, analisisSeguimiento, analisisTiemposArea, analisisVelocidad,
  normalizarFiltrosOperativos, normalizarPestana, opcionesFiltros,
  type DatosCamaras, type DatosEstadias, type DatosIncidencias, type DatosVelocidad, type FilaRanking,
  type FiltrosOperativos as Filtros, type PestanaAnalisis
} from '@/lib/services';
import { FiltrosOperativos } from '@/components/analisis/FiltrosOperativos';
import { PestanaEnlace } from '@/components/analisis/PestanaEnlace';
import { HallazgosPatrones } from '@/components/analisis/HallazgosPatrones';
import { SeguimientoEnVivo } from '@/components/analisis/SeguimientoEnVivo';
import { TiemposPorArea } from '@/components/analisis/TiemposPorArea';
import { MapaAnalisis } from '@/components/analisis/MapaAnalisis';
import { EstadiasInteractivas } from '@/components/analisis/EstadiasInteractivas';
import { VelocidadInteractiva } from '@/components/analisis/VelocidadInteractiva';
import {
  BarrasAgrupadas, BarrasAnuales, BarrasHorizontales, Dona, LineaTendencia, MatrizDiaHora, type DatoBarra
} from '@/components/analisis/Graficas';
import { COLORES, formatear } from '@/components/analisis/formato';
import { BarraApilada, Kpi, Panel, pct, tonoResponsabilidad } from '@/components/analisis/Desglose';

export const metadata: Metadata = { title: 'Análisis operativo · Seguridad Patrimonial' };
export const dynamic = 'force-dynamic';

type Busqueda = Promise<{ [k: string]: string | string[] | undefined }>;
const uno = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v);

const aBarras = (r: FilaRanking[]): DatoBarra[] =>
  r.map((x) => ({ etiqueta: x.operador, valor: x.valor, extra: x.extra, detalle: x.detalle }));

function enlacePestana(clave: PestanaAnalisis, f: Filtros) {
  const q = new URLSearchParams({ tab: clave });
  // Al cambiar de pestaña el período vuelve a su valor por defecto (Incidencias: Este mes;
  // Cámaras, Velocidad y Estadías: Últimos 90 días). Zona, área, operador y tipos se conservan.
  if (clave !== 'seguimiento' && clave !== 'areas') {
    if (f.zona) q.set('zona', f.zona);
    if (f.area && clave === 'incidencias') q.set('area', f.area);
    if (f.operador) q.set('operador', f.operador);
    if (clave === 'incidencias') f.tipos.forEach((t) => q.append('tipo', t));
  }
  return `/analisis?${q}`;
}

export default async function PaginaAnalisis({ searchParams }: { searchParams: Busqueda }) {
  await exigirRuta('/analisis');
  const sp = await searchParams;
  const pestana = normalizarPestana(uno(sp.tab));
  const filtros = normalizarFiltrosOperativos({
    desde: uno(sp.desde), hasta: uno(sp.hasta), zona: uno(sp.zona), area: uno(sp.area), operador: uno(sp.operador), tipo: sp.tipo
  }, pestana);

  let contenido: React.ReactNode;
  let areas: string[] | null = null;
  let tipos: string[] | null = null;
  try {
    if (pestana === 'seguimiento') {
      contenido = <SeguimientoEnVivo inicial={await analisisSeguimiento()} />;
    } else if (pestana === 'areas') {
      const f = {
        desde: filtros.desde, hasta: filtros.hasta, area: filtros.area, tipo: filtros.tipos[0] ?? null,
        estado: uno(sp.estado) || null, cumplimiento: uno(sp.cumplimiento) || null
      };
      contenido = <TiemposPorArea d={await analisisTiemposArea(f)} filtros={f} />;
    } else {
      const opciones = opcionesFiltros().catch(() => ({ operadores: [] as string[], areas: [] as string[] }));
      let cuerpo: React.ReactNode;
      if (pestana === 'incidencias') {
        const d = await analisisIncidencias(filtros);
        areas = [...d.areas, SIN_AREA_ANALISIS];
        if (filtros.area && !areas.some((a) => a.toLowerCase() === filtros.area!.toLowerCase())) areas.push(filtros.area);
        tipos = [...new Set([...d.tipos, ...filtros.tipos])];
        cuerpo = <VistaIncidencias d={d} />;
      } else if (pestana === 'camaras') cuerpo = <VistaCamaras d={await analisisCamaras(filtros)} />;
      else if (pestana === 'velocidad') cuerpo = <VistaVelocidad d={await analisisVelocidad(filtros)} />;
      else cuerpo = <VistaEstadias d={await analisisEstadias(filtros)} />;
      const { operadores } = await opciones;
      contenido = (
        <>
          <FiltrosOperativos
            pestana={pestana}
            valores={filtros}
            zonas={ZONAS}
            areas={areas}
            operadores={operadores}
            tipos={tipos}
          />
          <div className="mt-4 space-y-4">{cuerpo}</div>
        </>
      );
    }
  } catch (error) {
    unstable_rethrow(error);
    if (!(error instanceof ErrorServicio) || error.codigo === 'BASE_DE_DATOS') console.error('[analisis]', error);
    contenido = (
      <div className="max-w-xl rounded-tarjeta border border-critico-borde bg-critico-fondo p-5 text-critico-texto">
        {error instanceof ErrorServicio && error.codigo !== 'BASE_DE_DATOS'
          ? error.message
          : 'No se pudieron calcular los indicadores. Intenta de nuevo en unos momentos.'}
      </div>
    );
  }

  return (
    <main className="px-4 py-5 lg:px-5">
      <header>
        <h1 className="text-[30px] font-bold leading-tight tracking-tight">Análisis operativo</h1>
        <p className="text-[15px] text-tinta-suave">Indicadores y tendencias de la operación</p>
      </header>

      <nav aria-label="Secciones de análisis" className="mt-4 flex flex-wrap gap-2">
        {PESTANAS_ANALISIS.map((p) => {
          const activa = p.clave === pestana;
          return (
            <PestanaEnlace key={p.clave} href={enlacePestana(p.clave, filtros)} activa={activa}>
              {p.nombre}
            </PestanaEnlace>
          );
        })}
      </nav>

      <div className="mt-4">{contenido}</div>
    </main>
  );
}

/* ───────────────────────── Incidencias ───────────────────────── */

function ResumenPercances({ titulo, p }: { titulo: string; p: DatosIncidencias['percances']['actual'] }) {
  return (
    <span className="block">
      <b className="text-tinta">{titulo}</b> ({p.rango}): <b className="whitespace-nowrap text-critico-texto">{formatear(p.total.con)} con costo</b> ·{' '}
      <b className="whitespace-nowrap text-exito-texto">{formatear(p.total.sin)} sin costo</b> · <span className="whitespace-nowrap">{formatear(p.total.sinDato)} sin dictamen</span>
    </span>
  );
}

function VistaIncidencias({ d }: { d: DatosIncidencias }) {
  const { kpis, fiscal } = d;
  return (
    <>
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-5">
        <Kpi titulo="Total de incidencias" valor={formatear(kpis.total)}
          detalle={`${formatear(kpis.abiertas)} abiertas · ${formatear(kpis.cerradas)} cerradas`} clase="border-borde bg-superficie" />
        <Kpi titulo="Críticas" valor={formatear(kpis.criticas)} detalle={`${pct(kpis.criticas, kpis.total)} del total`}
          clase="border-critico-borde bg-critico-fondo text-critico-texto" />
        <Kpi titulo="Operadores involucrados" valor={formatear(kpis.operadores)} detalle="Operadores distintos en el período"
          clase="border-marca-100 bg-marca-50" />
        <Kpi titulo="Generaron costo" valor={formatear(kpis.conCosto)}
          detalle={`${pct(kpis.conCosto, kpis.total)} del total generó costo`} clase="border-alerta-borde bg-alerta-fondo text-alerta-texto" />
        <Kpi titulo="Siniestros" valor={formatear(kpis.siniestros)}
          detalle={`Números distintos en ${formatear(kpis.incidenciasConSiniestro)} incidencias`} clase="border-borde bg-superficie-suave sm:col-span-2 xl:col-span-1" />
      </div>

      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2 xl:grid-cols-4">
        <Panel
          className="lg:col-span-2"
          titulo="Comparativo por año operativo"
          detalle={<>Ciclos del 30 de junio al 29 de junio · <b className="text-tinta">{fiscal.anterior.etiqueta}</b> ({fiscal.anterior.rango}): {formatear(fiscal.anterior.total)} ·{' '}
            <b className="text-tinta">{fiscal.actual.etiqueta}</b> ({fiscal.actual.rango}): {formatear(fiscal.actual.total)} a la fecha. Refleja los filtros activos excepto rango de fechas.</>}
        >
          <BarrasAgrupadas
            alto={300}
            etiquetas={fiscal.meses}
            series={[
              { nombre: `${fiscal.anterior.etiqueta} (${fiscal.anterior.rango})`, valores: fiscal.anterior.valores, color: '#9db8fb' },
              { nombre: `${fiscal.actual.etiqueta} (${fiscal.actual.rango})`, valores: fiscal.actual.valores, color: COLORES.marca }
            ]}
            vacio="Sin incidencias en los dos últimos ciclos."
          />
        </Panel>
        <Panel titulo="Siniestralidad y responsabilidad"
          detalle={<>Índice de siniestralidad: <b className="text-tinta">{pct(kpis.incidenciasConSiniestro, kpis.total)}</b> de las incidencias tienen número de siniestro.</>}>
          <h4 className="mt-4 text-sm font-semibold uppercase tracking-wide text-tinta-suave">Responsabilidad en siniestros</h4>
          <BarraApilada datos={d.responsabilidad} tono={tonoResponsabilidad} vacio="Sin siniestros en el período." />
        </Panel>
        <Panel titulo="Percances con costo vs. sin costo"
          detalle={<>Incidencias tipo Percance
            <ResumenPercances titulo="Actual" p={d.percances.actual} />
            <ResumenPercances titulo="Año anterior" p={d.percances.anterior} /></>}>
          <BarrasAnuales
            alto={300}
            meses={d.percances.actual.meses}
            mesesAnterior={d.percances.anterior.meses}
            series={[
              { nombre: 'Con costo', actual: d.percances.actual.conCosto, anterior: d.percances.anterior.conCosto, color: COLORES.critico, colorAnterior: '#f6c4c4' },
              { nombre: 'Sin costo', actual: d.percances.actual.sinCosto, anterior: d.percances.anterior.sinCosto, color: COLORES.exito, colorAnterior: '#bfe3cb' },
              { nombre: 'Sin dictamen', actual: d.percances.actual.sinDato, anterior: d.percances.anterior.sinDato, color: COLORES.gris, colorAnterior: '#e6ebf1' }
            ]}
            vacio="Sin percances en el período ni en el año anterior."
          />
        </Panel>
      </div>

      <div className="grid grid-cols-1 gap-4 lg:grid-cols-3">
        <Panel titulo="Tendencia mensual de incidencias"
          detalle={<>Enero a diciembre de <b className="text-tinta">{d.tendencia.anio}</b>: {formatear(d.tendencia.total)} incidencias. Refleja los filtros activos excepto rango de fechas.{d.sinFecha ? ` ${formatear(d.sinFecha)} sin fecha válida no se grafican.` : ''}</>}>
          <LineaTendencia etiquetas={d.tendencia.meses.map((t) => t.mes)} valores={d.tendencia.meses.map((t) => t.valor)}
            vacio={`Sin incidencias en ${d.tendencia.anio}.`} />
        </Panel>
        <Panel titulo="Total por tipo de incidencia" detalle="Distribución por tipo de evento, de mayor a menor">
          <BarrasHorizontales datos={d.porTipo} nombreValor="Incidencias" vacio="Sin incidencias en el período." />
        </Panel>
        <Panel titulo="Top 10 operadores con mayor reincidencia" detalle="Incidencias por operador y cuántas fueron críticas">
          <BarrasHorizontales datos={aBarras(d.topOperadores)} nombreValor="Incidencias"
            desglose={{ nombre: 'Críticas', color: COLORES.critico, resto: 'No críticas' }} vacio="Sin incidencias con operador." />
        </Panel>
      </div>

      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        <Panel className="flex flex-col" titulo="Mapa de calor de incidencias"
          detalle={<>{formatear(d.mapa.exactas)} con coordenadas GPS · {formatear(d.mapa.aproximadas)} ubicadas por la dirección capturada (aproximado) · {formatear(d.mapa.sinUbicar)} sin ubicar</>}>
          <div className="mt-auto pt-3"><MapaAnalisis puntos={d.mapa.puntos} alto={460} /></div>
        </Panel>

        <Panel className="flex flex-col" titulo="Concentración por día y horario"
          detalle={`Lunes a domingo × 00:00 a 23:00 h (hora de México)${d.matriz.sinHora ? ` · ${formatear(d.matriz.sinHora)} incidencias sin hora no se incluyen` : ''}`}>
          <div className="mt-auto pt-3"><MatrizDiaHora celdas={d.matriz.celdas} max={d.matriz.max} alto={460} /></div>
        </Panel>
      </div>

      <HallazgosPatrones />
    </>
  );
}

/* ───────────────────────── Cámaras ───────────────────────── */

function VistaCamaras({ d }: { d: DatosCamaras }) {
  if (!d.disponible) return <Aviso>No se pudo consultar la información de cámaras.</Aviso>;
  const cumple = d.general !== null && d.general >= d.meta;
  return (
    <>
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <section className={`rounded-tarjeta border p-4 sm:col-span-2 ${cumple ? 'border-exito-borde bg-exito-fondo text-exito-texto' : 'border-critico-borde bg-critico-fondo text-critico-texto'}`}>
          <p className="text-[17px] font-medium">% general de cumplimiento</p>
          <div className="mt-1 flex items-end gap-3">
            <p className="text-5xl font-bold tabular-nums">{formatear(d.general, 'pct')}</p>
            <p className="pb-1.5 text-sm font-semibold">Meta {d.meta}% · {cumple ? 'cumple' : 'debajo de la meta'}</p>
          </div>
          <div className="relative mt-3 h-3 rounded-full bg-white/70">
            <div className={`h-full rounded-full ${cumple ? 'bg-exito-texto' : 'bg-critico-texto'}`} style={{ width: `${Math.min(100, d.general ?? 0)}%` }} />
            <span className="absolute -top-1 h-5 w-0.5 bg-tinta" style={{ left: `${d.meta}%` }} title={`Meta ${d.meta}%`} />
          </div>
          <p className="mt-1.5 text-sm opacity-80">Promedio de visibilidad de {formatear(d.evaluaciones)} operadores / unidades ({formatear(d.semanasEvaluadas)} {d.semanasEvaluadas === 1 ? 'semana evaluada' : 'semanas evaluadas'})</p>
        </section>
        <Kpi titulo="Evaluaciones en meta" valor={pct(d.cumplenMeta, d.evaluaciones)}
          detalle={`${formatear(d.cumplenMeta)} de ${formatear(d.evaluaciones)} operadores / unidades con ≥ ${META_VISIBILIDAD}% de visibilidad`} clase="border-marca-100 bg-marca-50" />
        <Kpi titulo="Unidades evaluadas" valor={formatear(d.evaluaciones)} detalle={d.sinSemanas ? 'Aún no hay semanas de visibilidad registradas' : 'Operadores / unidades con al menos 1 semana válida'} clase="border-borde bg-superficie" />
      </div>

      <div className="grid grid-cols-1 gap-4 lg:grid-cols-3">
        <Panel titulo="Distribución de % de visibilidad" detalle="Operadores / unidades por su % de cumplimiento (semanas sin «Obstruida» ÷ semanas válidas)">
          <p className="mt-2 text-center text-xs font-semibold text-tinta">% Visibilidad de las cámaras</p>
          <Dona datos={d.distribucion} alto={ALTO_CAMARAS} vacio="Sin semanas de visibilidad válidas." />
        </Panel>
        <Panel titulo="Tendencia semanal de visibilidad" detalle={`% de registros válidos sin «Obstruida» por semana frente a la meta del ${META_VISIBILIDAD}%`}>
          <div className="mt-3">
            <LineaTendencia
              etiquetas={d.semanas.map((s) => s.semana)}
              valores={d.semanas.map((s) => s.promedio)}
              formato="pct" nombre="Visibilidad" min={0} max={100} alto={ALTO_CAMARAS}
              meta={{ valor: META_VISIBILIDAD, etiqueta: `Meta ${META_VISIBILIDAD}%` }}
              vacio={d.sinSemanas ? 'Aún no hay semanas de visibilidad registradas.' : 'Sin semanas de visibilidad válidas.'}
            />
          </div>
        </Panel>
        <Panel titulo="Top 10 operadores con baja visibilidad / cámaras cubiertas"
          detalle="Menor % de cumplimiento primero · barra por semanas válidas">
          <TopVisibilidad filas={d.top} />
        </Panel>
      </div>
      {d.zonaNoAplica && <Aviso>La información de cámaras no incluye ubicación: el filtro de Zona no se aplica en esta pestaña.</Aviso>}
    </>
  );
}

/** Alto de la dona y la tendencia, para que las 3 tarjetas de Cámaras queden parejas. */
const ALTO_CAMARAS = 330;

/**
 * Top 10 de baja visibilidad: cada fila muestra el % de cumplimiento y una barra
 * dividida por semanas válidas (rojo = «Obstruida», verde = limpia), de modo que
 * un operador en 0 % se ve con la barra completa en rojo y no vacía.
 */
function TopVisibilidad({ filas }: { filas: FilaRanking[] }) {
  if (!filas.length) {
    return <p className="flex h-[330px] items-center justify-center text-sm text-tinta-suave">Ningún operador con semanas «Obstruida».</p>;
  }
  return (
    <>
      <div className="mt-2 flex justify-end gap-3 text-xs text-tinta-suave">
        <span className="inline-flex items-center gap-1"><span className="size-2.5 rounded-sm" style={{ background: COLORES.critico }} />Obstruida</span>
        <span className="inline-flex items-center gap-1"><span className="size-2.5 rounded-sm" style={{ background: COLORES.exito }} />Limpia</span>
      </div>
      <ol className="mt-2 space-y-2">
        {filas.map((f) => {
          const obstruidas = f.extra ?? 0;
          const validas = f.total ?? obstruidas;
          const anchoObs = validas ? (obstruidas / validas) * 100 : 0;
          const pctTexto = `${new Intl.NumberFormat('es-MX', { maximumFractionDigits: 2 }).format(f.valor)}%`;
          return (
            <li key={f.operador} title={f.detalle ?? f.operador}>
              <div className="flex items-baseline justify-between gap-2 text-xs">
                <span className="truncate font-medium text-tinta">{f.operador}</span>
                <span className="shrink-0 tabular-nums text-tinta-suave">
                  <b className={f.valor < META_VISIBILIDAD ? 'text-critico-texto' : 'text-tinta'}>{pctTexto}</b> · {obstruidas}/{validas} obstruidas
                </span>
              </div>
              <div className="mt-1 flex h-2.5 overflow-hidden rounded-full bg-superficie-suave">
                <div style={{ width: `${anchoObs}%`, background: COLORES.critico }} />
                <div style={{ width: `${100 - anchoObs}%`, background: COLORES.exito }} />
              </div>
            </li>
          );
        })}
      </ol>
    </>
  );
}

/* ───────────────────────── Velocidad ───────────────────────── */

function VistaVelocidad({ d }: { d: DatosVelocidad }) {
  if (!d.disponible) return <Aviso>No se pudo consultar la información de velocidad.</Aviso>;
  return (
    <>
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <Kpi titulo="Total de eventos" valor={formatear(d.total)} detalle="Eventos de velocidad registrados en el rango" clase="border-borde bg-superficie" />
        <Kpi titulo="Velocidad máxima registrada" valor={formatear(d.maxima?.kmh, 'kmh')}
          detalle={d.maxima ? `${d.maxima.unidad} · ${d.maxima.operador} · ${d.maxima.fecha}` : 'Sin velocidades registradas'}
          clase="border-critico-borde bg-critico-fondo text-critico-texto" />
        <Kpi titulo={`Excesos críticos (> ${UMBRAL_VELOCIDAD} km/h)`} valor={formatear(d.criticos)}
          detalle={`${pct(d.criticos, d.total)} de los eventos`} clase="border-alerta-borde bg-alerta-fondo text-alerta-texto" />
        <Kpi titulo="Velocidad promedio" valor={formatear(d.promedio, 'kmh')} detalle="De los eventos con velocidad" clase="border-marca-100 bg-marca-50" />
      </div>

      <VelocidadInteractiva puntos={d.puntos} marcadores={d.marcadores} sinCoordenadas={d.sinCoordenadas}
        topReincidencia={d.topReincidencia} topMaxima={d.topMaxima} topSitios={d.topSitios}
        porOperador={d.porOperador} porSitio={d.porSitio} umbral={UMBRAL_VELOCIDAD} />
    </>
  );
}

/* ───────────────────────── Estadías ───────────────────────── */

function VistaEstadias({ d }: { d: DatosEstadias }) {
  if (!d.disponible) return <Aviso>No se pudo consultar la información de estadías.</Aviso>;
  return (
    <>
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <Kpi titulo={d.todas ? 'Estadías registradas' : 'Estadías no autorizadas'} valor={formatear(d.todas ? d.registradas : d.noAutorizadas)}
          detalle={d.todas ? 'No se identificó autorización: se analizan todas' : `${pct(d.noAutorizadas, d.registradas)} de ${formatear(d.registradas)} estadías`}
          clase="border-critico-borde bg-critico-fondo text-critico-texto" />
        <Kpi valorLargo titulo="Estadía de mayor duración"
          valor={d.mayorEstadia ? `Duración: ${formatear(d.mayorEstadia.min, 'hmm')}` : '—'}
          detalle={d.mayorEstadia
            ? [d.mayorEstadia.operador, d.mayorEstadia.unidad ? `Unidad ${d.mayorEstadia.unidad}` : null, d.mayorEstadia.lugar, d.mayorEstadia.fecha].filter(Boolean).join(' · ')
            : 'Sin duraciones registradas'}
          clase="border-marca-100 bg-marca-50" />
        <Kpi titulo="Estado con mayor incidencia" valor={d.estadoTop?.etiqueta ?? '—'}
          detalle={d.estadoTop ? `${formatear(d.estadoTop.valor)} estadías` : 'Sin estado identificado'} clase="border-alerta-borde bg-alerta-fondo text-alerta-texto" />
        <Kpi titulo="En zona de riesgo" valor={formatear(d.riesgo.total)} detalle='Estadías en zonas clasificadas de riesgo' clase="border-borde bg-superficie" />
      </div>

      <EstadiasInteractivas riesgo={d.riesgo} topReincidencia={d.topReincidencia} topIndividuales={d.topIndividuales} topAcumuladas={d.topAcumuladas}
        topCercanas={d.topCercanas} porOperador={d.porOperador} porEstado={d.porEstado} distanciaCercana={DISTANCIA_CERCANA_M} />
    </>
  );
}

function Aviso({ children }: { children: React.ReactNode }) {
  return (
    <p className="flex gap-2 rounded-lg bg-marca-50 px-3 py-2.5 text-sm text-tinta-suave">
      <Info className="mt-0.5 size-4 shrink-0 text-marca-500" aria-hidden />
      <span>{children}</span>
    </p>
  );
}
