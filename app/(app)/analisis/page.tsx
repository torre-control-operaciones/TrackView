import type { Metadata } from 'next';
import { unstable_rethrow } from 'next/navigation';
import { Gauge, Info, Timer } from 'lucide-react';
import {
  ErrorServicio, PERIODOS_ANALISIS, SIN_AREA_ANALISIS, normalizarFiltrosAnalisis, obtenerAnalisis, type Analisis
} from '@/lib/services';
import { IconoTarjeta, Tarjeta, formatoFecha } from '@/components/ficha-360/comunes';
import { GraficaTendencia } from '@/components/graficas/GraficaTendencia';
import { FiltrosAnalisis } from '@/components/analisis/FiltrosAnalisis';
import { HallazgosPatrones } from '@/components/analisis/HallazgosPatrones';
import {
  BarraApilada, Barras, Kpi, Panel, duracion, fmt, pct, tonoCosto, tonoResponsabilidad
} from '@/components/analisis/Desglose';

export const metadata: Metadata = { title: 'Análisis · Seguridad Patrimonial' };
export const dynamic = 'force-dynamic';

type Busqueda = Promise<{ [k: string]: string | string[] | undefined }>;
const uno = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v);

export default async function PaginaAnalisis({ searchParams }: { searchParams: Busqueda }) {
  const sp = await searchParams;
  const filtros = normalizarFiltrosAnalisis(uno(sp.periodo), uno(sp.area));

  let datos: Analisis;
  try {
    datos = await obtenerAnalisis(filtros);
  } catch (error) {
    unstable_rethrow(error);
    if (!(error instanceof ErrorServicio) || error.codigo === 'BASE_DE_DATOS') console.error('[analisis]', error);
    return (
      <main className="px-4 py-5 lg:px-5">
        <Encabezado />
        <div className="mt-6 max-w-xl rounded-tarjeta border border-critico-borde bg-critico-fondo p-5 text-critico-texto">
          {error instanceof ErrorServicio && error.codigo !== 'BASE_DE_DATOS'
            ? error.message
            : 'No se pudieron calcular los indicadores. Intenta de nuevo en unos momentos.'}
        </div>
      </main>
    );
  }

  const { kpis } = datos;
  const opcionesArea = [...datos.areas, SIN_AREA_ANALISIS];
  if (filtros.area && !opcionesArea.some((a) => a.toLowerCase() === filtros.area!.toLowerCase())) {
    opcionesArea.push(filtros.area);
  }
  const nombrePeriodo = PERIODOS_ANALISIS.find((p) => p.clave === filtros.periodo)?.nombre ?? '';
  const rango = datos.desde
    ? `${formatoFecha(datos.desde, { hora: false })} – ${formatoFecha(datos.hasta, { hora: false })}`
    : `Hasta ${formatoFecha(datos.hasta, { hora: false })}`;
  const indiceSiniestralidad = pct(kpis.incidenciasConSiniestro, kpis.total);

  return (
    <main className="px-4 py-5 lg:px-5">
      <Encabezado />

      <Tarjeta className="mt-4 p-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-[22px] font-bold">Indicadores operativos de la flota</h2>
            <p className="text-sm text-tinta-suave">
              {nombrePeriodo} · {rango} · {filtros.area ?? 'Todas las áreas'}
            </p>
          </div>
          <FiltrosAnalisis
            periodo={filtros.periodo}
            area={filtros.area}
            periodos={PERIODOS_ANALISIS.map((p) => ({ clave: p.clave, nombre: p.nombre }))}
            areas={opcionesArea.map((a) => ({ clave: a, nombre: a }))}
          />
        </div>

        {/* KPIs */}
        <div className="mt-4 grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-5">
          <Kpi
            titulo="Total de incidencias"
            valor={fmt(kpis.total)}
            detalle={`${fmt(kpis.abiertas)} abiertas · ${fmt(kpis.cerradas)} cerradas`}
            clase="border-borde bg-superficie"
          />
          <Kpi
            titulo="Críticas"
            valor={fmt(kpis.criticas)}
            detalle={`${pct(kpis.criticas, kpis.total)} del total`}
            clase="border-critico-borde bg-critico-fondo text-critico-texto"
          />
          <Kpi
            titulo="Tiempo de atención"
            valor={duracion(kpis.primeraAtencion.medianaMin)}
            detalle={kpis.primeraAtencion.muestras
              ? <>Mediana a 1er seguimiento ({fmt(kpis.primeraAtencion.muestras)})
                  {kpis.resolucion.muestras > 0 && <> · cierre {duracion(kpis.resolucion.medianaMin)}</>}</>
              : 'Sin seguimientos en el período'}
            clase="border-marca-100 bg-marca-50"
          />
          <Kpi
            titulo="Generaron costo"
            valor={fmt(kpis.conCosto)}
            detalle={`${pct(kpis.conCosto, kpis.total)} con "GENERO COSTO" = Con costo`}
            clase="border-alerta-borde bg-alerta-fondo text-alerta-texto"
          />
          <Kpi
            titulo="Siniestros"
            valor={fmt(kpis.siniestros)}
            detalle={`Números distintos en ${fmt(kpis.incidenciasConSiniestro)} incidencias`}
            clase="border-borde bg-superficie-suave sm:col-span-2 xl:col-span-1"
          />
        </div>

        {/* Tendencia + siniestralidad */}
        <div className="mt-4 grid grid-cols-1 gap-4 xl:grid-cols-[minmax(0,1fr)_minmax(300px,380px)]">
          <Panel titulo="Tendencia mensual de incidencias"
            detalle={datos.sinFecha ? `${fmt(datos.sinFecha)} incidencias sin FECHA legible no se grafican.` : undefined}>
            <GraficaTendencia puntos={datos.tendencia} />
          </Panel>

          <Panel titulo="Siniestralidad y responsabilidad"
            detalle={<>Índice de siniestralidad: <b className="text-tinta">{indiceSiniestralidad}</b> de las incidencias tienen número de siniestro.</>}>
            <h4 className="mt-4 text-sm font-semibold uppercase tracking-wide text-tinta-suave">Responsabilidad en siniestros</h4>
            <BarraApilada datos={datos.responsabilidad} tono={tonoResponsabilidad} vacio="Sin siniestros en el período." />
          </Panel>
        </div>

        {/* Desgloses */}
        <div className="mt-4 grid grid-cols-1 gap-4 lg:grid-cols-2 2xl:grid-cols-3">
          <Panel titulo="Por tipo de incidencia" detalle="Columna INCIDENCIA">
            <Barras datos={datos.porTipo} vacio="Sin incidencias en el período." />
          </Panel>
          <Panel titulo="Por área asignada" detalle="Área de escalamiento de cada incidencia">
            <Barras
              datos={datos.porArea}
              vacio="Sin incidencias en el período."
              tono={(e) => (e === SIN_AREA_ANALISIS ? 'bg-tinta-suave/35' : 'bg-marca-500')}
            />
          </Panel>
          <Panel titulo="Dictamen de costo" detalle="Columna GENERO COSTO" className="lg:col-span-2 2xl:col-span-1">
            <Barras datos={datos.dictamenCosto} vacio="Sin incidencias en el período." tono={tonoCosto} />
          </Panel>
        </div>

        {/* Telemetría (ESTADIAS / VELOCIDADES) */}
        <div className="mt-4 grid grid-cols-1 gap-4 lg:grid-cols-2">
          <Telemetria
            icono={<Timer aria-hidden />}
            titulo="Estadías"
            sinDatos={!datos.estadias}
            metricas={datos.estadias ? [
              { nombre: 'Registradas', valor: fmt(datos.estadias.total) },
              { nombre: 'No autorizadas', valor: fmt(datos.estadias.noAutorizadas), alerta: datos.estadias.noAutorizadas > 0 },
              { nombre: 'Duración promedio', valor: duracion(datos.estadias.duracionPromedioMin) }
            ] : []}
          />
          <Telemetria
            icono={<Gauge aria-hidden />}
            titulo="Velocidades"
            sinDatos={!datos.velocidades}
            metricas={datos.velocidades ? [
              { nombre: 'Eventos', valor: fmt(datos.velocidades.total) },
              { nombre: '≥ 120 km/h', valor: fmt(datos.velocidades.sobre120), alerta: datos.velocidades.sobre120 > 0 },
              { nombre: 'Máxima', valor: datos.velocidades.maxima === null ? '—' : `${fmt(Math.round(datos.velocidades.maxima))} km/h` }
            ] : []}
          />
        </div>

        <HallazgosPatrones />

        <p className="mt-4 flex gap-2 rounded-lg bg-marca-50 px-3 py-2.5 text-sm text-tinta-suave">
          <Info className="mt-0.5 size-4 shrink-0 text-marca-500" aria-hidden />
          <span>
            Indicadores calculados con los registros reales de INCIDENCIAS, SEGUIMIENTOS, ESTADIAS y VELOCIDADES del período.
            El filtro de área aplica a las incidencias; estadías y velocidades son de toda la flota.
            {datos.avisos.length > 0 && <b className="ml-1 text-critico-texto">{datos.avisos.join(' ')}</b>}
          </span>
        </p>
      </Tarjeta>
    </main>
  );
}

