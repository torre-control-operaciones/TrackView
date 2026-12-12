'use client';

import { useState, useTransition } from 'react';
import { useRouter } from 'next/navigation';
import type { ResultadoAdmin } from '@/app/(app)/administrar/acciones';

export { Modal } from '@/components/ficha-360/Modales';
export {
  Etiqueta, Pildora, Tarjeta, Vacio, claseBotonFila, claseBotonPrimario, claseBotonSecundario, claseCampo
} from '@/components/ficha-360/comunes';

/** Ejecuta una acción de Administrar, muestra su error y refresca la vista al terminar bien. */
export function useAccionAdmin() {
  const router = useRouter();
  const [error, setError] = useState<string | null>(null);
  const [pendiente, iniciar] = useTransition();
  function ejecutar(accion: () => Promise<ResultadoAdmin>, alTerminar?: () => void) {
    setError(null);
    iniciar(async () => {
      const r = await accion();
      if (!r.ok) { setError(r.error); return; }
      alTerminar?.();
      router.refresh();
    });
  }
  return { error, setError, pendiente, ejecutar };
}

export function MensajeError({ error }: { error: string | null }) {
  if (!error) return null;
  return <p role="alert" className="rounded-lg bg-critico-fondo px-3 py-2 text-sm text-critico-texto">{error}</p>;
}

/** Interruptor accesible (role="switch") con la paleta del sistema. */
export function Interruptor({ activo, alCambiar, etiqueta, deshabilitado }: {
  activo: boolean; alCambiar: (v: boolean) => void; etiqueta: string; deshabilitado?: boolean;
}) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={activo}
      aria-label={etiqueta}
      title={etiqueta}
      disabled={deshabilitado}
      onClick={() => alCambiar(!activo)}
      className={`relative inline-flex h-6 w-11 shrink-0 items-center rounded-full border transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-marca-100 disabled:cursor-not-allowed disabled:opacity-60 ${
        activo ? 'border-marca-500 bg-marca-500' : 'border-borde bg-neutro-pildora'
      }`}
    >
      <span className={`inline-block size-[18px] rounded-full bg-white shadow transition-transform ${activo ? 'translate-x-[21px]' : 'translate-x-[2px]'}`} />
    </button>
  );
}

/** Encabezado de tarjeta con título, descripción y acción opcional. */
export function EncabezadoTarjeta({ titulo, descripcion, children }: {
  titulo: string; descripcion?: string; children?: React.ReactNode;
}) {
  return (
    <div className="flex flex-wrap items-start justify-between gap-3 border-b border-borde px-5 py-4">
      <div className="min-w-0">
        <h2 className="text-[19px] font-bold leading-tight">{titulo}</h2>
        {descripcion && <p className="mt-0.5 text-[14px] text-tinta-suave">{descripcion}</p>}
      </div>
      {children}
    </div>
  );
}

export const claseTh = 'px-4 py-2.5 text-left text-[12.5px] font-semibold uppercase tracking-wide text-tinta-suave';
export const claseTd = 'px-4 py-3 align-middle text-[14.5px]';
