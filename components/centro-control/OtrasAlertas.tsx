'use client';

import { useState } from 'react';
import { ChevronRight, TriangleAlert } from 'lucide-react';
import type { AlertaSeguimiento } from '@/lib/types/dominio';
import type { Prioridad } from '@/lib/types/operacion';
import { Pildora } from './Pildoras';

const MAX_ALERTAS = 3;

export interface ItemOtraAlerta {
  id: string;
  folio: string | null;
  tipo: string | null;
  prioridad?: Prioridad;
  alerta: AlertaSeguimiento | null;
}

/**
 * "Otra alerta": bloque compacto con otras incidencias abiertas que requieren
 * atención (vencidas y, si se pasan, críticas), distintas a la seleccionada.
 * Se usa en el panel derecho de Incidencias y del Centro de control.
 */
export function OtrasAlertas({ alertas, alSeleccionar, vacio = 'No hay otras incidencias con seguimiento vencido.' }: {
  alertas: ItemOtraAlerta[];
  alSeleccionar: (id: string) => void;
  vacio?: string;
}) {
  const [todas, setTodas] = useState(false);
  const mostradas = todas ? alertas : alertas.slice(0, MAX_ALERTAS);
  return (
    <section className="mt-4" aria-label="Otras alertas">
      <h3 className="text-[16px] font-bold xl:text-[17px]">{alertas.length > 1 ? 'Otras alertas' : 'Otra alerta'}</h3>
      {!alertas.length ? (
        <p className="mt-1.5 rounded-[10px] border border-borde bg-superficie-suave px-3 py-2 text-[13px] text-tinta-suave">{vacio}</p>
      ) : (
        <ul className="mt-1.5 space-y-1.5">
          {mostradas.map((v) => (
            <li key={v.id}>
              <button
                type="button"
                onClick={() => alSeleccionar(v.id)}
                className="flex w-full items-center gap-2.5 rounded-[10px] border border-critico-borde bg-critico-fondo px-3 py-1.5 text-left transition-colors hover:border-critico-texto/40"
              >
                <TriangleAlert className="size-4 shrink-0 text-critico-texto" aria-hidden />
                <span className="min-w-0 flex-1 truncate text-[14px] font-semibold">
                  {v.folio ?? 'Sin folio'}{v.tipo ? ` · ${v.tipo}` : ''}
                </span>
                <Pildora tono="critico" className="rounded-lg !bg-critico-borde/70 px-2 py-0.5 text-[12.5px] font-semibold">
                  {v.alerta?.tipo === 'vencido' || v.alerta?.tipo === 'critica_sin_area' ? v.alerta.texto : v.prioridad === 'Crítica' ? 'Crítica' : v.alerta?.texto}
                </Pildora>
              </button>
            </li>
          ))}
        </ul>
      )}
      {alertas.length > MAX_ALERTAS && (
        <button
          type="button"
          onClick={() => setTodas((t) => !t)}
          className="mt-1.5 flex items-center gap-1 text-[13px] font-semibold text-marca-500 hover:underline"
        >
          {todas ? 'Ver menos' : `Ver las ${alertas.length} alertas`}
          <ChevronRight className={`size-4 transition-transform ${todas ? '-rotate-90' : 'rotate-90'}`} aria-hidden />
        </button>
      )}
    </section>
  );
}
