'use client';

import { useMemo, useState } from 'react';
import { ChevronRight } from 'lucide-react';
import type { DatosSeguimiento } from '@/lib/services/analisis-operativo.service';
import {
  resumirHito, textoDuracion, textoMeta, textoReloj, tiemposArea,
  type Hito, type MedicionArea, type NivelMeta, type ResumenHito, type TiempoMeta, type TiemposArea
} from '@/lib/services/transferencia-reglas';
import { Pildora, TONO_META, tonoEstado } from '@/components/centro-control/Pildoras';
import { fechaHoraCompletaOperacion } from '@/lib/utils/formato';
import { Panel } from './Desglose';
import { BarrasHorizontales, LineaTendencia } from './Graficas';
import { formatear } from './formato';

const DIA = 86_400_000;
/** Hora de México (UTC-6 fijo): los períodos cuentan días calendario locales. */
const diaMx = (t: number) => Math.floor((t - 6 * 3_600_000) / DIA);
const etiquetaDia = (d: number) => {
  const f = new Date(d * DIA).toISOString();
  return `${f.slice(8, 10)}/${f.slice(5, 7)}`;
};

const NOMBRE_HITO: Record<Hito, string> = { respuesta: 'respuesta', resolucion: 'resolución' };
const PERIODOS = [7, 30, 90];
const RANGO = 'rango';
const MAX_FILAS = 300;
const ESTADOS = ['Por atender', 'En proceso', 'Resuelta', 'Cerrada'];
const NIVEL: Record<NivelMeta, string> = { dentro: 'Dentro de la meta', por_vencer: '80 % o más consumido', excedida: 'Meta excedida', sin_meta: 'Sin meta' };
const NIVELES = Object.keys(NIVEL) as NivelMeta[];
/** Medición con sus tiempos ya calculados al momento de la última actualización. */
type Fila = { m: MedicionArea; t: TiemposArea };
const resumir = (filas: Fila[], hito: Hito) => resumirHito(filas.map((f) => f.t), hito);

const pct = (r: ResumenHito) => formatear(r.cumplimiento, 'pct');
const casos = (n: number) => `${formatear(n)} ${n === 1 ? 'caso' : 'casos'}`;
const opcionesDe = (valores: string[]) => [...new Set(valores)].sort((a, b) => a.localeCompare(b, 'es')).map((v) => [v, v] as const);

function Filtro({ etiqueta, valor, alCambiar, opciones, todos }: {
  etiqueta: string; valor: string; alCambiar: (v: string) => void; opciones: readonly (readonly [string, string])[]; todos?: string;
}) {
  return (
    <label className="flex min-w-0 items-center gap-1 text-[13px] text-tinta-suave">
      {etiqueta}:
      <select value={valor} onChange={(e) => alCambiar(e.target.value)}
        className="h-9 max-w-[150px] truncate rounded-lg border border-borde bg-superficie px-2 text-[13px] text-tinta outline-none focus:border-marca-500">
        {todos && <option value="">{todos}</option>}
        {opciones.map(([v, t]) => <option key={v} value={v}>{t}</option>)}
      </select>
    </label>
  );
}

function agrupar<K>(lista: Fila[], por: (f: Fila) => K): [K, Fila[]][] {
  const grupos = new Map<K, Fila[]>();
  for (const f of lista) {
    const k = por(f);
    const g = grupos.get(k);
    if (g) g.push(f); else grupos.set(k, [f]);
  }
  return [...grupos];
}

/**
 * Tiempos por área desde su asignación: respuesta (En proceso) y resolución (Resuelta),
 * alternados en una sola gráfica. Los filtros aplican a todo el panel y a su detalle.
 */
