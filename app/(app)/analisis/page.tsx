import type { Metadata } from 'next';
import Link from 'next/link';
import { unstable_rethrow } from 'next/navigation';
import { Info, MapPinned } from 'lucide-react';
import {
  DISTANCIA_CERCANA_M, ErrorServicio, META_VISIBILIDAD, PESTANAS_ANALISIS, SIN_AREA_ANALISIS, UMBRAL_VELOCIDAD, ZONAS,
  analisisCamaras, analisisEstadias, analisisIncidencias, analisisSeguimiento, analisisVelocidad,
  normalizarFiltrosOperativos, normalizarPestana, opcionesFiltros,
  type DatosCamaras, type DatosEstadias, type DatosIncidencias, type DatosVelocidad, type FilaRanking,
  type FiltrosOperativos as Filtros, type PestanaAnalisis
} from '@/lib/services';
import { FiltrosOperativos } from '@/components/analisis/FiltrosOperativos';
import { HallazgosPatrones } from '@/components/analisis/HallazgosPatrones';
import { SeguimientoEnVivo } from '@/components/analisis/SeguimientoEnVivo';
import { MapaAnalisis } from '@/components/analisis/MapaAnalisis';
import {
  BarrasAgrupadas, BarrasHorizontales, Dona, LineaTendencia, MatrizDiaHora, type DatoBarra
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
  if (clave !== 'seguimiento') {
    q.set('desde', f.desde);
    q.set('hasta', f.hasta);
    if (f.zona) q.set('zona', f.zona);
    if (f.area && clave === 'incidencias') q.set('area', f.area);
    if (f.operador) q.set('operador', f.operador);
  }
  return `/analisis?${q}`;
}

export default async function PaginaAnalisis({ searchParams }: { searchParams: Busqueda }) {
  const sp = await searchParams;
  const pestana = normalizarPestana(uno(sp.tab));
  const filtros = normalizarFiltrosOperativos({
    desde: uno(sp.desde), hasta: uno(sp.hasta), zona: uno(sp.zona), area: uno(sp.area), operador: uno(sp.operador)
  });

  let contenido: React.ReactNode;
  let areas: string[] | null = null;
  try {
    if (pestana === 'seguimiento') {
      contenido = <SeguimientoEnVivo inicial={await analisisSeguimiento()} />;
    } else {
      const opciones = opcionesFiltros().catch(() => ({ operadores: [] as string[], areas: [] as string[] }));
      let cuerpo: React.ReactNode;
      if (pestana === 'incidencias') {
        const d = await analisisIncidencias(filtros);
        areas = [...d.areas, SIN_AREA_ANALISIS];
        if (filtros.area && !areas.some((a) => a.toLowerCase() === filtros.area!.toLowerCase())) areas.push(filtros.area);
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
            <Link
              key={p.clave}
              href={enlacePestana(p.clave, filtros)}
              aria-current={activa ? 'page' : undefined}
              scroll={false}
              className={`rounded-xl border px-5 py-2 text-sm font-semibold shadow-sm transition-colors ${
                activa ? 'border-marca-500 bg-marca-500 text-white' : 'border-borde bg-superficie text-tinta hover:bg-marca-50'
              }`}
            >
              {p.nombre}
            </Link>
          );
        })}
      </nav>

      <div className="mt-4">{contenido}</div>
    </main>
  );
}

