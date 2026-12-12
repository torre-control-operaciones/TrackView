'use client';

import dynamic from 'next/dynamic';
import type { PropsMapa } from './MapaCalor';

/** Leaflet lee `window` al importarse: el mapa se carga solo en el navegador. */
const MapaCalor = dynamic(() => import('./MapaCalor'), {
  ssr: false,
  loading: () => (
    <div className="flex h-[420px] animate-pulse items-center justify-center rounded-xl border border-borde bg-superficie-suave text-sm text-tinta-suave">
      Cargando mapa…
    </div>
  )
});

export function MapaAnalisis(props: PropsMapa) {
  if (!props.puntos.length && !props.marcadores?.length) {
    return (
      <div className="flex h-[200px] items-center justify-center rounded-xl border border-dashed border-borde text-sm text-tinta-suave">
        Sin registros con ubicación en el período.
      </div>
    );
  }
  return <MapaCalor {...props} />;
}