export function TiemposAreaEnVivo({ datos, actualizado }: { datos: DatosSeguimiento['tiemposArea']; actualizado: string }) {
  const [hito, setHito] = useState<Hito>('respuesta');
  const [area, setArea] = useState('');
  const [tipo, setTipo] = useState('');
  const [periodo, setPeriodo] = useState('30');
  const [desde, setDesde] = useState('');
  const [hasta, setHasta] = useState('');
  const [estado, setEstado] = useState('');
  const [meta, setMeta] = useState('');
  const [detalle, setDetalle] = useState(false);
  // Avanza con cada actualización: las pendientes siguen acumulando tiempo.
  const ahora = Date.parse(actualizado);
  const hoy = diaMx(ahora);
  // Días calendario del periodo; una fecha vacía (NaN) no limita.
  const [ini, fin] = periodo === RANGO ? [Date.parse(desde) / DIA, Date.parse(hasta) / DIA] : [hoy - Number(periodo) + 1, hoy];

  const lista = useMemo(() => datos.mediciones.flatMap<Fila>((m) => {
    if ((area && m.areaEscalamiento !== area) || (tipo && m.tipo !== tipo) || (estado && m.estado !== estado)) return [];
    const dia = diaMx(Date.parse(m.transferidaEn));
    if (dia < ini || dia > fin) return [];
    const t = tiemposArea(m, new Date(ahora));
    return t && (!meta || t[hito]?.nivel === meta) ? [{ m, t }] : [];
  }), [datos.mediciones, area, tipo, estado, ini, fin, meta, hito, ahora]);

  const total = { respuesta: resumir(lista, 'respuesta'), resolucion: resumir(lista, 'resolucion') };
  const porArea = agrupar(lista, (f) => f.t.area)
    .map(([nombre, filas]) => ({ nombre, filas, r: resumir(filas, hito) }))
    .sort((a, b) => (b.r.promedioMin ?? -1) - (a.r.promedioMin ?? -1) || b.filas.length - a.filas.length);
  const disponible = hito === 'respuesta' ? datos.cronometro : datos.resolucion;

  return (
    <>
      <Panel titulo="Tiempos por área">
        <div className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-2">
          <div role="group" aria-label="Tiempo que muestra la gráfica" className="inline-flex rounded-lg border border-borde p-0.5">
            {(['respuesta', 'resolucion'] as const).map((h) => (
              <button key={h} type="button" aria-pressed={hito === h} onClick={() => setHito(h)}
                className={`h-8 rounded-md px-3 text-[13px] font-semibold ${hito === h ? 'bg-marca-500 text-white' : 'text-tinta hover:bg-marca-50'}`}>
                {h === 'respuesta' ? 'Respuesta' : 'Resolución'}
              </button>
            ))}
          </div>
          <Filtro etiqueta="Área" valor={area} alCambiar={setArea} todos="Todas" opciones={opcionesDe(datos.mediciones.map((m) => m.areaEscalamiento))} />
          <Filtro etiqueta="Tipo" valor={tipo} alCambiar={setTipo} todos="Todos" opciones={opcionesDe(datos.mediciones.map((m) => m.tipo))} />
          <Filtro etiqueta="Periodo" valor={periodo} alCambiar={setPeriodo} opciones={[...PERIODOS.map((d) => [String(d), `${d} días`] as const), [RANGO, 'Elegir fechas']]} />
          {periodo === RANGO && ([['Desde', desde, setDesde, undefined, hasta], ['Hasta', hasta, setHasta, desde, undefined]] as const).map(([t, v, cambiar, min, max]) => (
            <label key={t} className="flex items-center gap-1 text-[13px] text-tinta-suave">
              {t}:
              <input type="date" value={v} min={min} max={max} onChange={(e) => cambiar(e.target.value)}
                className="h-9 rounded-lg border border-borde bg-superficie px-2 text-[13px] text-tinta outline-none focus:border-marca-500" />
            </label>
          ))}
          <Filtro etiqueta="Estado" valor={estado} alCambiar={setEstado} todos="Todos" opciones={ESTADOS.map((e) => [e, e])} />
          <Filtro etiqueta="Meta" valor={meta} alCambiar={setMeta} todos="Todas" opciones={NIVELES.map((n) => [n, NIVEL[n]])} />
        </div>

        <div className="mt-3 grid grid-cols-2 gap-3">
          {(['respuesta', 'resolucion'] as const).map((h) => (
            <div key={h} className="rounded-lg border border-marca-100 bg-marca-50 px-3 py-2">
              <p className="text-[13px] font-medium leading-snug">Cumplimiento de {NOMBRE_HITO[h]}</p>
              <p className="text-2xl font-bold leading-tight tabular-nums">{pct(total[h])}</p>
              <p className="text-xs text-tinta-suave">
                {formatear(total[h].enMeta)} de {formatear(total[h].conMeta)} con {NOMBRE_HITO[h]} y meta
              </p>
              <p className={`text-xs ${total[h].vencidas ? 'font-semibold text-critico-texto' : 'text-tinta-suave'}`}>
                Abiertas fuera de meta: {formatear(total[h].vencidas)}
              </p>
            </div>
          ))}
        </div>

        <h4 className="mt-4 text-[15px] font-bold">Tiempo promedio de {NOMBRE_HITO[hito]}</h4>
        <p className="text-[13px] text-tinta-suave">
          Desde la asignación al área hasta {hito === 'respuesta' ? 'que pasa a «En proceso»' : 'que queda «Resuelta»'}
          {total[hito].casos > 0 && ` · general ${formatear(total[hito].promedioMin, 'min')} (${casos(total[hito].casos)})`}
        </p>
        {!disponible ? (
          <p className="py-8 text-center text-sm text-tinta-suave">
            Falta ejecutar supabase/{hito === 'respuesta' ? 'reglas_transferencia' : 'tiempos_area'}.sql para medir este tiempo.
          </p>
        ) : !datos.mediciones.length ? (
          <p className="py-8 text-center text-sm text-tinta-suave">
            Aún no hay incidencias asignadas con medición. Configura las reglas en Administrar › Tipos de incidencia y reglas.
          </p>
        ) : (
          <>
            <BarrasHorizontales
              datos={porArea.filter((a) => a.r.promedioMin !== null)
                .map((a) => ({ etiqueta: `${a.nombre} · ${casos(a.r.casos)}`, valor: a.r.promedioMin ?? 0 }))}
              formato="min"
              nombreValor={`Promedio de ${NOMBRE_HITO[hito]}`}
              vacio={`Sin incidencias con ${NOMBRE_HITO[hito]} registrada para estos filtros.`}
              etiquetaArriba altoFila={46} grosorBarra={14} maxEtiqueta={44}
            />
            <ul aria-label={`Incidencias por meta de ${NOMBRE_HITO[hito]}`} className="mt-1 flex flex-wrap gap-x-3 gap-y-1 text-xs text-tinta-suave">
              {NIVELES.map((n) => (
                <li key={n} className="flex items-center gap-1.5">
                  <Punto n={n} /> {NIVEL[n]}: <b className="tabular-nums text-tinta">{formatear(lista.filter((f) => f.t[hito]?.nivel === n).length)}</b>
                </li>
              ))}
            </ul>
            <button type="button" aria-expanded={detalle} onClick={() => setDetalle((v) => !v)}
              className="mt-3 flex items-center gap-1 text-sm font-semibold text-marca-500 hover:underline">
              <ChevronRight className={`size-4 transition-transform ${detalle ? 'rotate-90' : ''}`} aria-hidden />
              {detalle ? 'Ocultar detalle por área' : 'Ver detalle por área'}
            </button>
          </>
        )}
      </Panel>
      {detalle && disponible && (
        <Panel titulo="Detalle por área" className="order-last min-w-0 lg:col-span-full"
          detalle="Cada tipo de incidencia tiene su propia meta. El porcentaje considera solo incidencias con el hito completado y meta configurada.">
          <TablaDetalle grupos={porArea} hito={hito} />
          <Evolucion lista={lista} hito={hito} fin={fin || hoy} />
          <ListaIncidencias lista={lista} />
        </Panel>
      )}
    </>
  );
}

