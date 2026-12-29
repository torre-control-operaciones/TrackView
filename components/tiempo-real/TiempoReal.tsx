'use client';

import { useRouter } from 'next/navigation';
import { useEffect, useRef, useState } from 'react';
import { clienteOperacionNavegador } from '@/lib/supabase/navegador';

export type EstadoConexion = 'conectando' | 'en_vivo' | 'reconectando';

/**
 * Suscripción en tiempo real a tablas de supabaseOperacion (Realtime con la
 * sesión del usuario, respeta RLS). Ante cualquier cambio vuelve a pedir los
 * datos al servidor (router.refresh) y avisa con `alCambiar`.
 *
 * `relecturaMs` fuerza una relectura periódica del servidor: se usa para los
 * datos de supabaseFlotaStorage, que no tiene cliente de navegador.
 *
 * `releer` sustituye a router.refresh: solo se actualiza el componente, no la página.
 */
export function useTiempoReal(
  canal: string,
  tablas: readonly string[],
  alCambiar: () => void,
  relecturaMs?: number,
  releer?: () => void
): EstadoConexion {
  const router = useRouter();
  const [estado, setEstado] = useState<EstadoConexion>('conectando');
  const ref = useRef(alCambiar);
  ref.current = alCambiar;
  const refReleer = useRef(releer);
  refReleer.current = releer;
  const claveTablas = tablas.join('|');

  useEffect(() => {
    const pedir = () => (refReleer.current ? refReleer.current() : router.refresh());
    let espera: ReturnType<typeof setTimeout> | undefined;
    const refrescar = () => {
      clearTimeout(espera);
      // Agrupa ráfagas de cambios (p. ej. INSERT en SEGUIMIENTOS + UPDATE del trigger en INCIDENCIAS).
      espera = setTimeout(() => {
        pedir();
        ref.current();
      }, 350);
    };

    let quitarCanal = () => {};
    try {
      const cliente = clienteOperacionNavegador();
      let c = cliente.channel(canal);
      for (const tabla of claveTablas.split('|')) {
        c = c.on('postgres_changes', { event: '*', schema: 'public', table: tabla }, refrescar);
      }
      c.subscribe((s) => {
        if (s === 'SUBSCRIBED') setEstado('en_vivo');
        else if (s === 'CHANNEL_ERROR' || s === 'TIMED_OUT' || s === 'CLOSED') setEstado('reconectando');
      });
      quitarCanal = () => void cliente.removeChannel(c);
    } catch {
      setEstado('reconectando');
    }

    const intervalo = relecturaMs ? setInterval(pedir, relecturaMs) : undefined;
    const alVolver = () => document.visibilityState === 'visible' && pedir();
    document.addEventListener('visibilitychange', alVolver);

    return () => {
      clearTimeout(espera);
      clearInterval(intervalo);
      document.removeEventListener('visibilitychange', alVolver);
      quitarCanal();
    };
  }, [router, canal, claveTablas, relecturaMs]);

  return estado;
}

export function IndicadorVivo({ estado, compacto = false }: { estado: EstadoConexion; compacto?: boolean }) {
  const vivo = estado === 'en_vivo';
  return (
    <span
      role="status"
      className={`inline-flex items-center gap-2 rounded-full border font-semibold ${
        compacto ? 'h-[26px] px-3 text-[13.5px]' : 'h-[30px] px-3.5 text-[16px]'
      } ${
        vivo
          ? 'border-exito-borde bg-exito-fondo text-exito-texto shadow-[0_0_12px_rgba(8,84,20,0.18)]'
          : 'border-alerta-borde bg-alerta-fondo text-alerta-texto'
      }`}
    >
      <span className={`size-2 rounded-full ${vivo ? 'animate-pulse bg-[#1f9a3a]' : 'bg-alerta-texto'}`} aria-hidden />
      {vivo ? 'En vivo' : estado === 'conectando' ? 'Conectando…' : 'Reconectando…'}
    </span>
  );
}
