'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import type { DatosSeguimiento } from '@/lib/services/analisis-operativo.service';
import { Kpi, Panel } from './Desglose';
import { BarrasAgrupadas, BarrasHorizontales, Dona, LineaTendencia } from './Graficas';
import { COLORES, formatear } from './formato';

const INTERVALO_MS = 20_000;
const pct = (n: number | null) => (n === null ? '—' : `${new Intl.NumberFormat('es-MX', { maximumFractionDigits: 1 }).format(n)}%`);

/** Indicador "• En tiempo real" con segundos desde la última actualización. */
export function IndicadorEnVivo({ actualizado, error, actualizando }: { actualizado: string; error: string | null; actualizando: boolean }) {
  const [ahora, setAhora] = useState(() => Date.now());
  useEffect(() => {
    const t = setInterval(() => setAhora(Date.now()), 1000);
    return () => clearInterval(t);
  }, []);
  const seg = Math.max(0, Math.round((ahora - Date.parse(actualizado)) / 1000));
  return (
    <p className={`flex items-center gap-2 text-sm font-medium ${error ? 'text-critico-texto' : 'text-exito-texto'}`} aria-live="polite">
      <span className="relative flex size-2.5">
        {!error && <span className="absolute inline-flex size-full animate-ping rounded-full bg-green-500 opacity-60" />}
        <span className={`relative inline-flex size-2.5 rounded-full ${error ? 'bg-critico-texto' : 'bg-green-600'}`} />
      </span>
      {error ? `Sin conexión · ${error}` : 'En tiempo real'}
      <span className="font-normal text-tinta-suave">
        · {actualizando ? 'actualizando…' : `actualizado hace ${seg < 60 ? `${seg} s` : `${Math.floor(seg / 60)} min`}`}
      </span>
    </p>
  );
}

