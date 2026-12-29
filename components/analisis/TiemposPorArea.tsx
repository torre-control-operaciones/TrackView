import { Pildora, TONO_META, tonoEstado } from '@/components/centro-control/Pildoras';
import { fechaHoraCompletaOperacion } from '@/lib/utils/formato';
import { textoDuracion, textoMeta, textoReloj, type IndicadoresArea, type TiempoMeta } from '@/lib/services/transferencia-reglas';
import { CUMPLIMIENTOS, ESTADOS_TIEMPOS, type DatosTiemposArea, type FiltrosTiempos } from '@/lib/services';
import { Kpi, Panel } from './Desglose';
import { formatear } from './formato';

const MAX_FILAS = 300;
const th = 'px-2.5 py-2 text-left text-[12px] font-semibold uppercase tracking-wide text-tinta-suave';
const td = 'whitespace-nowrap px-2.5 py-2 text-[13.5px] tabular-nums';
const campo = 'h-10 rounded-lg border border-borde bg-superficie px-2.5 text-sm font-medium text-tinta outline-none focus:border-marca-500';
const min = (v: number | null) => (v === null ? '—' : textoDuracion(Math.round(v)));

function Tiempo({ t }: { t: TiempoMeta | null }) {
  if (!t) return <span className="text-tinta-suave">Sin registro</span>;
  return (
    <>
      {textoReloj(t.minutos)}{!t.terminado && <span className="text-tinta-suave"> · corriendo</span>}
      <span className={`flex items-center gap-1.5 text-[12px] font-medium ${TONO_META[t.nivel].texto}`}>
        <span className={`size-2 rounded-full ${TONO_META[t.nivel].punto}`} aria-hidden />{textoMeta(t)}
      </span>
    </>
  );
}

const COLUMNAS: [string, (a: IndicadoresArea) => string][] = [
  ['Asignadas', (a) => formatear(a.total)],
  ['Por atender', (a) => formatear(a.porAtender)],
  ['En proceso', (a) => formatear(a.enProceso)],
  ['Resueltas', (a) => formatear(a.resueltas)],
  ['Cerradas', (a) => formatear(a.cerradas)],
  ['Prom. respuesta', (a) => min(a.promedioRespuesta)],
  ['Prom. resolución', (a) => min(a.promedioResolucion)],
  ['Cumple respuesta', (a) => formatear(a.cumplimientoRespuesta, 'pct')],
  ['Cumple resolución', (a) => formatear(a.cumplimientoResolucion, 'pct')],
  ['Fuera de meta', (a) => formatear(a.excedidas)]
];

