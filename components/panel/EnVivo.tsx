'use client';

import { useEffect, useRef } from 'react';
import { useRouter } from 'next/navigation';
import type { SupabaseClient } from '@supabase/supabase-js';
import { clienteOperacionNavegador } from '@/lib/supabase/navegador';

/** Tablas de supabaseOperacion publicadas en supabase_realtime. */
const TABLAS_EN_VIVO = ['INCIDENCIAS', 'SEGUIMIENTOS', 'bitacora_eventos', 'viajes'] as const;

/**
 * Escucha cambios en Realtime y refresca los Server Components de la ruta
 * actual (Bitácoras, Incidencias, Centro de control, Ficha 360...). Los
 * cambios se agrupan para no refrescar varias veces por un mismo guardado
 * (INCIDENCIAS + bitacora_eventos llegan casi juntos).
 */
export function EnVivo({ esperaMs = 600 }: { esperaMs?: number }) {
  const router = useRouter();
  const temporizador = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    let supabase: SupabaseClient;
    try {
      supabase = clienteOperacionNavegador();
    } catch (error) {
      console.warn('[en-vivo] Realtime no disponible:', error);
      return;
    }

    const programar = () => {
      if (temporizador.current) clearTimeout(temporizador.current);
      temporizador.current = setTimeout(() => router.refresh(), esperaMs);
    };

    let canal = supabase.channel('panel-en-vivo');
    for (const tabla of TABLAS_EN_VIVO) {
      canal = canal.on('postgres_changes', { event: '*', schema: 'public', table: tabla }, programar);
    }
    canal.subscribe();

    // Mismo navegador, otra pestaña o el propio formulario.
    window.addEventListener('sp:datos-actualizados', programar);

    return () => {
      window.removeEventListener('sp:datos-actualizados', programar);
      if (temporizador.current) clearTimeout(temporizador.current);
      void supabase.removeChannel(canal);
    };
  }, [router, esperaMs]);

  return null;
}

/** Notifica a la pantalla actual que hay datos nuevos (sin esperar a Realtime). */
export function avisarDatosActualizados() {
  window.dispatchEvent(new Event('sp:datos-actualizados'));
}