/* ───────────────────────── Incidencias ───────────────────────── */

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
          detalle={`${pct(kpis.conCosto, kpis.total)} con "GENERO COSTO" = Con costo`} clase="border-alerta-borde bg-alerta-fondo text-alerta-texto" />
        <Kpi titulo="Siniestros" valor={formatear(kpis.siniestros)}
          detalle={`Números distintos en ${formatear(kpis.incidenciasConSiniestro)} incidencias`} clase="border-borde bg-superficie-suave sm:col-span-2 xl:col-span-1" />
      </div>

      <div className="grid grid-cols-1 gap-4 xl:grid-cols-[minmax(0,1fr)_minmax(300px,380px)]">
        <Panel
          titulo="Comparativo por año operativo"
          detalle={<>Ciclos del 30 de junio al 29 de junio · <b className="text-tinta">{fiscal.anterior.etiqueta}</b> ({fiscal.anterior.rango}): {formatear(fiscal.anterior.total)} ·{' '}
            <b className="text-tinta">{fiscal.actual.etiqueta}</b> ({fiscal.actual.rango}): {formatear(fiscal.actual.total)} a la fecha. No depende del rango de fechas.</>}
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
      </div>

      <div className="grid grid-cols-1 gap-4 xl:grid-cols-2">
        <Panel titulo="Tendencia mensual de incidencias"
          detalle={d.sinFecha ? `${formatear(d.sinFecha)} incidencias sin FECHA legible no se grafican.` : undefined}>
          <LineaTendencia etiquetas={d.tendencia.map((t) => t.mes)} valores={d.tendencia.map((t) => t.valor)} vacio="Sin incidencias en el período." />
        </Panel>
        <Panel titulo="Total por tipo de incidencia" detalle="Columna INCIDENCIA, de mayor a menor">
          <BarrasHorizontales datos={d.porTipo} nombreValor="Incidencias" vacio="Sin incidencias en el período." />
        </Panel>
      </div>

      <div className="grid grid-cols-1 gap-4 xl:grid-cols-2">
        <Panel titulo="Percances con costo vs. sin costo"
          detalle={<>Incidencias tipo Percance según &quot;GENERO COSTO&quot; · <b className="text-critico-texto">{formatear(d.percances.total.con)} con costo</b> ·{' '}
            <b className="text-exito-texto">{formatear(d.percances.total.sin)} sin costo</b> · {formatear(d.percances.total.sinDato)} sin dictamen</>}>
          <BarrasAgrupadas
            apiladas
            alto={300}
            etiquetas={d.percances.meses}
            series={[
              { nombre: 'Con costo', valores: d.percances.conCosto, color: COLORES.critico },
              { nombre: 'Sin costo', valores: d.percances.sinCosto, color: COLORES.exito },
              { nombre: 'Sin dictamen', valores: d.percances.sinDato, color: COLORES.gris }
            ]}
            vacio="Sin percances en el período."
          />
        </Panel>
        <Panel titulo="Top 10 operadores con mayor reincidencia" detalle="Incidencias por operador y cuántas fueron críticas">
          <BarrasHorizontales datos={aBarras(d.topOperadores)} nombreValor="Incidencias"
            desglose={{ nombre: 'Críticas', color: COLORES.critico, resto: 'No críticas' }} vacio="Sin incidencias con operador." />
        </Panel>
      </div>

      <Panel titulo="Mapa de calor de incidencias"
        detalle={<>{formatear(d.mapa.exactas)} con COORDENADAS · {formatear(d.mapa.aproximadas)} ubicadas por texto de UBICACION (aproximado) · {formatear(d.mapa.sinUbicar)} sin ubicar</>}>
        <div className="mt-3"><MapaAnalisis puntos={d.mapa.puntos} alto={460} /></div>
      </Panel>

      <Panel titulo="Concentración por día y horario"
        detalle={`Lunes a domingo × 00:00 a 23:00 h (hora de México)${d.matriz.sinHora ? ` · ${formatear(d.matriz.sinHora)} incidencias sin hora no se incluyen` : ''}`}>
        <MatrizDiaHora celdas={d.matriz.celdas} max={d.matriz.max} />
      </Panel>

      <HallazgosPatrones />
    </>
  );
}

/* ───────────────────────── Cámaras ───────────────────────── */