/** Pestaña "Tiempos por área" de Análisis. Los filtros son un formulario GET: el enlace se puede compartir. */
export function TiemposPorArea({ d, filtros: f }: { d: DatosTiemposArea; filtros: FiltrosTiempos }) {
  const g = d.general;
  const selectores: [string, string, string | null, [string, string][]][] = [
    ['area', 'Área', f.area, d.areas.map((a) => [a, a])],
    ['tipo', 'Tipo de incidencia', f.tipo, d.tipos.map((t) => [t, t])],
    ['estado', 'Estado', f.estado, ESTADOS_TIEMPOS.map((e) => [e, e])],
    ['cumplimiento', 'Cumplimiento', f.cumplimiento, Object.entries(CUMPLIMIENTOS)]
  ];
  return (
    <div className="space-y-4">
      <form action="/analisis" className="flex flex-wrap items-end gap-3 text-[13px] text-tinta-suave">
        <input type="hidden" name="tab" value="areas" />
        <label className="grid gap-1">Desde<input type="date" name="desde" defaultValue={f.desde} className={campo} /></label>
        <label className="grid gap-1">Hasta<input type="date" name="hasta" defaultValue={f.hasta} className={campo} /></label>
        {selectores.map(([nombre, etiqueta, valor, opciones]) => (
          <label key={nombre} className="grid gap-1">
            {etiqueta}
            <select name={nombre} defaultValue={valor ?? ''} className={`${campo} max-w-52`}>
              <option value="">{nombre === 'area' ? 'Todas' : 'Todos'}</option>
              {opciones.map(([v, t]) => <option key={v} value={v}>{t}</option>)}
            </select>
          </label>
        ))}
        <button type="submit" className="h-10 rounded-lg bg-marca-500 px-4 text-sm font-semibold text-white hover:bg-marca-600">Aplicar</button>
      </form>
      {d.truncado && <p className="text-sm text-alerta-texto">El periodo tiene demasiadas incidencias: se calculó con las más recientes. Acorta las fechas.</p>}

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <Kpi titulo="Asignadas a un área" valor={formatear(g.total)} clase="border-borde bg-superficie"
          detalle={`${formatear(g.porAtender)} por atender · ${formatear(g.enProceso)} en proceso · ${formatear(g.resueltas)} resueltas · ${formatear(g.cerradas)} cerradas`} />
        <Kpi titulo="Respuesta promedio" valor={min(g.promedioRespuesta)} clase="border-marca-100 bg-marca-50"
          detalle={`Cumplimiento: ${formatear(g.cumplimientoRespuesta, 'pct')}`} />
        <Kpi titulo="Resolución promedio" valor={min(g.promedioResolucion)} clase="border-marca-100 bg-marca-50"
          detalle={`Cumplimiento: ${formatear(g.cumplimientoResolucion, 'pct')}`} />
        <Kpi titulo="Fuera de meta" valor={formatear(g.excedidas)} clase="border-critico-borde bg-critico-fondo text-critico-texto"
          detalle="Excedieron respuesta o resolución, terminadas o no" />
      </div>

      <Panel titulo="Indicadores por área" detalle="Promedios y cumplimiento solo con tiempos terminados; las pendientes se cuentan aparte">
        <div className="mt-2 overflow-x-auto">
          <table className="w-full min-w-[900px]">
            <thead className="border-b border-borde bg-superficie-suave">
              <tr><th className={th}>Área</th>{COLUMNAS.map(([t]) => <th key={t} className={`${th} text-right`}>{t}</th>)}</tr>
            </thead>
            <tbody className="divide-y divide-borde">
              {d.porArea.map((a) => (
                <tr key={a.area}>
                  <td className={`${td} font-semibold`}>{a.area}</td>
                  {COLUMNAS.map(([t, valor]) => <td key={t} className={`${td} text-right`}>{valor(a)}</td>)}
                </tr>
              ))}
              {!d.porArea.length && <tr><td colSpan={COLUMNAS.length + 1} className="px-3 py-10 text-center text-sm text-tinta-suave">Sin incidencias asignadas con estos filtros.</td></tr>}
            </tbody>
          </table>
        </div>
      </Panel>

      <Panel titulo="Incidencias" detalle={d.filas.length > MAX_FILAS ? `Se muestran las ${MAX_FILAS} más recientes de ${formatear(d.filas.length)}` : `${formatear(d.filas.length)} en el periodo`}>
        <div className="mt-2 overflow-x-auto">
          <table className="w-full min-w-[900px]">
            <thead className="border-b border-borde bg-superficie-suave">
              <tr>{['Folio', 'Incidencia', 'Área', 'Estado', 'Asignada', 'Respuesta', 'Resolución'].map((t) => <th key={t} className={th}>{t}</th>)}</tr>
            </thead>
            <tbody className="divide-y divide-borde">
              {d.filas.slice(0, MAX_FILAS).map((x) => (
                <tr key={x.id}>
                  <td className={`${td} font-semibold`}>{x.folio ?? 'Sin folio'}</td>
                  <td className={td}>{x.tipo ?? '—'}</td>
                  <td className={td}>{x.tiempos.area}</td>
                  <td className={td}><Pildora tono={tonoEstado[x.estado]}>{x.estado}</Pildora></td>
                  <td className={td}>{fechaHoraCompletaOperacion(x.asignadaEn)}</td>
                  <td className={td}><Tiempo t={x.tiempos.respuesta} /></td>
                  <td className={td}><Tiempo t={x.tiempos.resolucion} /></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Panel>
    </div>
  );
}