export function SeguimientoEnVivo({ inicial }: { inicial: DatosSeguimiento }) {
  const [datos, setDatos] = useState(inicial);
  const [error, setError] = useState<string | null>(null);
  const [actualizando, setActualizando] = useState(false);
  const enCurso = useRef(false);
  const fallos = useRef(0);
  const pausaHasta = useRef(0);

  const actualizar = useCallback(async () => {
    if (enCurso.current || document.visibilityState === 'hidden' || Date.now() < pausaHasta.current) return;
    enCurso.current = true;
    setActualizando(true);
    try {
      const r = await fetch('/api/analisis/seguimiento', { cache: 'no-store' });
      const j = await r.json().catch(() => null);
      if (!r.ok) {
        // Sin sesión o sin permiso: no tiene caso seguir consultando.
        if (r.status === 401 || r.status === 403) pausaHasta.current = Infinity;
        throw new Error((j as { error?: string } | null)?.error ?? 'No se pudo actualizar');
      }
      setDatos(j as DatosSeguimiento);
      setError(null);
      fallos.current = 0;
    } catch (e) {
      // Espera creciente tras fallos seguidos (40 s, 80 s, … hasta 5 min) en lugar de reintentar cada 20 s.
      fallos.current += 1;
      if (pausaHasta.current !== Infinity) {
        pausaHasta.current = Date.now() + Math.min(INTERVALO_MS * 2 ** fallos.current, 5 * 60_000);
      }
      setError(e instanceof Error ? e.message : 'No se pudo actualizar');
    } finally {
      enCurso.current = false;
      setActualizando(false);
    }
  }, []);

  useEffect(() => {
    const t = setInterval(actualizar, INTERVALO_MS);
    const visible = () => { if (document.visibilityState === 'visible') void actualizar(); };
    document.addEventListener('visibilitychange', visible);
    return () => { clearInterval(t); document.removeEventListener('visibilitychange', visible); };
  }, [actualizar]);

  const { kpis, atencion, sla, contesto } = datos;
  const contestaron = contesto.find((c) => c.etiqueta === 'Sí')?.valor ?? 0;
  const noContestaron = contesto.find((c) => c.etiqueta === 'No')?.valor ?? 0;
  const tasa = contestaron + noContestaron ? (contestaron / (contestaron + noContestaron)) * 100 : null;

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="text-sm text-tinta-suave">
          Estado operativo global actual de incidencias y seguimientos · sin filtros · se actualiza cada {INTERVALO_MS / 1000} s
        </p>
        <IndicadorEnVivo actualizado={datos.actualizado} error={error} actualizando={actualizando} />
      </div>

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <Kpi
          titulo="Incidencias activas"
          valor={formatear(kpis.activas)}
          detalle={`${formatear(kpis.criticasActivas)} críticas · ${formatear(kpis.cerradas)} cerradas · ${formatear(kpis.sinSeguimiento)} sin seguimiento`}
          clase="border-critico-borde bg-critico-fondo text-critico-texto"
        />
        <Kpi
          titulo="Tiempo a primer contacto"
          valor={formatear(atencion.promedioMin, 'min')}
          detalle={atencion.muestras
            ? `Promedio desde el registro · mediana ${formatear(atencion.medianaMin, 'min')} (${formatear(atencion.muestras)} inc.)`
            : 'Sin seguimientos registrados'}
          clase="border-marca-100 bg-marca-50"
        />
        <Kpi
          titulo="Cumplimiento de SLA"
          valor={pct(sla.cumplimiento)}
          detalle={`${formatear(sla.vencidos)} vencidos ahora · ${formatear(sla.porVencer)} por vencer (≤ 60 min)`}
          clase={sla.cumplimiento !== null && sla.cumplimiento < 80
            ? 'border-alerta-borde bg-alerta-fondo text-alerta-texto'
            : 'border-exito-borde bg-exito-fondo text-exito-texto'}
        />
        <Kpi
          titulo="Tasa de respuesta telefónica"
          valor={pct(tasa)}
          detalle={`Operador contestó: ${formatear(contestaron)} sí · ${formatear(noContestaron)} no`}
          clase="border-borde bg-superficie"
        />
      </div>

      {/* Fila 1: SLA · Reportadas por área · Carga por coordinador */}
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-3">
        <Panel titulo="Cumplimiento de SLA de seguimiento" detalle="Seguimientos con fecha límite: atendidos a tiempo vs. fuera de plazo, y compromisos abiertos">
          <Dona
            alto={300}
            colores={[COLORES.exito, COLORES.alerta, COLORES.critico, '#f59e0b', COLORES.marca]}
            centro={{ valor: pct(sla.cumplimiento), texto: 'a tiempo' }}
            datos={[
              { etiqueta: 'A tiempo', valor: sla.dentro },
              { etiqueta: 'Fuera de plazo', valor: sla.fuera },
              { etiqueta: 'Vencidos', valor: sla.vencidos },
              { etiqueta: 'Por vencer', valor: sla.porVencer },
              { etiqueta: 'En plazo', valor: sla.enPlazo }
            ]}
            vacio="Sin seguimientos con fecha límite."
          />
        </Panel>
        <Panel titulo="Incidencias reportadas por área" detalle="Área que reportó la incidencia (SIS, SODISA, OP…)">
          <BarrasHorizontales datos={datos.reporta} nombreValor="Incidencias" vacio="Sin datos del área que reporta." />
        </Panel>
        <Panel titulo="Carga por coordinador" detalle="Seguimientos registrados por monitorista (últimos 30 días, 7 días y hoy)">
          <BarrasAgrupadas
            horizontal
            alto={Math.max(260, datos.coordinadores.length * 46 + 60)}
            etiquetas={datos.coordinadores.map((c) => c.nombre)}
            series={[
              { nombre: '30 días', valores: datos.coordinadores.map((c) => c.mes), color: COLORES.marca },
              { nombre: '7 días', valores: datos.coordinadores.map((c) => c.semana), color: '#7aa2fa' },
              { nombre: 'Hoy', valores: datos.coordinadores.map((c) => c.hoy), color: COLORES.exito }
            ]}
            vacio="Sin seguimientos en los últimos 30 días."
          />
        </Panel>
      </div>

      {/* Fila 2: Transferidas vs. atendidas · Tiempo de respuesta por área · Tendencia de seguimientos */}
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-3">
        <Panel titulo="Transferidas vs. atendidas" detalle="Con área de escalamiento (transferidas) frente a resueltas directamente">
          <BarrasAgrupadas
            horizontal
            apiladas
            alto={230}
            etiquetas={datos.transferencia.categorias}
            series={[
              { nombre: 'Abiertas', valores: datos.transferencia.abiertas, color: COLORES.alerta },
              { nombre: 'Cerradas', valores: datos.transferencia.cerradas, color: COLORES.exito }
            ]}
          />
          <h4 className="mt-2 text-sm font-semibold uppercase tracking-wide text-tinta-suave">Transferidas por área</h4>
          <BarrasHorizontales datos={datos.transferencia.porArea} nombreValor="Incidencias" vacio="Sin incidencias escaladas." altoFila={26} />
        </Panel>
        <RespuestaPorArea datos={datos.respuestaArea} />
        <Panel titulo="Tendencia de seguimientos" detalle="Seguimientos y registros informativos por día (últimos 14 días)">
          <LineaTendencia etiquetas={datos.tendencia.dias} valores={datos.tendencia.valores} nombre="Seguimientos y registros" alto={300}
            vacio="Sin seguimientos ni registros informativos en los últimos 14 días." />
        </Panel>
      </div>
    </div>
  );
}

