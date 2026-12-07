'use client';

import { useEffect, useRef, useState } from 'react';
import 'leaflet/dist/leaflet.css';

/** Un punto del mapa de calor. `aprox` indica que la coordenada se dedujo de UBICACION. */
export type PuntoMapa = {
  lat: number;
  lng: number;
  tipo: string;
  ubicacion: string;
  fecha?: string;
  hora?: string;
  operador?: string;
  aprox?: boolean;
  /** Color del marcador; por defecto azul. */
  color?: string;
};

// Mismos parámetros que el mapa de referencia (Leaflet + leaflet.heat + tiles Esri).
const GRADIENTE: Record<string, string> = {
  '0.35': '#1e3a8a',
  '0.55': '#0891b2',
  '0.75': '#eab308',
  '0.9': '#f97316',
  '1.0': '#ef4444'
};

const GRADIENTE_CSS =
  'linear-gradient(90deg, #1e3a8a 35%, #0891b2 55%, #eab308 75%, #f97316 90%, #ef4444 100%)';

const TILES = [
  {
    url: 'https://server.arcgisonline.com/ArcGIS/rest/services/World_Street_Map/MapServer/tile/{z}/{y}/{x}',
    attribution: 'Tiles &copy; Esri &mdash; Fuente: Esri, FAO, NOAA'
  },
  {
    url: 'https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}',
    attribution: 'Tiles &copy; Esri &mdash; Fuente: Esri, Maxar, Earthstar Geographics'
  },
  {
    url: 'https://server.arcgisonline.com/ArcGIS/rest/services/Canvas/World_Dark_Gray_Base/MapServer/tile/{z}/{y}/{x}',
    attribution: 'Tiles &copy; Esri &mdash; Fuente: Esri, FAO, NOAA'
  }
];

type LeafletApi = any;
type LeafletMap = any;
type ModulosMapa = { L: LeafletApi; HeatLayer: any };

let promesaModulos: Promise<ModulosMapa> | null = null;

/**
 * Leaflet se importa dinámicamente porque accede a `window` al cargarse.
 * Así el export estático de Next.js no lo ejecuta durante el prerender.
 */
function cargarModulos(): Promise<ModulosMapa> {
  if (!promesaModulos) {
    promesaModulos = Promise.all([import('leaflet'), import('leaflet.heat')])
      .then(([leaflet, heat]) => ({
        L: (leaflet as any).default || leaflet,
        HeatLayer: (heat as any).HeatLayer
      }))
      .catch((e) => { promesaModulos = null; throw e; });
  }
  return promesaModulos;
}

function escapar(texto: string) {
  return String(texto ?? '').replace(/[&<>"']/g, (c) => {
    if (c === '&') return '&amp;';
    if (c === '<') return '&lt;';
    if (c === '>') return '&gt;';
    if (c === '"') return '&quot;';
    return '&#39;';
  });
}

function popupHtml(p: PuntoMapa) {
  const lugar = p.ubicacion
    ? p.ubicacion
    : p.lat.toFixed(4) + ', ' + p.lng.toFixed(4);
  return (
    '<div class="mapa-pop">' +
    '<b>' + escapar(p.tipo || 'Incidencia') + '</b>' +
    '<span>' + escapar(lugar) + (p.aprox ? ' (coord. estimada)' : '') + '</span>' +
    '<span>' + escapar(p.fecha || '') + (p.hora ? ' &middot; ' + escapar(p.hora) : '') + '</span>' +
    '<span>' + escapar(p.operador || '') + '</span>' +
    '</div>'
  );
}

