'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import type { DatosSeguimiento } from '@/lib/services/analisis-operativo.service';
import { Kpi, Panel } from './Desglose';
import { BarrasAgrupadas, BarrasHorizontales, Dona, LineaTendencia } from './Graficas';
import { COLORES, formatear } from './formato';
import { TiemposAreaEnVivo } from './TiemposAreaEnVivo';
import { useSesion } from '@/components/layout/SesionCliente';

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

  const { kpis, atencion, sla, contesto, fueraDeMeta } = datos;
  const abreIncidencias = useSesion()?.modulos.includes('incidencias') ?? false;
  const contestaron = contesto.find((c) => c.etiqueta === 'Sí')?.valor ?? 0;
  const noContestaron = contesto.find((c) => c.etiqueta === 'No')?.valor ?? 0;
  const tasa = contestaron + noContestaron ? (contestaron / (contestaron + noContestaron)) * 100 : null;

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="text-sm text-tinta-suave">
          Estado operativo global actual de incidencias y seguimientos · los filtros solo aplican a «Tiempos por área» · se actualiza cada {INTERVALO_MS / 1000} s
        </p>
        <IndicadorEnVivo actualizado={datos.actualizado} error={error} actualizando={actualizando} />
      </div>

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-5">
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
          titulo="Cumplimiento de SLA de seguimiento"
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
        <TarjetaFueraDeMeta datos={fueraDeMeta} enlace={abreIncidencias} />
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

      {/* Fila 2: Transferidas vs. atendidas · Tiempos por área · Tendencia de incidencias */}
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2 xl:grid-cols-[minmax(0,3fr)_minmax(0,4fr)_minmax(0,3fr)]">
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
        <TiemposAreaEnVivo datos={datos.tiemposArea} actualizado={datos.actualizado} />
        <Panel titulo="Tendencia de incidencias" detalle="Incidencias registradas por día (últimos 14 días)">
          <LineaTendencia etiquetas={datos.tendencia.dias} valores={datos.tendencia.valores} nombre="Incidencias" alto={300}
            vacio="Sin incidencias en los últimos 14 días." />
        </Panel>
      </div>
    </div>
  );
}

/** Abiertas con una meta pendiente ya excedida; abre el listado de Incidencias con ese filtro aplicado. */
function TarjetaFueraDeMeta({ datos, enlace }: { datos: DatosSeguimiento['fueraDeMeta']; enlace: boolean }) {
  const tarjeta = (
    <Kpi
      titulo="Incidencias fuera de meta"
      valor={formatear(datos.total)}
      detalle={<>
        {formatear(datos.sinAtender)} sin atender · {formatear(datos.sinResolver)} sin resolver
        {enlace && <span className="mt-0.5 block font-semibold text-marca-500 group-hover:underline">Ver incidencias →</span>}
      </>}
      clase={`h-full ${datos.total ? 'border-critico-borde bg-critico-fondo text-critico-texto' : 'border-exito-borde bg-exito-fondo text-exito-texto'}`}
    />
  );
  return enlace ? <Link href="/incidencias?meta=fuera" className="group rounded-tarjeta">{tarjeta}</Link> : tarjeta;
}
