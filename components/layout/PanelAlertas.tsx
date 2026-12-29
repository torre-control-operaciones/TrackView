'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ChevronLeft, ChevronRight, X } from 'lucide-react';
import { duracion } from '@/lib/services/reglas';
import { tipoConSituacion } from '@/lib/services/catalogos-reglas';
import { formatearNombreOperador } from '@/lib/utils/nombres';
import { avisosNuevos, claveAviso, semaforo, type ColorSemaforo } from '@/lib/utils/semaforo';
import type { IncidenciaCentro } from '@/components/centro-control/tipos';
import { useTiempoReal } from '@/components/tiempo-real/TiempoReal';

const TABLAS_TIEMPO_REAL = ['INCIDENCIAS', 'SEGUIMIENTOS'] as const;
/** Respaldo de Realtime: relectura periódica. */
const RELECTURA_MS = 60_000;
const nada = () => {};

const TICK_RELOJ_MS = 1_000;
const DURACION_AVISO_MS = 7_000;
/** Avisos simultáneos en pantalla; los demás esperan turno (su tiempo corre al mostrarse). */
const MAX_AVISOS = 3;

const COLORES: ColorSemaforo[] = ['rojo', 'amarillo', 'verde'];
const ESTILO = {
  rojo: {
    titulo: 'Vencidas', vacio: 'No hay seguimientos vencidos.', texto: 'text-critico-texto',
    boton: 'border-critico-borde bg-critico-fondo text-critico-texto', activo: 'ring-2 ring-critico-texto', tarjeta: 'border-l-critico-texto'
  },
  amarillo: {
    titulo: 'Próximas a vencer', vacio: 'Ningún seguimiento vence en los próximos 5 min.', texto: 'text-alerta-texto',
    boton: 'border-alerta-borde bg-alerta-pildora text-alerta-texto', activo: 'ring-2 ring-[#e0a100]', tarjeta: 'border-l-[#e0a100]'
  },
  verde: {
    titulo: 'Dentro de plazo', vacio: 'No hay incidencias dentro de plazo.', texto: 'text-exito-texto',
    boton: 'border-exito-borde bg-exito-fondo text-exito-texto', activo: 'ring-2 ring-[#1f9a3a]', tarjeta: 'border-l-[#1f9a3a]'
  }
} satisfies Record<ColorSemaforo, Record<string, string>>;

type Alerta = IncidenciaCentro & { color: ColorSemaforo; ms: number | null };

// Fuera del componente: volver a montar el panel no repite los avisos ya mostrados.
const vistos = new Set<string>();
let evaluado = false;

function textoTiempo({ color, ms }: Alerta): string {
  if (ms === null) return 'Sin hora límite';
  if (color === 'rojo') return ms > -60_000 ? 'Vencida ahora' : `Vencida hace ${duracion(Math.floor(-ms / 60_000))}`;
  if (color === 'verde') return `Faltan ${duracion(Math.ceil(ms / 60_000))}`;
  const s = Math.ceil(ms / 1000);
  return `Vence en ${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')} min`;
}

/**
 * Alertas en todas las pantallas (layout principal): lee sus propios datos, en vivo,
 * sin recargar la página que se está viendo.
 */
export function PanelAlertas() {
  const [incidencias, setIncidencias] = useState<IncidenciaCentro[] | null>(null);
  const [error, setError] = useState(false);
  const turno = useRef(0);

  const releer = useCallback(async () => {
    const mio = ++turno.current;
    try {
      const r = await fetch('/api/alertas', { cache: 'no-store' });
      if (!r.ok) throw new Error(String(r.status));
      const datos = (await r.json()) as IncidenciaCentro[];
      // Una respuesta atrasada no pisa a otra más reciente.
      if (mio !== turno.current) return;
      setIncidencias(datos);
      setError(false);
    } catch {
      if (mio === turno.current) setError(true);
    }
  }, []);

  useEffect(() => void releer(), [releer]);
  useTiempoReal('alertas', TABLAS_TIEMPO_REAL, nada, RELECTURA_MS, releer);

  // Sin la primera lectura no se muestra: los contadores en 0 serían falsos.
  return incidencias && <PanelLateral incidencias={incidencias} error={error} />;
}

