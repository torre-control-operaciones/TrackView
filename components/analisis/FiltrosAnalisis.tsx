'use client';

import { useTransition } from 'react';
import { usePathname, useRouter } from 'next/navigation';
import { ChevronDown, LoaderCircle } from 'lucide-react';
import { claseCampo } from '@/components/ficha-360/comunes';

interface Opcion { clave: string; nombre: string }

/** Selector de período y área: actualiza la URL (?periodo=…&area=…) y el servidor recalcula. */
export function FiltrosAnalisis({
  periodo, area, periodos, areas
}: {
  periodo: string; area: string | null; periodos: Opcion[]; areas: Opcion[];
}) {
  const router = useRouter();
  const ruta = usePathname();
  const [cargando, iniciar] = useTransition();

  function cambiar(campo: 'periodo' | 'area', valor: string) {
    const q = new URLSearchParams();
    const siguiente = { periodo, area: area ?? 'todas', [campo]: valor };
    if (siguiente.periodo !== '90') q.set('periodo', siguiente.periodo);
    if (siguiente.area !== 'todas') q.set('area', siguiente.area);
    const s = q.toString();
    iniciar(() => router.push(s ? `${ruta}?${s}` : ruta, { scroll: false }));
  }

  return (
    <div className="flex flex-wrap items-center gap-3" aria-busy={cargando}>
      {cargando && <LoaderCircle className="size-5 animate-spin text-marca-500" aria-label="Actualizando" />}
      <Selector etiqueta="Área" valor={area ?? 'todas'} opciones={[{ clave: 'todas', nombre: 'Todas las áreas' }, ...areas]}
        onCambio={(v) => cambiar('area', v)} disabled={cargando} />
      <Selector etiqueta="Período" valor={periodo} opciones={periodos}
        onCambio={(v) => cambiar('periodo', v)} disabled={cargando} />
    </div>
  );
}

function Selector({
  etiqueta, valor, opciones, onCambio, disabled
}: {
  etiqueta: string; valor: string; opciones: Opcion[]; onCambio: (v: string) => void; disabled: boolean;
}) {
  return (
    <div className="relative">
      <select
        value={valor}
        onChange={(e) => onCambio(e.target.value)}
        aria-label={etiqueta}
        disabled={disabled}
        className={`${claseCampo} w-52 appearance-none bg-superficie pr-10`}
      >
        {opciones.map((o) => <option key={o.clave} value={o.clave}>{o.nombre}</option>)}
      </select>
      <ChevronDown className="pointer-events-none absolute right-3 top-1/2 size-5 -translate-y-1/2 text-tinta-suave" aria-hidden />
    </div>
  );
}
