'use client';

/**
 * Cuerpo interactivo de la pestaña Estadías: fila de 4 rankings Top 10, y
 * debajo el mapa de calor (70 %) junto a los 10 estados con más estadías
 * (30 %). Todo se compacta para caber en una pantalla de escritorio. Al hacer clic en la barra de un operador, el mapa muestra solo sus
 * estadías; un segundo clic o «Limpiar filtro» regresa al panorama general.
 */
import { useEffect, useMemo, useState } from 'react';
import { MapPinned, Star, X } from 'lucide-react';
import type { Conteo, DatosEstadias, FilaRanking, MarcadorMapa, PuntoMapa } from '@/lib/services';
import { BarrasHorizontales, type DatoBarra } from './Graficas';
import { MapaAnalisis } from './MapaAnalisis';
import { COLORES, COLOR_MAYOR_DURACION, formatear } from './formato';
import { Panel } from './Desglose';

/** Mismos colores que los marcadores del servicio. */
const COLOR_RIESGO = '#DC2626';
const COLOR_OTRA = '#2563EB';
/** En tarjetas de un cuarto de ancho, el nombre se recorta para dejar sitio a la barra (el tooltip lo muestra completo). */
const ETIQUETA_TOP = 20;
/** Alto del mapa y de la tarjeta de estados en escritorio (lg+); en móvil, más bajo. */
const ALTO_MAPA = 600;
const ALTO_MAPA_MOVIL = 380;

function useAltoMapa() {
  const [alto, setAlto] = useState(ALTO_MAPA);
  useEffect(() => {
    const medio = window.matchMedia('(min-width: 1024px)');
    const actualizar = () => setAlto(medio.matches ? ALTO_MAPA : ALTO_MAPA_MOVIL);
    actualizar();
    medio.addEventListener('change', actualizar);
    return () => medio.removeEventListener('change', actualizar);
  }, []);
  return alto;
}

