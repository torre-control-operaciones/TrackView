'use client';

import { useCallback, useEffect, useState } from 'react';
import {
  Camera, Clock, Gauge, LoaderCircle, MapPin, Radar, RefreshCw, ShieldAlert, Timer, Truck, UserRound, Workflow
} from 'lucide-react';
import type { CategoriaHallazgo, ResultadoPatrones, Severidad } from '@/lib/services/ia/patrones.service';

const ICONOS: Record<CategoriaHallazgo, React.ComponentType<{ className?: string }>> = {
  unidades: Truck,
  ubicaciones: MapPin,
  siniestros: ShieldAlert,
  velocidad: Gauge,
  estadias: Timer,
  horarios: Clock,
  atencion: Workflow,
  operadores: UserRound,
  camaras: Camera
};

const SEVERIDAD: Record<Severidad, { texto: string; pildora: string; borde: string }> = {
  alta: { texto: 'Foco rojo', pildora: 'bg-critico-fondo text-critico-texto border-critico-borde', borde: 'border-l-critico-texto' },
  media: { texto: 'Atención', pildora: 'bg-alerta-pildora text-alerta-texto border-alerta-borde', borde: 'border-l-alerta-texto' },
  baja: { texto: 'Observación', pildora: 'bg-neutro-pildora text-neutro-texto border-borde', borde: 'border-l-marca-500' }
};

const fecha = (iso: string) =>
  new Date(iso).toLocaleString('es-MX', { timeZone: 'America/Mexico_City', dateStyle: 'medium', timeStyle: 'short' });

/**
 * Tarjeta "Hallazgos y patrones detectados" (últimos 30 días). El análisis se genera una vez al día
 * para todos los usuarios; solo los administradores pueden recalcular el de hoy.
 * Se carga en el cliente para no retrasar los indicadores del servidor.
 */
export function HallazgosPatrones() {
  const [datos, setDatos] = useState<ResultadoPatrones | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [cargando, setCargando] = useState(true);

  const cargar = useCallback(async (forzar: boolean) => {
    setCargando(true);
    setError(null);
    try {
      const r = await fetch('/api/ia/patrones', { method: forzar ? 'POST' : 'GET', cache: 'no-store' });
      const j = (await r.json().catch(() => ({}))) as ResultadoPatrones & { error?: string };
      if (!r.ok) throw new Error(j.error || 'No se pudo completar el análisis de patrones.');
      setDatos(j);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Error de conexión.');
    } finally {
      setCargando(false);
    }
  }, []);

  useEffect(() => { void cargar(false); }, [cargar]);

  return (
    <section className="mt-4 rounded-tarjeta border border-borde bg-superficie">
      <header className="flex flex-wrap items-center gap-3 border-b border-borde-suave px-4 py-3.5">
        <span className="grid size-10 shrink-0 place-items-center rounded-xl bg-gradient-to-br from-lateral-950 to-lateral-activo text-white">
          <Radar className="size-5" aria-hidden />
        </span>
        <div className="min-w-0 flex-1">
          <h3 className="text-lg font-bold leading-tight">Hallazgos y patrones detectados</h3>
          <p className="text-sm text-tinta-suave">
            Últimos 30 días · incidencias, seguimientos, estadías, velocidad, cámaras, unidades y operadores
            {datos && <> · Análisis diario · generado {fecha(datos.generadoEn)}{datos.proximaActualizacion ? ` · próximo ${fecha(datos.proximaActualizacion)}` : ''}</>}
          </p>
        </div>
        {datos?.puedeRecalcular && (
          <button
            type="button"
            onClick={() => {
              if (window.confirm('El análisis se genera una vez al día para todos los usuarios. ¿Recalcular el de hoy?')) void cargar(true);
            }}
            disabled={cargando}
            title="Solo administradores: vuelve a generar el análisis de hoy"
            className="inline-flex h-10 items-center gap-2 rounded-lg border border-borde bg-superficie px-4 text-sm font-semibold text-tinta transition-colors hover:bg-marca-50 disabled:opacity-60"
          >
            {cargando ? <LoaderCircle className="size-4 animate-spin" aria-hidden /> : <RefreshCw className="size-4" aria-hidden />}
            {cargando ? 'Analizando…' : 'Recalcular hoy'}
          </button>
        )}
      </header>

      <div className="p-4" aria-live="polite" aria-busy={cargando}>
        {error && (
          <p className="rounded-lg border border-critico-borde bg-critico-fondo px-3 py-2.5 text-sm text-critico-texto">{error}</p>
        )}

        {!datos && cargando && (
          <ul className="grid grid-cols-1 gap-3 lg:grid-cols-2" aria-label="Cargando hallazgos">
            {[0, 1, 2, 3].map((i) => (
              <li key={i} className="h-28 animate-pulse rounded-xl border border-borde-suave bg-superficie-suave" />
            ))}
          </ul>
        )}

        {datos && (
          <div className={cargando ? 'opacity-60 transition-opacity' : ''}>
            <p className="rounded-lg bg-marca-50 px-3 py-2.5 text-[15px] text-tinta">{datos.resumen}</p>
            {datos.fuente === 'ia' && datos.modelo && (
              <p className="mt-1.5 text-xs text-tinta-suave">Redactado con IA ({datos.modelo.split('/').pop()}) a partir de las cifras del motor interno.</p>
            )}
            {datos.aviso && <p className="mt-2 text-sm text-alerta-texto">{datos.aviso}</p>}

            {datos.hallazgos.length === 0 ? (
              <p className="py-8 text-center text-sm text-tinta-suave">No se detectaron patrones repetitivos en el período.</p>
            ) : (
              <ul className="mt-3 grid grid-cols-1 gap-3 lg:grid-cols-2">
                {datos.hallazgos.map((h, i) => {
                  const Icono = ICONOS[h.categoria] ?? Radar;
                  const sev = SEVERIDAD[h.severidad] ?? SEVERIDAD.media;
                  return (
                    <li key={i} className={`rounded-xl border border-borde border-l-4 ${sev.borde} bg-superficie p-3.5`}>
                      <div className="flex items-start gap-3">
                        <span className="grid size-9 shrink-0 place-items-center rounded-lg border border-marca-100 bg-marca-50 text-marca-500">
                          <Icono className="size-[18px]" aria-hidden />
                        </span>
                        <div className="min-w-0 flex-1">
                          <div className="flex flex-wrap items-center gap-2">
                            <h4 className="font-semibold leading-snug">{h.titulo}</h4>
                            <span className={`rounded-full border px-2 py-0.5 text-xs font-semibold ${sev.pildora}`}>{sev.texto}</span>
                          </div>
                          <p className="mt-1 text-sm text-tinta">{h.descripcion}</p>
                          {h.evidencia && <p className="mt-1.5 text-sm text-tinta-suave"><b className="font-medium text-tinta">Evidencia:</b> {h.evidencia}</p>}
                          {h.recomendacion && <p className="mt-1 text-sm text-marca-700"><b className="font-medium">Acción sugerida:</b> {h.recomendacion}</p>}
                        </div>
                      </div>
                    </li>
                  );
                })}
              </ul>
            )}

            <p className="mt-3 text-xs text-tinta-suave">
              Registros analizados: {datos.registros.incidencias} incidencias · {datos.registros.seguimientos} seguimientos ·{' '}
              {datos.registros.estadias} estadías · {datos.registros.velocidades} eventos de velocidad ·{' '}
              {datos.registros.unidades} unidades · {datos.registros.operadores} operadores.
            </p>
          </div>
        )}
      </div>
    </section>
  );
}
