'use client';

/**
 * Mapa de calor con Leaflet + leaflet.heat sobre CartoDB Positron (mapa base
 * gratuito de OpenStreetMap, sin llaves). Opcionalmente dibuja marcadores
 * (p. ej. excesos > 120 km/h en rojo intenso) con detalle al hacer clic.
 *
 * Leaflet usa `window` al importarse: este módulo solo se carga en el
 * navegador mediante MapaAnalisis (next/dynamic con ssr: false).
 */
import 'leaflet/dist/leaflet.css';
import { useEffect } from 'react';
import { CircleMarker, MapContainer, Popup, TileLayer, useMap } from 'react-leaflet';
import { LatLngBounds, type Layer } from 'leaflet';
import { HeatLayer } from 'leaflet.heat';
import type { MarcadorMapa, PuntoMapa } from '@/lib/services/analisis-operativo.service';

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

export default function MapaCalor({ puntos, marcadores = [], colorMarcador = '#dc0000', alto = 420, maxZoomEncuadre = 9, margenEncuadre = 0.08, zoomFino = false }: PropsMapa) {
  return (
    <div className="relative overflow-hidden rounded-xl border border-borde" style={{ height: alto }}>
      <MapContainer center={CENTRO_MX} zoom={5} minZoom={4} zoomSnap={zoomFino ? 0.25 : 1} zoomDelta={zoomFino ? 0.5 : 1} scrollWheelZoom={false} className="h-full w-full" attributionControl>
        <TileLayer
          url="https://tile.openstreetmap.org/{z}/{x}/{y}.png"
          attribution='&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>'
          maxZoom={19}
          className="tiles-claros"
        />
        <CapaCalor puntos={puntos} />
        {marcadores.map((m, i) => (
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
            <Popup>
              <p style={{ margin: 0, fontWeight: 700, color: m.color ?? colorMarcador, fontSize: 15 }}>{m.titulo}</p>
              {m.lineas.map((l) => <p key={l} style={{ margin: '2px 0 0' }}>{l}</p>)}
            </Popup>
          </CircleMarker>
        ))}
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