/** Marca la parada más larga de las visibles. */
function destacarMayor(marcadores: MarcadorMapa[]) {
  let mayor: MarcadorMapa | null = null;
  for (const m of marcadores) if (m.duracionMin != null && (!mayor || m.duracionMin > mayor.duracionMin!)) mayor = m;
  return { marcadores: marcadores.map((m) => (m === mayor ? { ...m, destacado: true } : m)), mayorMin: mayor?.duracionMin ?? null };
}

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
  const altoMapa = useAltoMapa();
  const alternar = (nombre: string) => setOperador((actual) => (actual === nombre ? null : nombre));

  const mapa = useMemo(() => {
    if (!operador) return { puntos: riesgo.puntos, ...destacarMayor(riesgo.marcadores) };
    const marcadores = porOperador[operador] ?? [];
    const calor = new Map<string, PuntoMapa>();
    for (const m of marcadores) {
      const k = `${m.lat.toFixed(3)},${m.lng.toFixed(3)}`;
      const p = calor.get(k);
      if (p) p.peso += 1; else calor.set(k, { lat: m.lat, lng: m.lng, peso: 1 });
    }
    return { puntos: [...calor.values()], ...destacarMayor(marcadores) };
  }, [operador, porOperador, riesgo]);

  const top10Estados = useMemo(() => porEstado.filter((e) => e.etiqueta !== 'Sin estado').slice(0, 10), [porEstado]);

  const leyenda = (
    <>
      <span className="ml-1 inline-flex items-center gap-1"><span className="inline-block size-2.5 rounded-full border border-white" style={{ background: COLOR_RIESGO }} aria-hidden />Rojo: zona de riesgo</span>
      <span className="ml-2 inline-flex items-center gap-1"><span className="inline-block size-2.5 rounded-full border border-white" style={{ background: COLOR_OTRA }} aria-hidden />Azul: otras zonas</span>
      {mapa.mayorMin !== null && (
        <span className="ml-2 inline-flex items-center gap-1 font-semibold" style={{ color: COLOR_MAYOR_DURACION }}>
          <Star className="size-3.5 fill-current" aria-hidden />Parada de mayor duración: {formatear(mapa.mayorMin, 'hmm')}
        </span>
      )}
      <span className="ml-1">(pasa el cursor o toca para ver detalle)</span>
    </>
  );
  const detalleMapa = operador ? (
    <><MapPinned className="mr-1 inline size-4" aria-hidden />Estadías del operador seleccionado · {formatear(mapa.marcadores.length)} con coordenadas ·{leyenda}</>
  ) : (
    <><MapPinned className="mr-1 inline size-4" aria-hidden />Todas las estadías no autorizadas ·{leyenda}{riesgo.sinCoordenadasMapa ? ` · ${formatear(riesgo.sinCoordenadasMapa)} sin coordenadas` : ''}</>
  );

  return (
    <>
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <Panel titulo="Top 10 operadores que más reinciden en detenerse" detalle="Conteo de estadías no autorizadas · clic para ver en el mapa">
          <div className="mt-3"><BarrasHorizontales maxEtiqueta={ETIQUETA_TOP} datos={aBarras(topReincidencia)} nombreValor="Estadías" vacio="Sin estadías."
            onSeleccion={alternar} seleccionado={operador} /></div>
        </Panel>
        <Panel titulo="Top 10 estadías más prolongadas (individual)" detalle='Cada barra es una sola estadía · duración en h:mm'>
          <div className="mt-3"><BarrasHorizontales maxEtiqueta={ETIQUETA_TOP} datos={aBarras(topIndividuales)} nombreValor="Duración" formato="hmm" color={COLORES.alerta}
            vacio="Sin duraciones registradas." onSeleccion={alternar} seleccionado={operador} /></div>
        </Panel>
        <Panel titulo="Top 10 operadores con más horas acumuladas detenido" detalle='Tiempo detenido acumulado por operador (h:mm)'>
          <div className="mt-3"><BarrasHorizontales maxEtiqueta={ETIQUETA_TOP} datos={aBarras(topAcumuladas)} nombreValor="Horas acumuladas" formato="hmm" color={COLORES.alerta}
            vacio="Sin duraciones registradas." onSeleccion={alternar} seleccionado={operador} /></div>
        </Panel>
        <Panel titulo={`Top 10 reincidencias dentro de los primeros ${distanciaCercana} m`} detalle={`Estadías a menos de ${distanciaCercana} m del sitio`}>
          <div className="mt-3"><BarrasHorizontales maxEtiqueta={ETIQUETA_TOP} datos={aBarras(topCercanas)} nombreValor="Estadías" vacio={`Sin estadías a menos de ${distanciaCercana} m.`}
            onSeleccion={alternar} seleccionado={operador} /></div>
        </Panel>
      </div>

      <div className="grid grid-cols-1 gap-4 lg:grid-cols-10">
        <Panel titulo="Mapa de calor: estadías y zonas de riesgo" detalle={detalleMapa} className="lg:col-span-7">
          {operador && (
            <div className="mt-3 flex flex-wrap items-center gap-2">
              <span className="inline-flex items-center gap-1.5 rounded-full border border-marca-100 bg-marca-50 px-3 py-0.5 text-sm font-semibold text-tinta">
                <span className="size-2 rounded-full" style={{ background: COLOR_OTRA }} aria-hidden />
                {operador}
              </span>
              <button type="button" onClick={() => setOperador(null)}
                className="inline-flex items-center gap-1 rounded-full border border-borde px-3 py-0.5 text-sm text-tinta-suave hover:bg-superficie-suave hover:text-tinta">
                <X className="size-3.5" aria-hidden />Limpiar filtro
              </button>
            </div>
          )}
          <div className="mt-3">
            {operador && !mapa.marcadores.length ? (
              <div style={{ height: altoMapa }} className="flex items-center justify-center rounded-xl border border-dashed border-borde text-sm text-tinta-suave">
                Las estadías de este operador no tienen coordenadas.
              </div>
            ) : (
              <MapaAnalisis puntos={mapa.puntos} marcadores={mapa.marcadores} colorMarcador={COLOR_OTRA} alto={altoMapa}
                maxZoomEncuadre={operador ? 13 : 9} margenEncuadre={0.03} zoomFino detalleAlPasar />
            )}
          </div>
        </Panel>
        <Panel titulo="Estadías por Estado de la República" detalle="Top 10 · por estado registrado o, si no se indica, por ubicación GPS" className="lg:col-span-3">
          <div className="mt-3"><BarrasHorizontales datos={top10Estados} nombreValor="Estadías" vacio="Sin estadías en el rango." alto={altoMapa} /></div>
        </Panel>
      </div>
    </>
  );
}
