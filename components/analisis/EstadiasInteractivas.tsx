'use client';

/**
 * Cuerpo interactivo de la pestaña Estadías: fila de 4 rankings Top 10, y
 * debajo el mapa de calor (70 %) junto a los 10 estados con más estadías
 * (30 %). Todo se compacta para caber en una pantalla de escritorio. Al hacer clic en la barra de un operador, el mapa muestra solo sus
 * estadías; un segundo clic o «Limpiar filtro» regresa al panorama general.
 */
import { useEffect, useMemo, useRef, useState } from 'react';
import { MapPinned, X } from 'lucide-react';
import type { Conteo, DatosEstadias, FilaRanking, PuntoMapa } from '@/lib/services';
import { BarrasHorizontales, type DatoBarra } from './Graficas';
import { MapaAnalisis } from './MapaAnalisis';
import { COLORES, formatear } from './formato';
import { Panel } from './Desglose';

const COLOR_ESTADIA = '#ea580c';
/** Alto inicial del mapa (antes de medir) y espacio inferior bajo la tarjeta. */
const ALTO_MAPA_INICIAL = 'max(240px, calc(100vh - 640px))';
const MARGEN_INFERIOR = 26;

/**
 * En escritorio (lg+) el mapa ocupa exactamente lo que queda de la pantalla
 * debajo de las KPI y las gráficas, para que la pestaña no requiera scroll.
 */
function useAltoRestante() {
  const ref = useRef<HTMLDivElement>(null);
  const [alto, setAlto] = useState<number | string>(ALTO_MAPA_INICIAL);
  useEffect(() => {
    const medir = () => {
      const el = ref.current;
      if (!el) return;
      if (window.innerWidth < 1024) { setAlto(380); return; }
      const arriba = el.getBoundingClientRect().top + window.scrollY;
      setAlto(Math.max(240, Math.floor(window.innerHeight - arriba - MARGEN_INFERIOR)));
    };
    medir();
    const obs = new ResizeObserver(medir);
    obs.observe(document.body);
    window.addEventListener('resize', medir);
    return () => { obs.disconnect(); window.removeEventListener('resize', medir); };
  }, []);
  return { ref, alto };
}
const FILA = 21;

const aBarras = (r: FilaRanking[]): DatoBarra[] =>
  r.map((x) => ({ etiqueta: x.operador, valor: x.valor, extra: x.extra, detalle: x.detalle }));

type Props = Pick<DatosEstadias, 'riesgo' | 'topReincidencia' | 'topIndividuales' | 'topAcumuladas' | 'topCercanas' | 'porOperador'> & {
  porEstado: Conteo[];
  distanciaCercana: number;
};

export function EstadiasInteractivas({
  riesgo, topReincidencia, topIndividuales, topAcumuladas, topCercanas, porOperador, porEstado, distanciaCercana
}: Props) {
  const [operador, setOperador] = useState<string | null>(null);
  const { ref: refMapa, alto: altoMapa } = useAltoRestante();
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
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-4">
        <Panel compacto titulo="Top 10 operadores que más reinciden en detenerse" detalle="Conteo de estadías no autorizadas · clic para ver en el mapa">
          <BarrasHorizontales compacta altoFila={FILA} datos={aBarras(topReincidencia)} nombreValor="Estadías" vacio="Sin estadías."
            onSeleccion={alternar} seleccionado={operador} />
        </Panel>
        <Panel compacto titulo="Top 10 estadías más prolongadas (individual)" detalle='Cada barra es una sola estadía · "Duracion (min)" (h:mm)'>
          <BarrasHorizontales compacta altoFila={FILA} datos={aBarras(topIndividuales)} nombreValor="Duración" formato="hmm" color={COLORES.alerta}
            vacio="Sin duraciones registradas." onSeleccion={alternar} seleccionado={operador} />
        </Panel>
        <Panel compacto titulo="Top 10 operadores con más horas acumuladas detenido" detalle='Suma de "Duracion (min)" por operador (h:mm)'>
          <BarrasHorizontales compacta altoFila={FILA} datos={aBarras(topAcumuladas)} nombreValor="Horas acumuladas" formato="hmm" color={COLORES.alerta}
            vacio="Sin duraciones registradas." onSeleccion={alternar} seleccionado={operador} />
        </Panel>
        <Panel compacto titulo={`Top 10 reincidencias dentro de los primeros ${distanciaCercana} m`} detalle={`"Distancia al sitio (m)" < ${distanciaCercana}`}>
          <BarrasHorizontales compacta altoFila={FILA} datos={aBarras(topCercanas)} nombreValor="Estadías" vacio={`Sin estadías a menos de ${distanciaCercana} m.`}
            onSeleccion={alternar} seleccionado={operador} />
        </Panel>
      </div>

      <div className="grid grid-cols-1 gap-3 lg:grid-cols-10">
        <Panel compacto titulo="Mapa de calor: estadías en zona de riesgo" detalle={detalleMapa} className="lg:col-span-7">
          {operador && (
            <div className="mt-1.5 flex flex-wrap items-center gap-2">
              <span className="inline-flex items-center gap-1.5 rounded-full border border-marca-100 bg-marca-50 px-3 py-0.5 text-sm font-semibold text-tinta">
                <span className="size-2 rounded-full" style={{ background: COLOR_ESTADIA }} aria-hidden />
                {operador}
              </span>
              <button type="button" onClick={() => setOperador(null)}
                className="inline-flex items-center gap-1 rounded-full border border-borde px-3 py-0.5 text-sm text-tinta-suave hover:bg-superficie-suave hover:text-tinta">
                <X className="size-3.5" aria-hidden />Limpiar filtro
              </button>
            </div>
          )}
          <div className="mt-2" ref={refMapa}>
            {operador && !mapa.marcadores.length ? (
              <div style={{ height: altoMapa }} className="flex items-center justify-center rounded-xl border border-dashed border-borde text-sm text-tinta-suave">
                Las estadías de este operador no tienen coordenadas.
              </div>
            ) : (
              <MapaAnalisis puntos={mapa.puntos} marcadores={mapa.marcadores} colorMarcador={COLOR_ESTADIA} alto={altoMapa}
                maxZoomEncuadre={operador ? 13 : 9} />
            )}
          </div>
        </Panel>
        <Panel compacto titulo="Estadías por Estado de la República" detalle="Top 10 · columna Estado o, si no es un estado, por coordenadas" className="lg:col-span-3">
          <div className="mt-2"><BarrasHorizontales compacta datos={top10Estados} nombreValor="Estadías" vacio="Sin estadías en el rango." altoFila={24} /></div>
        </Panel>
      </div>
    </>
  );
}