function Punto({ n }: { n: NivelMeta }) {
  return <span className={`inline-block size-2.5 shrink-0 rounded-full ${TONO_META[n].punto}`} aria-hidden />;
}

/* ───────── Detalle ───────── */

const th = 'px-2 py-1.5 text-right text-[11.5px] font-semibold uppercase tracking-wide text-tinta-suave';
const td = 'whitespace-nowrap px-2 py-1.5 text-right text-[13px] tabular-nums';

function TablaDetalle({ grupos, hito }: { grupos: { nombre: string; filas: Fila[] }[]; hito: Hito }) {
  if (!grupos.length) return <p className="py-6 text-center text-sm text-tinta-suave">Sin incidencias asignadas para estos filtros.</p>;
  return (
    <div className="relative mt-3 overflow-x-auto">
      <table className="w-full min-w-[980px]">
        <thead className="border-b border-borde bg-superficie-suave">
          <tr>
            <th scope="col" className={`${th} sticky left-0 bg-superficie-suave !text-left`}>Área / tipo</th>
            {['Asignadas', 'Por atender', 'En proceso', 'Resueltas', 'T. respuesta', 'Meta resp.', 'Cumpl. resp.', 'T. resolución', 'Meta resol.', 'Cumpl. resol.', 'Abiertas fuera']
              .map((t) => <th key={t} scope="col" className={th}>{t}</th>)}
          </tr>
        </thead>
        {grupos.map((g) => {
          const tipos = agrupar(g.filas, (f) => f.m.tipo)
            .map(([nombre, filas]) => ({ nombre, filas, promedio: resumir(filas, hito).promedioMin }))
            .sort((a, b) => (b.promedio ?? -1) - (a.promedio ?? -1) || b.filas.length - a.filas.length);
          return (
            <tbody key={g.nombre} className="divide-y divide-borde border-b border-borde">
              <FilaDetalle nombre={g.nombre} filas={g.filas} />
              {tipos.map((t) => <FilaDetalle key={t.nombre} nombre={t.nombre} filas={t.filas} esTipo />)}
            </tbody>
          );
        })}
      </table>
    </div>
  );
}

