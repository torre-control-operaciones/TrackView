'use client';

import { useEffect, useState } from 'react';
import { CircleCheck, Hourglass } from 'lucide-react';
import { estadoTransferencia, textoDuracion, type DatosTransferencia } from '@/lib/services/transferencia-reglas';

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

/**
 * Cronómetro de atención del área destino:
 * "En área SIS · 42 min esperando atención" (en vivo) o
 * "Área SIS respondió en 38 min" (una vez registrada la atención o el cierre).
 */
export function CajaTiempoArea({ incidencia, ahora, className = '' }: {
  incidencia: DatosTransferencia;
  ahora?: Date;
  className?: string;
}) {
  const reloj = useAhora(ahora);
  const t = estadoTransferencia(incidencia, reloj);
  if (!t) return null;
  const esperando = t.estado === 'esperando';
  const tono = esperando
    ? t.excedida ? 'border-critico-borde bg-critico-fondo text-critico-texto' : 'border-[#ecd28e] bg-alerta-fondo text-alerta-texto'
    : t.excedida ? 'border-alerta-borde bg-alerta-fondo text-alerta-texto' : 'border-exito-borde bg-exito-fondo text-exito-texto';
  const Icono = esperando ? Hourglass : CircleCheck;
  return (
    <section aria-label="Tiempo de atención del área" className={`rounded-lg border px-3 py-2 ${tono} ${className}`}>
      <p className="flex items-center gap-2 text-[14px] font-semibold" aria-live="polite">
        <Icono className="size-4 shrink-0" strokeWidth={2} aria-hidden />
        <span suppressHydrationWarning>{t.texto}</span>
      </p>
      {t.meta !== null && (
        <p className="mt-0.5 pl-6 text-[12.5px]" suppressHydrationWarning>
          Meta del área: {textoDuracion(t.meta)}
          {t.excedida
            ? ` · excedida por ${textoDuracion(t.minutos - t.meta)}`
            : esperando ? ` · quedan ${textoDuracion(t.meta - t.minutos)}` : ' · dentro de la meta'}
        </p>
      )}
    </section>
  );
}

/** Versión de una línea para tablas: "42 min esperando" bajo el nombre del área. */
export function TiempoAreaCompacto({ incidencia, ahora }: { incidencia: DatosTransferencia; ahora?: Date }) {
  const reloj = useAhora(ahora);
  const t = estadoTransferencia(incidencia, reloj);
  if (!t || t.estado !== 'esperando') return null;
  return (
    <span
      suppressHydrationWarning
      title={t.texto}
      className={`block text-[11.5px] font-semibold leading-tight ${t.excedida ? 'text-critico-texto' : 'text-alerta-texto'}`}
    >
      {textoDuracion(t.minutos)} esperando
    </span>
  );
}