/**
 * Panel flotante de SOLO LECTURA con las incidencias activas separadas por
 * semáforo, y avisos al pasar a "por vencer" o "vencida".
 */
function PanelLateral({ incidencias, error }: { incidencias: IncidenciaCentro[]; error: boolean }) {
  const [abierto, setAbierto] = useState(false);
  const [elegido, setElegido] = useState<ColorSemaforo | null>(null);
  const [avisos, setAvisos] = useState<string[]>([]);
  const [ahora, setAhora] = useState(() => Date.now());

  useEffect(() => {
    const t = setInterval(() => setAhora(Date.now()), TICK_RELOJ_MS);
    return () => clearInterval(t);
  }, []);

  // La hora límite más próxima (o más vencida) primero; sin hora límite al final.
  const alertas = useMemo<Alerta[]>(() => incidencias
    .map((i) => ({ ...i, ...semaforo(i.proximoSeguimiento, ahora) }))
    .sort((a, b) => (a.ms ?? Number.MAX_VALUE) - (b.ms ?? Number.MAX_VALUE)), [incidencias, ahora]);

  useEffect(() => {
    const nuevos = avisosNuevos(alertas, vistos, !evaluado);
    evaluado = true;
    if (nuevos.length) setAvisos((a) => [...a, ...nuevos]);
  }, [alertas]);

  const cuenta = { rojo: 0, amarillo: 0, verde: 0 };
  for (const a of alertas) cuenta[a.color]++;
  // Sin elección del usuario se muestra el color más urgente que tenga incidencias.
  const color = elegido ?? COLORES.find((c) => cuenta[c] > 0) ?? 'rojo';
  const visibles = alertas.filter((a) => a.color === color);
  const urgente = cuenta.rojo ? 'rojo' : cuenta.amarillo ? 'amarillo' : null;
  // Si la incidencia se atiende, se cierra o cambia de color, su aviso anterior desaparece.
  const avisosVisibles = avisos.flatMap((clave) => alertas.find((a) => claveAviso(a) === clave) ?? []).slice(0, MAX_AVISOS);
  const cerrarAviso = (clave: string) => setAvisos((a) => a.filter((c) => c !== clave));

  return (
    <>
      {/* Encima de tablas, gráficas y encabezados fijos (z-30); debajo del menú móvil (z-40) y los modales (z-50+). */}
      <aside
        aria-label="Alertas de seguimiento"
        className={`fixed right-0 top-16 z-[35] w-80 max-w-[calc(100vw-3rem)] transition-transform duration-300 ${abierto ? '' : 'translate-x-full'}`}
      >
        <button
          type="button"
          onClick={() => setAbierto((a) => !a)}
          aria-expanded={abierto}
          aria-controls="panel-alertas"
          aria-label={`${abierto ? 'Contraer' : 'Desplegar'} panel de alertas: ${cuenta.rojo} vencidas, ${cuenta.amarillo} próximas a vencer, ${cuenta.verde} dentro de plazo`}
          className={`absolute right-full top-0 flex flex-col items-center gap-1 rounded-l-lg border border-r-0 px-1.5 py-2.5 shadow-lg ${
            urgente ? ESTILO[urgente].boton : 'border-borde bg-superficie text-marca-500 hover:bg-marca-50'
          }`}
        >
          {abierto ? <ChevronRight className="size-5" aria-hidden /> : <ChevronLeft className="size-5" aria-hidden />}
          <span className="text-xs font-semibold [writing-mode:vertical-rl]">Alertas</span>
          {urgente && <span className="text-xs font-bold">{cuenta[urgente]}</span>}
        </button>

        <div
          id="panel-alertas"
          inert={!abierto}
          className={`flex max-h-[calc(100dvh-10rem)] flex-col rounded-bl-tarjeta border border-r-0 border-borde bg-superficie ${abierto ? 'shadow-2xl' : ''}`}
        >
          <div role="group" aria-label="Filtrar por semáforo" className="grid shrink-0 grid-cols-3 gap-2 border-b border-borde p-2.5">
            {COLORES.map((c) => (
              <button
                key={c}
                type="button"
                aria-pressed={c === color}
                onClick={() => setElegido(c)}
                className={`flex flex-col items-center justify-between gap-0.5 rounded-lg border px-1 py-1.5 ${ESTILO[c].boton} ${c === color ? ESTILO[c].activo : 'hover:brightness-95'}`}
              >
                <span className="text-xl font-bold leading-none">{cuenta[c]}</span>
                <span className="text-center text-[11px] font-semibold leading-tight">{ESTILO[c].titulo}</span>
              </button>
            ))}
          </div>
          {error && <p role="status" className="shrink-0 px-3 pt-2 text-xs font-medium text-alerta-texto">Sin conexión: se muestran los últimos datos recibidos.</p>}
          {visibles.length ? (
            <ul tabIndex={0} aria-label={ESTILO[color].titulo} className="min-h-0 space-y-2 overflow-y-auto p-2.5">
              {visibles.map((a) => (
                <li key={a.id} className={`rounded-lg border border-l-4 border-borde px-2.5 py-2 ${ESTILO[a.color].tarjeta}`}>
                  <div className="flex items-baseline justify-between gap-2 text-[13px]">
                    <b>{a.folio ?? 'Sin folio'}</b>
                    <span className={`text-right text-xs font-semibold ${ESTILO[a.color].texto}`}>{textoTiempo(a)}</span>
                  </div>
                  <DatosIncidencia a={a} />
                </li>
              ))}
            </ul>
          ) : <p className="px-3 py-5 text-center text-[13px] text-tinta-suave">{ESTILO[color].vacio}</p>}
        </div>
      </aside>

      <div role="status" className={`pointer-events-none fixed right-12 top-4 z-[45] flex w-72 max-w-[calc(100vw-4rem)] flex-col gap-2 ${abierto ? 'sm:right-[23rem]' : ''}`}>
        {avisosVisibles.map((a) => {
          const clave = claveAviso(a);
          return (
            <Aviso
              key={clave}
              a={a}
              alCerrar={() => cerrarAviso(clave)}
              alAbrir={() => {
                setElegido(a.color);
                setAbierto(true);
                cerrarAviso(clave);
              }}
            />
          );
        })}
      </div>
    </>
  );
}