/** Fila del área (sin meta única: cada tipo tiene la suya) o de uno de sus tipos. */
function FilaDetalle({ nombre, filas, esTipo = false }: { nombre: string; filas: Fila[]; esTipo?: boolean }) {
  const cuenta = (...estados: string[]) => filas.filter((f) => estados.includes(f.m.estado)).length;
  const respuesta = resumir(filas, 'respuesta');
  const resolucion = resumir(filas, 'resolucion');
  const celdas = (h: Hito, r: ResumenHito) => {
    // Cada incidencia conserva la meta vigente al asignarla: si la regla cambió en el periodo hay más de una.
    const metas = [...new Set(filas.map((f) => (h === 'respuesta' ? f.m.metaRespuestaAreaMin : f.m.metaResolucionAreaMin) ?? null))].sort((a, b) => (a ?? 0) - (b ?? 0));
    const n: NivelMeta | null = !esTipo || r.promedioMin === null || metas.length > 1 ? null
      : metas[0] === null ? 'sin_meta' : r.promedioMin > metas[0] ? 'excedida' : r.promedioMin >= metas[0] * 0.8 ? 'por_vencer' : 'dentro';
    return (
      <>
        <td className={td}>
          <span className="inline-flex items-center gap-1.5">
            {n && <><Punto n={n} /><span className="sr-only">{NIVEL[n]}: </span></>}
            {formatear(r.promedioMin, 'min')}
            <span className="font-normal text-tinta-suave">({formatear(r.casos)})</span>
          </span>
        </td>
        <td className={`${td} text-tinta-suave`}>{!esTipo ? 'Por tipo' : metas.map((x) => (x === null ? 'Sin meta' : textoDuracion(x))).join(' / ')}</td>
        <td className={td}>
          {pct(r)} {r.conMeta > 0 && <span className="font-normal text-tinta-suave">({formatear(r.enMeta)}/{formatear(r.conMeta)})</span>}
        </td>
      </>
    );
  };
  const vencidas = respuesta.vencidas + resolucion.vencidas;
  return (
    <tr className={esTipo ? '' : 'bg-marca-50/50 font-semibold'}>
      <th scope="row" className={`sticky left-0 max-w-[220px] truncate bg-superficie px-2 py-1.5 text-left text-[13px] ${esTipo ? 'pl-6 font-normal' : 'font-bold'}`} title={nombre}>
        {nombre}
      </th>
      <td className={td}>{formatear(filas.length)}</td>
      <td className={td}>{formatear(cuenta('Por atender'))}</td>
      <td className={td}>{formatear(cuenta('En proceso'))}</td>
      <td className={td}>{formatear(cuenta('Resuelta', 'Cerrada'))}</td>
      {celdas('respuesta', respuesta)}
      {celdas('resolucion', resolucion)}
      <td className={`${td} ${vencidas ? 'font-semibold text-critico-texto' : ''}`}>
        {vencidas ? `${formatear(respuesta.vencidas)} resp. · ${formatear(resolucion.vencidas)} resol.` : '0'}
      </td>
    </tr>
  );
}

