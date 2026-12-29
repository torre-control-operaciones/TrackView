'use client';

/**
 * Mapa de calor con Leaflet + leaflet.heat sobre CartoDB Positron (mapa base
 * gratuito de OpenStreetMap, sin llaves). Opcionalmente dibuja marcadores
 * (p. ej. excesos > 120 km/h en rojo intenso) con detalle al hacer clic o al
 * pasar el cursor (`detalleAlPasar`).
 *
 * Leaflet usa `window` al importarse: este módulo solo se carga en el
 * navegador mediante MapaAnalisis (next/dynamic con ssr: false).
 */
import 'leaflet/dist/leaflet.css';
import { useEffect, useLayoutEffect, useRef } from 'react';
import { CircleMarker, MapContainer, Marker, Popup, TileLayer, Tooltip, useMap } from 'react-leaflet';
import { DivIcon, LatLngBounds, type Layer, type Tooltip as TooltipLeaflet } from 'leaflet';
import { HeatLayer } from 'leaflet.heat';
import type { MarcadorMapa, PuntoMapa } from '@/lib/services/analisis-operativo.service';
import { COLOR_MAYOR_DURACION } from './formato';

export interface PropsMapa {
  puntos: PuntoMapa[];
  marcadores?: MarcadorMapa[];
  colorMarcador?: string;
  /** Alto en px o cualquier valor CSS (p. ej. "calc(100vh - 600px)"). */
  alto?: number | string;
  /** Zoom máximo al encuadrar los datos (más alto para ver ubicaciones exactas). */
  maxZoomEncuadre?: number;
  /** Margen alrededor de los datos al encuadrar (fracción del área). */
  margenEncuadre?: number;
  /** Zoom en pasos de 0.25 para que el encuadre aproveche mejor el alto. */
  zoomFino?: boolean;
  /** Muestra la tarjeta de cada marcador al pasar el cursor, en lugar de al hacer clic. */
  detalleAlPasar?: boolean;
}

const CENTRO_MX: [number, number] = [23.6, -102.5];
const GRADIENTE = { 0.2: '#3b82f6', 0.45: '#22d3ee', 0.6: '#a3e635', 0.75: '#facc15', 0.9: '#f97316', 1: '#dc2626' };

function CapaCalor({ puntos }: { puntos: PuntoMapa[] }) {
  const mapa = useMap();
  useEffect(() => {
    if (!puntos.length) return;
    const pesos = puntos.map((p) => p.peso).sort((a, b) => a - b);
    const p90 = pesos[Math.floor(pesos.length * 0.9)] ?? 1;
    const capa = new HeatLayer(
      puntos.map((p) => [p.lat, p.lng, p.peso] as [number, number, number]),
      { radius: 22, blur: 18, minOpacity: 0.35, max: Math.max(2, p90 * 2), gradient: GRADIENTE }
      // Los tipos del paquete dependen de "simpleheat" (no publicado): se usa la interfaz de Leaflet.
    ) as unknown as Layer;
    capa.addTo(mapa);
    return () => { capa.remove(); };
  }, [mapa, puntos]);
  return null;
}

function Encuadre({ puntos, marcadores, maxZoom, alto, margen }: {
  puntos: PuntoMapa[]; marcadores: MarcadorMapa[]; maxZoom: number; alto: number | string; margen: number;
}) {
  const mapa = useMap();
  useEffect(() => {
    // El contenedor pudo cambiar de alto: Leaflet debe volver a medirlo antes de encuadrar.
    mapa.invalidateSize({ animate: false });
    const todos = [...puntos, ...marcadores];
    if (!todos.length) return;
    const limites = new LatLngBounds(todos.map((p) => [p.lat, p.lng] as [number, number]));
    mapa.fitBounds(limites.pad(margen), { maxZoom, animate: false });
  }, [mapa, puntos, marcadores, maxZoom, alto, margen]);
  // Si el contenedor cambia de tamaño (rejilla, ventana, pestaña), Leaflet debe volver a medirlo
  // para pintar todos los mosaicos.
  useEffect(() => {
    const contenedor = mapa.getContainer();
    const obs = new ResizeObserver(() => mapa.invalidateSize({ animate: false }));
    obs.observe(contenedor);
    const t = setTimeout(() => mapa.invalidateSize({ animate: false }), 200);
    return () => { obs.disconnect(); clearTimeout(t); };
  }, [mapa]);
  return null;
}

const ICONO_DESTACADO = new DivIcon({
  className: 'marcador-destacado',
  iconSize: [32, 32],
  html: '<span class="sr-only">Parada de mayor duración</span><svg viewBox="0 0 24 24" width="18" height="18" fill="currentColor" aria-hidden="true"><path d="M12 2l3 6.6 7.2.8-5.4 4.8 1.6 7.1L12 17.6l-6.4 3.7 1.6-7.1L1.8 9.4 9 8.6z"/></svg>'
});