function VistaCamaras({ d }: { d: DatosCamaras }) {
  if (!d.disponible) return <Aviso>No se pudo leer la tabla CAMARAS.</Aviso>;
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
          <p className="mt-1.5 text-sm opacity-80">Promedio de visibilidad de {formatear(d.evaluaciones)} evaluaciones semanales</p>
        </section>
        <Kpi titulo="Evaluaciones en meta" valor={pct(d.cumplenMeta, d.evaluaciones)}
          detalle={`${formatear(d.cumplenMeta)} de ${formatear(d.evaluaciones)} con ≥ ${META_VISIBILIDAD}% de visibilidad`} clase="border-marca-100 bg-marca-50" />
        <Kpi titulo="Unidades evaluadas" valor={formatear(d.unidades)} detalle={d.sinSemanas ? 'Sin columnas semanales: % general por registro' : 'Unidades con visibilidad en el rango'} clase="border-borde bg-superficie" />
      </div>

      <div className="grid grid-cols-1 gap-4 xl:grid-cols-[minmax(0,5fr)_minmax(0,7fr)]">
        <Panel titulo="Distribución de % de visibilidad" detalle="Cuántas evaluaciones (unidad × semana) caen en cada nivel de visibilidad">
          <p className="mt-2 text-center text-xs font-semibold text-tinta">% Visibilidad de las cámaras</p>
          <Dona datos={d.distribucion} alto={380} vacio="Sin evaluaciones de cámaras en el rango." />
        </Panel>
        <Panel titulo="Tendencia semanal de visibilidad" detalle={`Promedio por semana frente a la meta del ${META_VISIBILIDAD}%`}>
          <LineaTendencia
            etiquetas={d.semanas.map((s) => s.semana)}
            valores={d.semanas.map((s) => s.promedio)}
            formato="pct" nombre="Visibilidad" min={0} max={100} alto={380}
            meta={{ valor: META_VISIBILIDAD, etiqueta: `Meta ${META_VISIBILIDAD}%` }}
            vacio={d.sinSemanas ? 'CAMARAS no tiene columnas "Visibilidad Sxx".' : 'Sin semanas evaluadas dentro del rango de fechas.'}
          />
        </Panel>
      </div>

      <Panel titulo="Top 10 operadores con baja visibilidad / cámaras cubiertas"
        detalle={`Semanas por debajo del ${META_VISIBILIDAD}% por conductor principal (resaltadas las semanas en 0%)`}>
        <BarrasHorizontales datos={aBarras(d.top)} nombreValor="Semanas bajo meta"
          desglose={{ nombre: 'Semanas en 0%', color: COLORES.critico, resto: 'Bajo meta' }} vacio="Ningún operador por debajo de la meta." />
      </Panel>
      {d.zonaNoAplica && <Aviso>CAMARAS no tiene ubicación: el filtro de Zona no se aplica en esta pestaña.</Aviso>}
    </>
  );
}

/* ───────────────────────── Velocidad ───────────────────────── */

function VistaVelocidad({ d }: { d: DatosVelocidad }) {
  if (!d.disponible) return <Aviso>No se pudo leer la tabla VELOCIDADES.</Aviso>;
  return (
    <>
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <Kpi titulo="Total de eventos" valor={formatear(d.total)} detalle="Registros de VELOCIDADES en el rango" clase="border-borde bg-superficie" />
        <Kpi titulo="Velocidad máxima registrada" valor={formatear(d.maxima?.kmh, 'kmh')}
          detalle={d.maxima ? `${d.maxima.unidad} · ${d.maxima.operador} · ${d.maxima.fecha}` : 'Sin velocidades registradas'}
          clase="border-critico-borde bg-critico-fondo text-critico-texto" />
        <Kpi titulo={`Excesos críticos (> ${UMBRAL_VELOCIDAD} km/h)`} valor={formatear(d.criticos)}
          detalle={`${pct(d.criticos, d.total)} de los eventos`} clase="border-alerta-borde bg-alerta-fondo text-alerta-texto" />
        <Kpi titulo="Velocidad promedio" valor={formatear(d.promedio, 'kmh')} detalle="De los eventos con velocidad" clase="border-marca-100 bg-marca-50" />
      </div>

      <Panel titulo="Mapa de calor y puntos críticos"
        detalle={<>Calor con Latitud/Longitud de todos los eventos · <b className="text-critico-texto">● rojo: excesos &gt; {UMBRAL_VELOCIDAD} km/h</b> (clic para ver detalle){d.sinCoordenadas ? ` · ${formatear(d.sinCoordenadas)} sin coordenadas` : ''}</>}>
        <div className="mt-3"><MapaAnalisis puntos={d.puntos} marcadores={d.marcadores} colorMarcador="#dc0000" alto={480} /></div>
      </Panel>

      <div className="grid grid-cols-1 gap-4 xl:grid-cols-3">
        <Panel titulo="Top 10 operadores con más reincidencias" detalle={`Eventos de exceso por operador (resaltados > ${UMBRAL_VELOCIDAD} km/h)`}>
          <BarrasHorizontales datos={aBarras(d.topReincidencia)} nombreValor="Eventos"
            desglose={{ nombre: `> ${UMBRAL_VELOCIDAD} km/h`, color: COLORES.critico, resto: 'Otros excesos' }} vacio="Sin eventos." />
        </Panel>
        <Panel titulo="Top 10 velocidades máximas" detalle="MAX(Velocidad) por operador">
          <BarrasHorizontales datos={aBarras(d.topMaxima)} nombreValor="Velocidad máxima" formato="kmh" color={COLORES.critico} vacio="Sin velocidades." />
        </Panel>
        <Panel titulo="Top 10 tramos / sitios" detalle="Columna Sitio con más excesos">
          <BarrasHorizontales datos={d.topSitios.map((s) => ({ etiqueta: s.etiqueta, valor: s.valor, extra: s.criticos }))} nombreValor="Eventos"
            desglose={{ nombre: `> ${UMBRAL_VELOCIDAD} km/h`, color: COLORES.critico, resto: 'Otros excesos' }} vacio="Sin sitios registrados." />
        </Panel>
      </div>
    </>
  );
}