/** Promedio por día (o por semana si abarca más de 31 días) de asignación; solo fechas con casos completados. */
function Evolucion({ lista, hito, fin }: { lista: Fila[]; hito: Hito; fin: number }) {
  const dia = (f: Fila) => diaMx(Date.parse(f.m.transferidaEn));
  const paso = lista.some((f) => fin - dia(f) > 30) ? 7 : 1;
  // Inicio del bloque de `paso` días que termina en `fin`.
  const inicio = (f: Fila) => fin - Math.floor((fin - dia(f)) / paso) * paso - (paso - 1);
  const puntos = agrupar(lista, inicio).sort(([a], [b]) => a - b)
    .map(([dia, filas]) => ({ dia, promedio: resumir(filas, hito).promedioMin }))
    .filter((p) => p.promedio !== null);
  return (
    <div className="mt-4">
      <h4 className="text-[15px] font-bold">Evolución del tiempo de {NOMBRE_HITO[hito]}</h4>
      <p className="text-[13px] text-tinta-suave">Promedio por {paso === 1 ? 'día' : 'semana'} de asignación · solo fechas con casos completados</p>
      <LineaTendencia etiquetas={puntos.map((p) => etiquetaDia(p.dia))} valores={puntos.map((p) => p.promedio)} formato="min"
        nombre={`Promedio de ${NOMBRE_HITO[hito]}`} alto={220} min={0} vacio="Sin casos completados para estos filtros." />
    </div>
  );
}

function Tiempo({ t }: { t: TiempoMeta | null }) {
  if (!t) return <span className="text-tinta-suave">Sin registro</span>;
  return (
    <>
      {textoReloj(t.minutos)}{!t.terminado && <span className="text-tinta-suave"> · corriendo</span>}
      <span className={`flex items-center gap-1.5 text-[12px] font-medium ${TONO_META[t.nivel].texto}`}><Punto n={t.nivel} />{textoMeta(t)}</span>
    </>
  );
}

/** Incidencias del periodo con sus dos tiempos, incluidas las ya resueltas; solo las de las áreas del usuario. */
function ListaIncidencias({ lista }: { lista: Fila[] }) {
  const filas = lista.filter((f) => f.m.visible).sort((a, b) => Date.parse(b.m.transferidaEn) - Date.parse(a.m.transferidaEn));
  const izq = `${td} !text-left`;
  return (
    <div className="mt-4">
      <h4 className="text-[15px] font-bold">Incidencias</h4>
      <p className="text-[13px] text-tinta-suave">
        {filas.length > MAX_FILAS ? `Se muestran las ${MAX_FILAS} más recientes de ${formatear(filas.length)}` : `${formatear(filas.length)} con estos filtros`}
        {filas.length < lista.length && ' · solo las de tus áreas'}
      </p>
      {filas.length > 0 && (
        <div className="relative mt-2 max-h-[480px] overflow-auto" tabIndex={0} role="region" aria-label="Incidencias con sus tiempos">
          <table className="w-full min-w-[900px]">
            <thead className="sticky top-0 border-b border-borde bg-superficie-suave">
              <tr>{['Folio', 'Incidencia', 'Área', 'Estado', 'Asignada', 'Respuesta', 'Resolución'].map((t) => <th key={t} scope="col" className={`${th} !text-left`}>{t}</th>)}</tr>
            </thead>
            <tbody className="divide-y divide-borde">
              {filas.slice(0, MAX_FILAS).map(({ m, t }) => (
                <tr key={m.visible!.id}>
                  <td className={`${izq} font-semibold`}>{m.visible!.folio ?? 'Sin folio'}</td>
                  <td className={izq}>{m.tipo}</td>
                  <td className={izq}>{t.area}</td>
                  <td className={izq}><Pildora tono={tonoEstado[m.estado]}>{m.estado}</Pildora></td>
                  <td className={izq}>{fechaHoraCompletaOperacion(m.transferidaEn)}</td>
                  <td className={izq}><Tiempo t={t.respuesta} /></td>
                  <td className={izq}><Tiempo t={t.resolucion} /></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
