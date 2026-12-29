'use client';

import { useState, useTransition } from 'react';
import { useRouter } from 'next/navigation';
import type { ResultadoAdmin } from '@/app/(app)/administrar/acciones';
import { textoDuracion } from '@/lib/services/transferencia-reglas';

export { Modal } from '@/components/ficha-360/Modales';
export {
  Etiqueta, Pildora, Tarjeta, Vacio, claseBotonFila, claseBotonPrimario, claseBotonSecundario, claseCampo
} from '@/components/ficha-360/comunes';

/** Ejecuta una acción de Administrar, muestra su error y refresca la vista al terminar bien. */
export function useAccionAdmin() {
  const router = useRouter();
  const [error, setError] = useState<string | null>(null);
  const [pendiente, iniciar] = useTransition();
  function ejecutar(accion: () => Promise<ResultadoAdmin>, alTerminar?: () => void, alFallar?: () => void) {
    setError(null);
    iniciar(async () => {
      const r = await accion();
      if (!r.ok) { setError(r.error); alFallar?.(); return; }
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

export interface MetaCapturada {
  /** Texto del campo ('' = sin meta). */
  valor: string;
  unidad: 'min' | 'h';
}

export function metaDe(m: number | null): MetaCapturada {
  const enHoras = !!m && m >= 60 && m % 60 === 0;
  return { valor: m ? String(enHoras ? m / 60 : m) : '', unidad: enHoras ? 'h' : 'min' };
}

/** Meta capturada -> minutos (null = sin meta; NaN = valor no válido). */
export function minutosDe(m: MetaCapturada): number | null {
  if (!m.valor.trim()) return null;
  const n = Number(m.valor);
  if (!Number.isFinite(n) || n <= 0) return Number.NaN;
  return Math.round(m.unidad === 'h' ? n * 60 : n);
}

/** Número opcional + unidad. `alConfirmar`: al salir del número, con Enter o al cambiar la unidad. */
export function CampoMeta({ meta, alCambiar, alConfirmar, etiqueta, clase, id }: {
  meta: MetaCapturada; alCambiar: (m: MetaCapturada) => void; alConfirmar?: (m: MetaCapturada) => void;
  etiqueta: string; clase: string; id?: string;
}) {
  const minutos = minutosDe(meta);
  const horas = meta.unidad === 'h';
  return (
    <>
      <div className="flex items-center gap-2">
        <input
          id={id}
          type="number"
          inputMode="decimal"
          min={horas ? 0.25 : 1}
          step={horas ? 0.25 : 1}
          max={horas ? 720 : 43200}
          placeholder="Opcional"
          aria-label={etiqueta}
          aria-invalid={Number.isNaN(minutos)}
          value={meta.valor}
          onChange={(e) => alCambiar({ ...meta, valor: e.target.value })}
          onBlur={() => alConfirmar?.(meta)}
          onKeyDown={(e) => { if (e.key === 'Enter') alConfirmar?.(meta); }}
          className={`${clase} min-w-[92px] flex-1 aria-invalid:border-critico-borde`}
        />
        <select
          aria-label={`Unidad: ${etiqueta}`}
          value={meta.unidad}
          onChange={(e) => {
            const nueva = { ...meta, unidad: e.target.value as MetaCapturada['unidad'] };
            alCambiar(nueva);
            alConfirmar?.(nueva);
          }}
          className={`${clase} min-w-[102px] flex-1`}
        >
          <option value="min">minutos</option>
          <option value="h">horas</option>
        </select>
      </div>
      {minutos !== null && !horas && minutos >= 60 && (
        <p className="mt-1 text-[12px] text-tinta-suave">= {textoDuracion(minutos)}</p>
      )}
    </>
  );
}

/** Selector de área. Una guardada que ya no está en la lista se conserva como opción. */
export function SelectorArea({ areas, valor, vacio, alCambiar, ...props }: {
  areas: string[]; valor: string; vacio: string; alCambiar: (v: string) => void;
} & Omit<React.ComponentProps<'select'>, 'value' | 'onChange'>) {
  return (
    <select value={valor} onChange={(e) => alCambiar(e.target.value)} {...props}>
      <option value="">{vacio}</option>
      {(valor && !areas.includes(valor) ? [valor, ...areas] : areas).map((a) => <option key={a} value={a}>{a}</option>)}
    </select>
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