/* ───────────────────────── Estadías ───────────────────────── */

function VistaEstadias({ d }: { d: DatosEstadias }) {
  if (!d.disponible) return <Aviso>No se pudo leer la tabla ESTADIAS.</Aviso>;
  return (
    <>
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <Kpi titulo={d.todas ? 'Estadías registradas' : 'Estadías no autorizadas'} valor={formatear(d.todas ? d.registradas : d.noAutorizadas)}
          detalle={d.todas ? 'No se identificó autorización: se analizan todas' : `${pct(d.noAutorizadas, d.registradas)} de ${formatear(d.registradas)} estadías`}
          clase="border-critico-borde bg-critico-fondo text-critico-texto" />
        <Kpi titulo="Tiempo promedio de detención" valor={formatear(d.promedioMin, 'hmm')} detalle="Duracion (min) promedio" clase="border-marca-100 bg-marca-50" />
        <Kpi titulo="Estado con mayor incidencia" valor={d.estadoTop?.etiqueta ?? '—'}
          detalle={d.estadoTop ? `${formatear(d.estadoTop.valor)} estadías` : 'Sin estado identificado'} clase="border-alerta-borde bg-alerta-fondo text-alerta-texto" />
        <Kpi titulo="En zona de riesgo" valor={formatear(d.riesgo.total)} detalle='"Tipo de Zona" marcada como riesgo' clase="border-borde bg-superficie" />
      </div>

      <Panel titulo="Mapa de calor: estadías en zona de riesgo"
        detalle={<><MapPinned className="mr-1 inline size-4" aria-hidden />Filtrado por &quot;Tipo de Zona&quot; de riesgo · ● naranja: estadía (clic para detalle){d.riesgo.sinCoordenadas ? ` · ${formatear(d.riesgo.sinCoordenadas)} sin coordenadas` : ''}</>}>
        <div className="mt-3"><MapaAnalisis puntos={d.riesgo.puntos} marcadores={d.riesgo.marcadores} colorMarcador="#ea580c" alto={460} /></div>
      </Panel>

      <div className="grid grid-cols-1 gap-4 xl:grid-cols-2">
        <Panel titulo="Estadías por Estado de la República" detalle="Columna Estado o, si no es un estado, por coordenadas">
          <BarrasHorizontales datos={d.porEstado} nombreValor="Estadías" vacio="Sin estadías en el rango." altoFila={26} />
        </Panel>
        <Panel titulo="Top 10 operadores que más reinciden en detenerse" detalle="Conteo de estadías no autorizadas">
          <BarrasHorizontales datos={aBarras(d.topReincidencia)} nombreValor="Estadías" vacio="Sin estadías." />
        </Panel>
      </div>

      <div className="grid grid-cols-1 gap-4 xl:grid-cols-2">
        <Panel titulo="Top 10 estadías más prolongadas" detalle='Mayor "Duracion (min)" por operador (h:mm)'>
          <BarrasHorizontales datos={aBarras(d.topProlongadas)} nombreValor="Duración máxima" formato="hmm" color={COLORES.alerta} vacio="Sin duraciones registradas." />
        </Panel>
        <Panel titulo={`Top 10 reincidencias dentro de los primeros ${DISTANCIA_CERCANA_M} m`} detalle={`"Distancia al sitio (m)" < ${DISTANCIA_CERCANA_M}`}>
          <BarrasHorizontales datos={aBarras(d.topCercanas)} nombreValor="Estadías" vacio={`Sin estadías a menos de ${DISTANCIA_CERCANA_M} m.`} />
        </Panel>
      </div>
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
