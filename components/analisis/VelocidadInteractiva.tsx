'use client';

/**
 * Cuerpo interactivo de la pestaña Velocidad: fila de 3 rankings Top 10
 * (operadores con más reincidencias, velocidades máximas y tramos / sitios) y,
 * debajo, el mapa de calor a todo el ancho con todos los eventos: rojo > umbral y azul ≤ umbral.
 * Al hacer clic en la barra de un operador o de un tramo, el mapa muestra solo
 * sus eventos; un segundo clic o «Limpiar filtro» regresa al panorama general.
 */
import { useEffect, useMemo, useState } from 'react';
import { MapPinned, X } from 'lucide-react';
import type { DatosVelocidad, FilaRanking } from '@/lib/services';
import { BarrasHorizontales, type DatoBarra } from './Graficas';
import { MapaAnalisis } from './MapaAnalisis';
import { COLORES, formatear } from './formato';
import { Panel } from './Desglose';

const COLOR_EXCESO = '#DC2626';
const COLOR_NORMAL = '#2563EB';
/** Alto del mapa a todo el ancho en escritorio (lg+); en móvil, más bajo. */
const ALTO_MAPA = 520;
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

const aBarras = (r: FilaRanking[]): DatoBarra[] =>
  r.map((x) => ({ etiqueta: x.operador, valor: x.valor, extra: x.extra, detalle: x.detalle }));

type Props = Pick<DatosVelocidad, 'puntos' | 'marcadores' | 'sinCoordenadas' | 'topReincidencia' | 'topMaxima' | 'topSitios' | 'porOperador' | 'porSitio'> & { umbral: number };
type Filtro = { tipo: 'operador' | 'sitio'; etiqueta: string } | null;

export function VelocidadInteractiva({ puntos, marcadores, sinCoordenadas, topReincidencia, topMaxima, topSitios, porOperador, porSitio, umbral: UMBRAL_VELOCIDAD }: Props) {
  const [filtro, setFiltro] = useState<Filtro>(null);
  const altoMapa = useAltoMapa();
  const alternar = (tipo: 'operador' | 'sitio') => (etiqueta: string) =>
    setFiltro((f) => (f?.tipo === tipo && f.etiqueta === etiqueta ? null : { tipo, etiqueta }));
  const elegido = (tipo: 'operador' | 'sitio') => (filtro?.tipo === tipo ? filtro.etiqueta : null);

  const mapa = useMemo(() => {
    if (!filtro) return { puntos, marcadores, sinCoordenadas, criticos: 0, conCoordenadas: 0 };
    const sel = (filtro.tipo === 'operador' ? porOperador : porSitio)[filtro.etiqueta];
    return sel ?? { puntos: [], marcadores: [], sinCoordenadas: 0, criticos: 0, conCoordenadas: 0 };
  }, [filtro, puntos, marcadores, sinCoordenadas, porOperador, porSitio]);

  const sitios = useMemo(() => topSitios.map((s) => ({ etiqueta: s.etiqueta, valor: s.valor, extra: s.criticos })), [topSitios]);
  const desglose = { nombre: `> ${UMBRAL_VELOCIDAD} km/h`, color: COLORES.critico, resto: 'Otros excesos' };

  const detalleMapa = (
    <>
      <MapPinned className="mr-1 inline size-4" aria-hidden />
      {filtro ? (filtro.tipo === 'operador' ? 'Eventos del operador seleccionado' : 'Eventos del tramo seleccionado') : 'Calor con Latitud/Longitud de todos los eventos'}
      {' · '}<b style={{ color: COLOR_EXCESO }}>● Rojo: excesos &gt; {UMBRAL_VELOCIDAD} km/h</b>
      {' · '}<b style={{ color: COLOR_NORMAL }}>● Azul: ≤ {UMBRAL_VELOCIDAD} km/h</b> (clic en cada punto para ver detalle)
      {mapa.sinCoordenadas ? ` · ${formatear(mapa.sinCoordenadas)} sin coordenadas` : ''}
    </>
  );

  return (
    <>
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-3">
        <Panel titulo="Top 10 operadores con más reincidencias" detalle={`Eventos de exceso por operador (resaltados > ${UMBRAL_VELOCIDAD} km/h)`}>
          <BarrasHorizontales datos={aBarras(topReincidencia)} nombreValor="Eventos" desglose={desglose} vacio="Sin eventos."
            onSeleccion={alternar('operador')} seleccionado={elegido('operador')} />
        </Panel>
        <Panel titulo="Top 10 velocidades máximas" detalle="MAX(Velocidad) por operador">
          <BarrasHorizontales datos={aBarras(topMaxima)} nombreValor="Velocidad máxima" formato="kmh" color={COLORES.critico} vacio="Sin velocidades."
            onSeleccion={alternar('operador')} seleccionado={elegido('operador')} />
        </Panel>
        <Panel titulo="Top 10 tramos / sitios" detalle="Tramos y sitios con más excesos de velocidad">
          <BarrasHorizontales datos={sitios} nombreValor="Eventos" desglose={desglose} vacio="Sin sitios registrados."
            onSeleccion={alternar('sitio')} seleccionado={elegido('sitio')} />
        </Panel>
      </div>

      <Panel titulo="Mapa de calor y puntos críticos" detalle={detalleMapa} className="col-span-full w-full">
        {filtro && (
          <div className="mt-3 flex flex-wrap items-center gap-2">
            <span className="inline-flex items-center gap-1.5 rounded-full border border-marca-100 bg-marca-50 px-3 py-0.5 text-sm font-semibold text-tinta">
              <span className="size-2 rounded-full" style={{ background: COLOR_EXCESO }} aria-hidden />
              {filtro.tipo === 'operador' ? 'Operador' : 'Tramo'}: {filtro.etiqueta}
            </span>
            <span className="text-sm text-tinta-suave">
              {formatear(mapa.conCoordenadas)} eventos con coordenadas · {formatear(mapa.criticos)} &gt; {UMBRAL_VELOCIDAD} km/h
            </span>
            <button type="button" onClick={() => setFiltro(null)}
              className="inline-flex items-center gap-1 rounded-full border border-borde px-3 py-0.5 text-sm text-tinta-suave hover:bg-superficie-suave hover:text-tinta">
              <X className="size-3.5" aria-hidden />Limpiar filtro
            </button>
          </div>
        )}
        <div className="mt-3">
          {filtro && !mapa.marcadores.length ? (
            <div style={{ height: altoMapa }} className="flex items-center justify-center rounded-xl border border-dashed border-borde text-sm text-tinta-suave">
              Los eventos seleccionados no tienen coordenadas.
            </div>
          ) : (
            <MapaAnalisis puntos={mapa.puntos} marcadores={mapa.marcadores} colorMarcador={COLOR_EXCESO} alto={altoMapa}
              maxZoomEncuadre={filtro ? 14 : 9} margenEncuadre={filtro ? 0.05 : 0.08} />
          )}
        </div>
      </Panel>
    </>
  );
}