function Encabezado() {
  return (
    <header>
      <h1 className="text-[30px] font-bold leading-tight tracking-tight">Análisis</h1>
      <p className="text-[15px] text-tinta-suave">Indicadores operativos de toda la flota</p>
    </header>
  );
}

function Telemetria({ icono, titulo, metricas, sinDatos }: {
  icono: React.ReactNode; titulo: string; sinDatos: boolean;
  metricas: { nombre: string; valor: string; alerta?: boolean }[];
}) {
  return (
    <section className="rounded-tarjeta border border-borde p-4">
      <div className="flex items-center gap-3">
        <IconoTarjeta>{icono}</IconoTarjeta>
        <h3 className="text-lg font-bold">{titulo}</h3>
      </div>
      {sinDatos ? (
        <p className="mt-3 text-sm text-tinta-suave">No disponible por ahora.</p>
      ) : (
        <dl className="mt-3 grid grid-cols-3 gap-3">
          {metricas.map((m) => (
            <div key={m.nombre}>
              <dt className="text-sm text-tinta-suave">{m.nombre}</dt>
              <dd className={`whitespace-nowrap text-xl font-bold tabular-nums xl:text-2xl ${m.alerta ? 'text-critico-texto' : ''}`}>{m.valor}</dd>
            </div>
          ))}
        </dl>
      )}
    </section>
  );
}