function Contenido({ m, color }: { m: MarcadorMapa; color: string }) {
  return (
    <>
      {m.destacado && <p style={{ margin: 0, fontWeight: 700, color: COLOR_MAYOR_DURACION }}>★ Parada de mayor duración</p>}
      <p style={{ margin: 0, fontWeight: 700, color: m.color ?? color, fontSize: 15 }}>{m.titulo}</p>
      {m.lineas.map((l) => <p key={l} style={{ margin: '2px 0 0' }}>{l}</p>)}
    </>
  );
}

/** Leaflet no mueve el mapa para un tooltip: se acomoda la tarjeta para que nunca se corte en los bordes. */
function DentroDelMapa({ tooltip, children }: { tooltip: React.RefObject<TooltipLeaflet | null>; children: React.ReactNode }) {
  const mapa = useMap();
  useLayoutEffect(() => {
    const t = tooltip.current;
    const caja = t?.getElement();
    const pos = t?.getLatLng();
    if (!t || !caja || !pos) return;
    const { x, y } = mapa.latLngToContainerPoint(pos);
    const { x: ancho, y: alto } = mapa.getSize();
    const w = caja.offsetWidth, h = caja.offsetHeight;
    const izq = x + 20 + w <= ancho - 6 ? x + 20 : Math.max(6, x - 20 - w);
    const arriba = Math.max(6, Math.min(y - h / 2, alto - h - 6));
    t.options.offset = [izq + w / 2 - x, arriba + h / 2 - y];
    t.update();
  }, [mapa, tooltip]);
  return children;
}

function TarjetaAlPasar({ m, color }: { m: MarcadorMapa; color: string }) {
  const tooltip = useRef<TooltipLeaflet>(null);
  return (
    <Tooltip ref={tooltip} direction="center" opacity={1}>
      <DentroDelMapa tooltip={tooltip}><Contenido m={m} color={color} /></DentroDelMapa>
    </Tooltip>
  );
}

export default function MapaCalor({ puntos, marcadores = [], colorMarcador = '#dc0000', alto = 420, maxZoomEncuadre = 9, margenEncuadre = 0.08, zoomFino = false, detalleAlPasar = false }: PropsMapa) {
  // En pantallas táctiles no hay cursor: se usa la tarjeta fija al tocar.
  const alPasar = detalleAlPasar && window.matchMedia('(hover: hover)').matches;
  const detalle = (m: MarcadorMapa) => (alPasar
    ? <TarjetaAlPasar m={m} color={colorMarcador} />
    : <Popup maxWidth={detalleAlPasar ? 220 : 300} autoPanPaddingTopLeft={detalleAlPasar ? [48, 6] : undefined}><Contenido m={m} color={colorMarcador} /></Popup>);
  return (
    // isolate: los z-index internos de Leaflet (hasta 1000) no tapan el panel de Alertas ni los modales.
    <div className="relative isolate overflow-hidden rounded-xl border border-borde" style={{ height: alto }}>
      <MapContainer center={CENTRO_MX} zoom={5} minZoom={4} zoomSnap={zoomFino ? 0.25 : 1} zoomDelta={zoomFino ? 0.5 : 1} scrollWheelZoom={false} className="h-full w-full" attributionControl>
        <TileLayer
          url="https://tile.openstreetmap.org/{z}/{x}/{y}.png"
          attribution='&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>'
          maxZoom={19}
          className="tiles-claros"
        />
        <CapaCalor puntos={puntos} />
        {marcadores.map((m, i) => (m.destacado ? (
          <Marker key={`${m.lat},${m.lng},${i}`} position={[m.lat, m.lng]} icon={ICONO_DESTACADO}>{detalle(m)}</Marker>
        ) : (
          <CircleMarker
            key={`${m.lat},${m.lng},${i}`}
            center={[m.lat, m.lng]}
            radius={m.critico ? 7 : 5.5}
            pathOptions={{
              color: '#ffffff', weight: m.critico ? 2 : 1.5,
              fillColor: m.color ?? colorMarcador, fillOpacity: m.critico ? 1 : 0.9
            }}
            // Los críticos siempre quedan por encima del resto de los puntos.
            eventHandlers={m.critico ? { add: (e) => e.target.bringToFront() } : undefined}
          >
            {detalle(m)}
          </CircleMarker>
        )))}
        <Encuadre puntos={puntos} marcadores={marcadores} maxZoom={maxZoomEncuadre} alto={alto} margen={margenEncuadre} />
      </MapContainer>
      <div className="pointer-events-none absolute bottom-2 left-2 z-[400] rounded-lg bg-white/90 px-2.5 py-1.5 text-xs text-tinta-suave shadow-sm">
        <span className="mb-1 block font-semibold text-tinta">Concentración</span>
        <span className="block h-2 w-32 rounded-full" style={{ background: 'linear-gradient(90deg,#3b82f6,#22d3ee,#a3e635,#facc15,#f97316,#dc2626)' }} />
        <span className="mt-0.5 flex justify-between"><span>Baja</span><span>Alta</span></span>
      </div>
    </div>
  );
}
