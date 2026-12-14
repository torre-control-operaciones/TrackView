'use client';

import { useEffect } from 'react';

/** Minutos sin actividad antes de cerrar la sesión. */
export const MINUTOS_INACTIVIDAD = 20;

const LIMITE_MS = MINUTOS_INACTIVIDAD * 60_000;
/** Clave compartida entre pestañas: la actividad en una mantiene viva a las demás. */
const CLAVE = 'sp:ultima-actividad';
const EVENTOS = ['mousemove', 'mousedown', 'keydown', 'click', 'wheel', 'scroll', 'touchstart'] as const;
/** Como mucho se guarda una marca de actividad cada 15 s. */
const REGISTRO_MS = 15_000;
const REVISION_MS = 30_000;
const SALIDA = '/api/auth/logout?motivo=inactividad';

function leer(): number {
  try {
    const v = Number(localStorage.getItem(CLAVE));
    return Number.isFinite(v) && v > 0 ? v : 0;
  } catch {
    return 0;
  }
}

function escribir(v: number) {
  try {
    localStorage.setItem(CLAVE, String(v));
  } catch { /* almacenamiento no disponible: se usa solo la memoria */ }
}

/**
 * Cierra la sesión tras 20 minutos sin movimiento de ratón, teclado, clics,
 * desplazamiento o toques, y lleva a /login?motivo=inactividad. La última
 * actividad se comparte entre pestañas por localStorage. Las relecturas
 * automáticas de las vistas en vivo NO cuentan como actividad.
 */
export function MonitorInactividad() {
  useEffect(() => {
    let ultima = Math.max(Date.now(), leer());
    let cerrando = false;
    escribir(ultima);

    const cerrar = () => {
      if (cerrando) return;
      cerrando = true;
      // Navegación completa: el route handler borra las cookies HttpOnly y redirige.
      window.location.replace(SALIDA);
    };

    const revisar = () => {
      ultima = Math.max(ultima, leer());
      if (Date.now() - ultima >= LIMITE_MS) cerrar();
    };

    const actividad = () => {
      const ahora = Date.now();
      // Si el equipo estuvo suspendido más del límite, el primer evento ya no renueva la sesión.
      if (ahora - Math.max(ultima, leer()) >= LIMITE_MS) return cerrar();
      if (ahora - ultima < REGISTRO_MS) return;
      ultima = ahora;
      escribir(ahora);
    };

    const alVolver = () => document.visibilityState === 'visible' && revisar();
    const entrePestanas = (e: StorageEvent) => {
      if (e.key === CLAVE && e.newValue) ultima = Math.max(ultima, Number(e.newValue) || 0);
    };

    for (const ev of EVENTOS) window.addEventListener(ev, actividad, { passive: true, capture: true });
    document.addEventListener('visibilitychange', alVolver);
    window.addEventListener('storage', entrePestanas);
    const intervalo = setInterval(revisar, REVISION_MS);

    return () => {
      for (const ev of EVENTOS) window.removeEventListener(ev, actividad, { capture: true });
      document.removeEventListener('visibilitychange', alVolver);
      window.removeEventListener('storage', entrePestanas);
      clearInterval(intervalo);
    };
  }, []);

  return null;
}