/** Mapa de calor real (Leaflet + leaflet.heat + tiles Esri), igual al de referencia. */
export default function MapaCalor({ puntos }: { puntos: PuntoMapa[] }) {
  const cont = useRef<HTMLDivElement | null>(null);
  const mapaRef = useRef<LeafletMap | null>(null);
  const apiRef = useRef<ModulosMapa | null>(null);
  const calorRef = useRef<any>(null);
  const marcadoresRef = useRef<any>(null);
  const [listo, setListo] = useState(false);
  const [error, setError] = useState(false);

  useEffect(() => {
    let vivo = true;
    let observador: ResizeObserver | null = null;
    const contenedor = cont.current;
    if (!contenedor) return;

    cargarModulos()
      .then((api) => {
        if (!vivo || !cont.current) return;
        const { L } = api;
        const mapa = L.map(cont.current, { center: [23.6, -102.5], zoom: 5 });

        let cargadas = 0;
        let fallidas = 0;
        const capa = L.tileLayer(TILES[0].url, { maxZoom: 16, attribution: TILES[0].attribution });
        capa.on('tileload', () => { cargadas += 1; });
        capa.on('tileerror', () => {
          fallidas += 1;
          if (fallidas >= 3 && cargadas === 0 && vivo) setError(true);
        });
        capa.addTo(mapa);

        mapaRef.current = mapa;
        apiRef.current = api;
        setListo(true);

        if (typeof ResizeObserver !== 'undefined') {
          observador = new ResizeObserver(() => {
            if (mapaRef.current) mapaRef.current.invalidateSize();
          });
          observador.observe(cont.current);
        }
      })
      .catch(() => { if (vivo) setError(true); });

    return () => {
      vivo = false;
      if (observador) { observador.disconnect(); observador = null; }
      if (mapaRef.current) {
        mapaRef.current.remove();
        mapaRef.current = null;
      }
      apiRef.current = null;
      calorRef.current = null;
      marcadoresRef.current = null;
    };
  }, []);

  useEffect(() => {
    const mapa = mapaRef.current;
    const api = apiRef.current;
    if (!listo || !mapa || !api) return;
    const { L, HeatLayer } = api;

    if (calorRef.current) { mapa.removeLayer(calorRef.current); calorRef.current = null; }
    if (marcadoresRef.current) { mapa.removeLayer(marcadoresRef.current); marcadoresRef.current = null; }

    const validos = puntos.filter((p) =>
      Number.isFinite(p.lat) && Number.isFinite(p.lng) &&
      p.lat >= 14 && p.lat <= 33 && p.lng >= -118 && p.lng <= -86
    );

    if (!validos.length) {
      mapa.setView([23.6, -102.5], 5);
      return;
    }

    const marcadores = L.layerGroup();
    validos.forEach((p) => {
      const color = p.color || '#1976d2';
      const marcador = L.circleMarker([p.lat, p.lng], {
        radius: p.color ? 6 : 5,
        color: p.color ? '#ffffff' : '#0d47a1',
        weight: p.color ? 2 : 1.5,
        opacity: 0.95,
        fillColor: color,
        fillOpacity: p.color ? 0.9 : 0.6
      });
      marcador.bindPopup(popupHtml(p));
      marcadores.addLayer(marcador);
    });

    calorRef.current = new HeatLayer(
      validos.map((p) => [p.lat, p.lng, 1]),
      {
        radius: 25,
        blur: 18,
        maxZoom: 14,
        max: 5,
        minOpacity: 0.25,
        gradient: GRADIENTE
      }
    ).addTo(mapa);

    marcadoresRef.current = marcadores.addTo(mapa);
    mapa.fitBounds(
      L.latLngBounds(validos.map((p) => [p.lat, p.lng])).pad(0.2),
      { maxZoom: 13 }
    );
    mapa.invalidateSize();
  }, [puntos, listo]);

  return (
    <div className="mapa-calor">
      <div ref={cont} style={{ width: '100%', height: '100%', position: 'relative' }} />
      {error && (
        <div className="mapa-error">
          No se pudo cargar el mapa. Verifica tu conexión o el acceso a los servidores de mapas.
        </div>
      )}
      <div className="mapa-leyenda">
        <span>menos</span>
        <span className="mapa-leyenda-barra" style={{ background: GRADIENTE_CSS }} />
        <span>más</span>
      </div>
    </div>
  );
}
