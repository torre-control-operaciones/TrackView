'use client';

/**
 * Cuerpo interactivo de la pestaña Estadías: fila de 3 rankings Top 10, y
 * debajo el mapa de calor (70 %) junto a los 10 estados con más estadías
 * (30 %). Al hacer clic en la barra de un operador, el mapa muestra solo sus
 * estadías; un segundo clic o «Limpiar filtro» regresa al panorama general.
 */
import { useMemo, useState } from 'react';
import { MapPinned, X } from 'lucide-react';
import type { Conteo, DatosEstadias, FilaRanking, PuntoMapa } from '@/lib/services';
import { BarrasHorizontales, type DatoBarra } from './Graficas';
import { MapaAnalisis } from './MapaAnalisis';
import { COLORES, formatear } from './formato';
import { Panel } from './Desglose';

const COLOR_ESTADIA = '#ea580c';

const aBarras = (r: FilaRanking[]): DatoBarra[] =>
  r.map((x) => ({ etiqueta: x.operador, valor: x.valor, extra: x.extra, detalle: x.detalle }));

type Props = Pick<DatosEstadias, 'riesgo' | 'topReincidencia' | 'topProlongadas' | 'topCercanas' | 'porOperador'> & {
  porEstado: Conteo[];
  distanciaCercana: number;
};

export function EstadiasInteractivas({
  riesgo, topReincidencia, topProlongadas, topCercanas, porOperador, porEstado, distanciaCercana
}: Props) {
  const [operador, setOperador] = useState<string | null>(null);
  const alternar = (nombre: string) => setOperador((actual) => (actual === nombre ? null : nombre));

  const mapa = useMemo(() => {
    if (!operador) return { puntos: riesgo.puntos, marcadores: riesgo.marcadores };
    const marcadores = porOperador[operador] ?? [];
    const calor = new Map<string, PuntoMapa>();
    for (const m of marcadores) {
      const k = `${m.lat.toFixed(3)},${m.lng.toFixed(3)}`;
      const p = calor.get(k);
      if (p) p.peso += 1; else calor.set(k, { lat: m.lat, lng: m.lng, peso: 1 });
    }
    return { puntos: [...calor.values()], marcadores };
  }, [operador, porOperador, riesgo]);

  const top10Estados = useMemo(() => porEstado.filter((e) => e.etiqueta !== 'Sin estado').slice(0, 10), [porEstado]);

  const detalleMapa = operador ? (
    <><MapPinned className="mr-1 inline size-4" aria-hidden />Estadías del operador seleccionado · {formatear(mapa.marcadores.length)} con coordenadas · ● naranja: estadía (clic para detalle)</>
  ) : (
    <><MapPinned className="mr-1 inline size-4" aria-hidden />Filtrado por &quot;Tipo de Zona&quot; de riesgo · ● naranja: estadía (clic para detalle){riesgo.sinCoordenadas ? ` · ${formatear(riesgo.sinCoordenadas)} sin coordenadas` : ''}</>
  );

  return (
    <>
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-3">
        <Panel titulo="Top 10 operadores que más reinciden en detenerse" detalle="Conteo de estadías no autorizadas · clic para ver en el mapa">
          <BarrasHorizontales datos={aBarras(topReincidencia)} nombreValor="Estadías" vacio="Sin estadías."
            onSeleccion={alternar} seleccionado={operador} />
        </Panel>
        <Panel titulo="Top 10 estadías más prolongadas" detalle='Mayor "Duracion (min)" por operador (h:mm)'>
          <BarrasHorizontales datos={aBarras(topProlongadas)} nombreValor="Duración máxima" formato="hmm" color={COLORES.alerta}
            vacio="Sin duraciones registradas." onSeleccion={alternar} seleccionado={operador} />
        </Panel>
        <Panel titulo={`Top 10 reincidencias dentro de los primeros ${distanciaCercana} m`} detalle={`"Distancia al sitio (m)" < ${distanciaCercana}`}>
          <BarrasHorizontales datos={aBarras(topCercanas)} nombreValor="Estadías" vacio={`Sin estadías a menos de ${distanciaCercana} m.`}
            onSeleccion={alternar} seleccionado={operador} />
        </Panel>
      </div>

      <div className="grid grid-cols-1 gap-4 lg:grid-cols-10">
        <Panel titulo="Mapa de calor: estadías en zona de riesgo" detalle={detalleMapa} className="lg:col-span-7">
          {operador && (
            <div className="mt-3 flex flex-wrap items-center gap-2">
              <span className="inline-flex items-center gap-1.5 rounded-full border border-marca-100 bg-marca-50 px-3 py-1 text-sm font-semibold text-tinta">
                <span className="size-2 rounded-full" style={{ background: COLOR_ESTADIA }} aria-hidden />
                {operador}
              </span>
              <button type="button" onClick={() => setOperador(null)}
                className="inline-flex items-center gap-1 rounded-full border border-borde px-3 py-1 text-sm text-tinta-suave hover:bg-superficie-suave hover:text-tinta">
                <X className="size-3.5" aria-hidden />Limpiar filtro
              </button>
            </div>
          )}
          <div className="mt-3">
            {operador && !mapa.marcadores.length ? (
              <div className="flex h-[200px] items-center justify-center rounded-xl border border-dashed border-borde text-sm text-tinta-suave">
                Las estadías de este operador no tienen coordenadas.
              </div>
            ) : (
              <MapaAnalisis puntos={mapa.puntos} marcadores={mapa.marcadores} colorMarcador={COLOR_ESTADIA} alto={460}
                maxZoomEncuadre={operador ? 13 : 9} />
            )}
          </div>
        </Panel>
        <Panel titulo="Estadías por Estado de la República" detalle="Top 10 · columna Estado o, si no es un estado, por coordenadas" className="lg:col-span-3">
          <BarrasHorizontales datos={top10Estados} nombreValor="Estadías" vacio="Sin estadías en el rango." altoFila={40} />
        </Panel>
      </div>
    </>
  );
}
