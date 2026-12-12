'use client';

import { usePathname, useRouter, useSearchParams } from 'next/navigation';
import { startTransition, useEffect, useRef } from 'react';

/**
 * Navegación con caché "stale-while-revalidate" en el cliente.
 *
 * El router de Next guarda en memoria cada vista visitada durante 3 min
 * (`experimental.staleTimes` en next.config.ts): volver a un módulo, a una
 * pestaña o a un filtro ya visto se pinta al instante con esos datos. Este
 * componente, montado una sola vez en el layout, completa el patrón:
 *
 *  - Si la vista mostrada se leyó del servidor hace más de REVALIDAR_MS, pide
 *    una versión nueva en segundo plano (router.refresh dentro de una
 *    transición: la pantalla no se blanquea, solo se actualizan los datos).
 *  - Mide con console.time cuánto tarda cada cambio de vista desde el clic.
 */
const REVALIDAR_MS = 30_000;

let pendiente: { etiqueta: string; destino: string } | null = null;

/** Inicia la medición de un cambio de vista (clic en enlace, filtro, pestaña). */
export function marcarInicioNavegacion(destino: string) {
  if (pendiente) console.timeEnd(pendiente.etiqueta);
  const etiqueta = `⏱ vista ${destino} · ${Date.now() % 100_000}`;
  pendiente = { etiqueta, destino };
  console.time(etiqueta);
}

function destinoDeEnlace(e: MouseEvent): string | null {
  if (e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return null;
  const a = (e.target as Element | null)?.closest?.('a[href]') as HTMLAnchorElement | null;
  if (!a || a.target === '_blank' || a.hasAttribute('download')) return null;
  const url = new URL(a.href, location.href);
  if (url.origin !== location.origin || url.pathname.startsWith('/api/')) return null;
  const destino = url.pathname + url.search;
  return destino === location.pathname + location.search ? null : destino;
}

export function NavegacionRapida() {
  const router = useRouter();
  const ruta = usePathname();
  const busqueda = useSearchParams().toString();
  const clave = busqueda ? `${ruta}?${busqueda}` : ruta;
  /** Vista -> momento en que se obtuvo del servidor por última vez. */
  const vistas = useRef(new Map<string, number>());

  // Todos los enlaces internos (menú, pestañas, filas) inician la medición.
  useEffect(() => {
    const alClic = (e: MouseEvent) => {
      const destino = destinoDeEnlace(e);
      if (destino) marcarInicioNavegacion(destino);
    };
    document.addEventListener('click', alClic, true);
    return () => document.removeEventListener('click', alClic, true);
  }, []);

  useEffect(() => {
    if (pendiente) {
      console.timeEnd(pendiente.etiqueta);
      pendiente = null;
    }
    const ahora = Date.now();
    const ultima = vistas.current.get(clave);
    vistas.current.set(clave, ahora);
    // Primera visita: los datos acaban de llegar del servidor.
    if (ultima === undefined || ahora - ultima < REVALIDAR_MS) return;
    // Vista servida desde la caché del cliente: se revalida en segundo plano.
    const t = setTimeout(() => {
      console.info(`[cache] revalidando ${clave} en segundo plano`);
      startTransition(() => router.refresh());
    }, 200);
    return () => clearTimeout(t);
  }, [clave, router]);

  return null;
}
