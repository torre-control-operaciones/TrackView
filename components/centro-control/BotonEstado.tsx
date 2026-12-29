'use client';

import { useState, useTransition } from 'react';
import { ArrowRight, LoaderCircle, RotateCcw } from 'lucide-react';
import { actualizarEstadoIncidencia } from '@/app/(app)/acciones';
import type { EstadoVisualIncidencia } from '@/lib/types/dominio';
import type { IncidenciaCentro } from './tipos';

/**
 * "Actualizar → En proceso": avanza la incidencia al siguiente estado con un clic.
 * Resuelta: quien puede validar la cierra o la rechaza (regresa a En proceso).
 * No muestra nada si el usuario no puede cambiarla.
 */
export function BotonEstado({ incidencia: i, compacto = false, className = '' }: {
  incidencia: Pick<IncidenciaCentro, 'id' | 'folio' | 'estadoVisual' | 'acciones'>;
  /** Tamaño para tablas. */
  compacto?: boolean;
  className?: string;
}) {
  const [error, setError] = useState<string | null>(null);
  const [guardando, iniciar] = useTransition();
  if (!i.acciones.length && !error) return null;

  const cambiar = (hacia: EstadoVisualIncidencia) => {
    setError(null);
    iniciar(async () => {
      try {
        const r = await actualizarEstadoIncidencia(i.id, i.estadoVisual, hacia);
        if (!r.ok) setError(r.error);
      } catch {
        setError('No se pudo guardar. Revisa tu conexión e intenta de nuevo.');
      }
    });
  };
  const tamano = compacto ? 'h-9 px-2.5 text-[12.5px]' : 'h-11 flex-1 px-3 text-[14.5px]';

  return (
    // La fila de la tabla también responde a clic, Enter y espacio: aquí no debe seleccionarse.
    <div className={className} onClick={(e) => e.stopPropagation()} onKeyDown={(e) => { if (e.key !== 'Escape') e.stopPropagation(); }}>
      <div className="flex gap-1.5">
        {i.acciones.map((hacia) => {
          const rechazo = i.estadoVisual === 'Resuelta' && hacia === 'En proceso';
          const Icono = guardando ? LoaderCircle : rechazo ? RotateCcw : ArrowRight;
          const icono = <Icono className={`size-3.5 shrink-0 ${guardando ? 'animate-spin' : ''}`} aria-hidden />;
          return (
            <button
              key={hacia}
              type="button"
              disabled={guardando}
              onClick={() => cambiar(hacia)}
              title={rechazo ? 'La incidencia continúa: regresa a En proceso sin reiniciar el tiempo' : 'Actualizar estado'}
              aria-label={`${rechazo ? 'Rechazar resolución' : `Actualizar estado a ${hacia}`}${i.folio ? ` de ${i.folio}` : ''}`}
              className={`inline-flex items-center justify-center gap-1 whitespace-nowrap rounded-lg font-semibold disabled:opacity-60 ${tamano} ${
                rechazo ? 'border border-critico-borde bg-superficie text-critico-texto hover:bg-critico-fondo' : 'bg-marca-500 text-white hover:bg-marca-600'
              }`}
            >
              {rechazo ? <>{icono} Rechazar</> : <>Actualizar {icono} {hacia}</>}
            </button>
          );
        })}
      </div>
      {error && <p role="alert" className={`mt-1 whitespace-normal text-[12px] text-critico-texto ${compacto ? 'max-w-[200px]' : ''}`}>{error}</p>}
    </div>
  );
}
