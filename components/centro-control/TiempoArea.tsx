'use client';

import { useEffect, useState } from 'react';
import { Timer } from 'lucide-react';
import { textoDuracion, textoMeta, textoReloj, tiemposArea, type DatosTransferencia } from '@/lib/services/transferencia-reglas';
import { TONO_META } from './Pildoras';

const TICK_MS = 30_000;

/** Hora actual que avanza sola (si no la provee el padre). */
function useAhora(externa?: Date): Date {
  const [propia, setPropia] = useState(() => new Date());
  useEffect(() => {
    if (externa) return;
    const t = setInterval(() => setPropia(new Date()), TICK_MS);
    return () => clearInterval(t);
  }, [externa]);
  return externa ?? propia;
}

/** Respuesta y resolución del área, en vivo, con su meta y resultado. */
export function CajaTiempoArea({ incidencia, ahora, className = '' }: {
  incidencia: DatosTransferencia;
  ahora?: Date;
  className?: string;
}) {
  const reloj = useAhora(ahora);
  const t = tiemposArea(incidencia, reloj);
  if (!t) return null;
  return (
    <section aria-label="Tiempos del área" className={`rounded-lg border border-borde bg-superficie px-3 py-2 ${className}`}>
      <p className="flex items-center gap-2 text-[13.5px] font-semibold">
        <Timer className="size-4 shrink-0 text-tinta-suave" aria-hidden />
        Tiempos de {t.area}
      </p>
      <dl className="mt-1 space-y-1 text-[13px]">
        {([['Respuesta', t.respuesta], ['Resolución', t.resolucion]] as const).map(([nombre, m]) => (
          <div key={nombre} className="grid grid-cols-[5rem_1fr] gap-x-2">
            <dt className="text-tinta-suave">{nombre}</dt>
            <dd suppressHydrationWarning>
              {!m ? <span className="text-tinta-suave">Sin registro</span> : (
                <>
                  <span className="font-semibold tabular-nums">{textoReloj(m.minutos)}</span>
                  {!m.terminado && <span className="text-tinta-suave"> · corriendo</span>}
                  <span className={`flex items-center gap-1.5 text-[12.5px] font-medium ${TONO_META[m.nivel].texto}`}>
                    <span className={`size-2 shrink-0 rounded-full ${TONO_META[m.nivel].punto}`} aria-hidden />
                    {textoMeta(m)}{m.meta !== null && ` (meta ${textoDuracion(m.meta)})`}
                  </span>
                </>
              )}
            </dd>
          </div>
        ))}
      </dl>
    </section>
  );
}

/**
 * Una línea para tablas: tiempo desde la asignación (se detiene al resolver). El color es el de la
 * meta en curso: respuesta mientras está por atender (si tiene), resolución después.
 */
export function TiempoAreaCompacto({ incidencia, ahora }: { incidencia: DatosTransferencia; ahora?: Date }) {
  const reloj = useAhora(ahora);
  const t = tiemposArea(incidencia, reloj);
  const esperando = !!t?.respuesta && !t.respuesta.terminado && t.respuesta.meta !== null;
  const m = esperando ? t.respuesta : t?.resolucion;
  if (!m) return null;
  const texto = `${esperando ? 'Respuesta' : 'Resolución'}: ${textoMeta(m)}`;
  return (
    <span suppressHydrationWarning title={texto}
      className={`flex items-center gap-1.5 text-[12px] font-semibold leading-tight tabular-nums ${TONO_META[m.nivel].texto}`}>
      <span className={`size-2 shrink-0 rounded-full ${TONO_META[m.nivel].punto}`} aria-hidden />
      {textoReloj(m.minutos)}
      <span className="sr-only">{texto}</span>
    </span>
  );
}