function DatosIncidencia({ a }: { a: Alerta }) {
  return (
    <>
      <span className="mt-0.5 block text-[13px] font-medium leading-snug">{tipoConSituacion(a) ?? 'Sin tipo'}</span>
      <span className="mt-0.5 block text-xs leading-snug text-tinta-suave">
        {formatearNombreOperador(a.operador) ?? 'Sin operador'} · Unidad {a.unidad ?? '—'}
      </span>
    </>
  );
}

/** Aviso flotante: entra de derecha a izquierda y se retira solo. */
function Aviso({ a, alAbrir, alCerrar }: { a: Alerta; alAbrir: () => void; alCerrar: () => void }) {
  // El reloj repinta cada segundo: la referencia evita reiniciar la cuenta regresiva.
  const cerrar = useRef(alCerrar);
  cerrar.current = alCerrar;
  useEffect(() => {
    const t = setTimeout(() => cerrar.current(), DURACION_AVISO_MS);
    return () => clearTimeout(t);
  }, []);

  return (
    <div className={`pointer-events-auto flex animate-aviso items-start rounded-lg border border-l-4 border-borde bg-superficie shadow-xl ${ESTILO[a.color].tarjeta}`}>
      <button type="button" onClick={alAbrir} className="min-w-0 flex-1 rounded-lg py-2 pl-2.5 text-left">
        <span className="flex flex-wrap items-center gap-x-2 gap-y-1 text-[13px]">
          <span className={`rounded-full px-2 py-0.5 text-[11px] font-bold ${a.color === 'rojo' ? 'bg-critico-texto text-white' : 'bg-alerta-pildora text-alerta-texto'}`}>
            {a.color === 'rojo' ? 'Vencida' : 'Por vencer (≤ 5 min)'}
          </span>
          <b>{a.folio ?? 'Sin folio'}</b>
        </span>
        <DatosIncidencia a={a} />
      </button>
      <button type="button" onClick={alCerrar} aria-label="Cerrar aviso" className="m-1 shrink-0 rounded p-1.5 text-tinta-suave hover:bg-superficie-suave">
        <X className="size-4" aria-hidden />
      </button>
    </div>
  );
}
