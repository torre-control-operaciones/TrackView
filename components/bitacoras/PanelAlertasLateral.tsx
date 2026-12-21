'use client';

import { useEffect, useMemo, useState } from 'react';
import { BellRing, ChevronLeft, ChevronRight, X } from 'lucide-react';
import { alertaSeguimiento } from '@/lib/services/reglas';
import { DetalleIncidencia } from '@/components/centro-control/DetalleIncidencia';
import type { IncidenciaCentro } from '@/components/centro-control/tipos';

const TICK_RELOJ_MS = 15_000;
/** Aviso cuando falten 5 min o menos para la hora límite. */
const AVISO_MS = 5 * 60_000;

/**
 * Capa visual de Bitácoras: el mismo detalle + "Otra alerta" de Centro de control
 * en un panel que se despliega desde el borde derecho. Solo lee las incidencias
 * abiertas que ya trae el tablero (posteriores al corte; sin cerradas ni solo registro).
 */
export function PanelAlertasLateral({ incidencias, generadoEn, puedeEditar, versionDatos }: {
  incidencias: IncidenciaCentro[];
  generadoEn: string;
  puedeEditar: boolean;
  versionDatos: number;
}) {
  const [abierto, setAbierto] = useState(false);
  const [seleccionId, setSeleccionId] = useState<string | null>(null);
  const [descartados, setDescartados] = useState<Set<string>>(() => new Set());
  const [ahora, setAhora] = useState(() => new Date(generadoEn));

  useEffect(() => {
    setAhora(new Date());
    const t = setInterval(() => setAhora(new Date()), TICK_RELOJ_MS);
    return () => clearInterval(t);
  }, [generadoEn]);

  const conAlerta = useMemo(
    () => incidencias.filter((i) => i.estatus === 'abierta' && !i.soloRegistro)
      .map((i) => ({ ...i, alerta: alertaSeguimiento(i, ahora) })),
    [incidencias, ahora]
  );
  const seleccion = conAlerta.find((i) => i.id === seleccionId) ?? null;

  // Misma regla que Centro de control: vencidas primero y luego críticas abiertas (sin la seleccionada).
  const otrasAlertas = useMemo(() => {
    const resto = conAlerta.filter((i) => i.id !== seleccion?.id);
    return [
      ...resto.filter((i) => i.alerta?.tipo === 'vencido'),
      ...resto.filter((i) => i.alerta?.tipo !== 'vencido' && i.prioridad === 'Crítica')
    ];
  }, [conAlerta, seleccion?.id]);

  // > 0 y <= 5 min para la hora límite, la más próxima primero.
  const proximas = useMemo(() => conAlerta
    .map((i) => ({ i, ms: i.proximoSeguimiento ? Date.parse(i.proximoSeguimiento) - ahora.getTime() : NaN }))
    .filter(({ ms }) => ms > 0 && ms <= AVISO_MS)
    .sort((a, b) => a.ms - b.ms), [conAlerta, ahora]);
  const aviso = proximas.find(({ i }) => !descartados.has(i.id));

  const abrirCon = (id: string) => {
    setSeleccionId(id);
    setAbierto(true);
  };

  return (
    <>
      <button
        type="button"
        onClick={() => setAbierto((a) => !a)}
        aria-expanded={abierto}
        aria-controls="panel-alertas-bitacoras"
        aria-label={abierto ? 'Contraer panel de alertas' : `Desplegar panel de alertas${proximas.length ? ` (${proximas.length} por vencer en 5 min)` : ''}`}
        className={`fixed top-1/2 z-40 flex -translate-y-1/2 flex-col items-center gap-1 rounded-l-lg border border-r-0 px-1.5 py-3 shadow-lg transition-[right,background-color] duration-300 ${
          abierto ? 'right-[min(400px,100vw)]' : 'right-0'
        } ${proximas.length ? 'animate-pulse border-alerta-borde bg-alerta-fondo text-alerta-texto' : 'border-borde bg-superficie text-marca-500 hover:bg-marca-50'}`}
      >
        {abierto ? <ChevronRight className="size-5" aria-hidden /> : <ChevronLeft className="size-5" aria-hidden />}
        {proximas.length > 0 && <BellRing className="size-4" aria-hidden />}
        <span className="text-xs font-semibold [writing-mode:vertical-rl]">Alertas</span>
      </button>

      <div
        id="panel-alertas-bitacoras"
        inert={!abierto}
        className={`fixed inset-y-0 right-0 z-40 w-[min(400px,100vw)] overflow-y-auto bg-fondo p-3 shadow-2xl transition-transform duration-300 ${
          abierto ? 'translate-x-0' : 'translate-x-full'
        }`}
      >
        <DetalleIncidencia
          key={seleccion?.id ?? 'vacio'}
          incidencia={seleccion}
          ahora={ahora}
          puedeEditar={puedeEditar}
          versionDatos={versionDatos}
          otrasAlertas={otrasAlertas}
          alSeleccionar={setSeleccionId}
        />
      </div>

      {aviso && !abierto && (
        <div role="status" className="fixed bottom-6 right-14 z-40 flex max-w-sm items-start gap-2 rounded-lg border border-alerta-borde bg-alerta-fondo px-3 py-2.5 text-sm text-alerta-texto shadow-lg">
          <BellRing className="mt-0.5 size-4 shrink-0" aria-hidden />
          <button type="button" onClick={() => abrirCon(aviso.i.id)} className="text-left hover:underline">
            <b>{aviso.i.folio ?? 'Incidencia'}</b> vence en {Math.max(1, Math.ceil(aviso.ms / 60_000))} min
            {proximas.length > 1 && ` (+${proximas.length - 1} más)`}. Ver detalle
          </button>
          <button type="button" onClick={() => setDescartados((s) => new Set(s).add(aviso.i.id))} aria-label="Descartar aviso"
            className="shrink-0 rounded p-0.5 hover:bg-alerta-pildora">
            <X className="size-4" aria-hidden />
          </button>
        </div>
      )}
    </>
  );
}