/**
 * Tiempo promedio que tarda cada área en atender lo que se le transfiere
 * (transferida_en -> atendida_area_en o cierre). Compacto para la cuadrícula de 3 columnas;
 * el detalle por área (mediana, esperando, meta) queda en un desplegable.
 */
function RespuestaPorArea({ datos }: { datos: DatosSeguimiento['respuestaArea'] }) {
  const conTiempo = datos.areas.filter((a) => a.promedioMin !== null);
  const th = 'px-2 py-1.5 text-left text-[11.5px] font-semibold uppercase tracking-wide text-tinta-suave';
  const td = 'px-2 py-1.5 text-[13px] tabular-nums';
  return (
    <Panel
      titulo="Tiempo promedio de respuesta por área"
      detalle={`Desde la transferencia al área hasta su atención o el cierre${
        datos.atendidas ? ` · general ${formatear(datos.promedioGlobalMin, 'min')} (${formatear(datos.atendidas)} resp.)` : ''
      }${datos.esperando ? ` · ${formatear(datos.esperando)} esperando` : ''}`}
    >
      {!datos.disponible ? (
        <p className="py-8 text-center text-sm text-tinta-suave">
          Falta ejecutar supabase/reglas_transferencia.sql para medir el tiempo de respuesta de las áreas.
        </p>
      ) : !datos.areas.length ? (
        <p className="py-8 text-center text-sm text-tinta-suave">
          Aún no hay incidencias transferidas con medición. Configura las reglas en Administrar › Reglas de transferencia.
        </p>
      ) : (
        <>
          <BarrasHorizontales
            datos={conTiempo.map((a) => ({ etiqueta: a.area, valor: Math.round(a.promedioMin ?? 0) }))}
            formato="min"
            nombreValor="Promedio de respuesta"
            vacio="Ninguna área ha registrado su atención todavía."
          />
          <details className="group mt-2">
            <summary className="cursor-pointer text-sm font-semibold text-marca-500 hover:underline">Ver detalle por área</summary>
            <div className="mt-2 overflow-x-auto">
              <table className="w-full min-w-[420px]">
                <thead className="border-b border-borde bg-superficie-suave">
                  <tr>
                    <th className={th}>Área</th>
                    <th className={`${th} text-right`}>Atendidas</th>
                    <th className={`${th} text-right`}>Mediana</th>
                    <th className={`${th} text-right`}>Esperando</th>
                    <th className={`${th} text-right`}>En meta</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-borde">
                  {datos.areas.map((a) => (
                    <tr key={a.area}>
                      <td className={`${td} font-semibold`}>{a.area}</td>
                      <td className={`${td} text-right`}>{formatear(a.atendidas)}</td>
                      <td className={`${td} text-right`}>{formatear(a.medianaMin, 'min')}</td>
                      <td className={`${td} text-right ${a.esperando ? 'font-semibold text-alerta-texto' : ''}`}
                        title={a.esperaMaximaMin !== null ? `Espera más larga: ${formatear(a.esperaMaximaMin, 'min')}` : undefined}>
                        {formatear(a.esperando)}
                      </td>
                      <td className={`${td} text-right`}>
                        {a.conMeta ? `${pct((a.dentroMeta / a.conMeta) * 100)}` : '—'}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </details>
        </>
      )}
    </Panel>
  );
}
