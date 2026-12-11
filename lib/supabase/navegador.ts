'use client';

import { createBrowserClient } from '@supabase/ssr';
import type { SupabaseClient } from '@supabase/supabase-js';
import { configOperacion } from './config';

let cliente: SupabaseClient | null = null;

/**
 * Cliente de supabaseOperacion para el navegador (inicio/cierre de sesión y
 * suscripciones en tiempo real). Usa solo la llave anon y respeta RLS.
 * El proyecto Flota NO tiene cliente de navegador: se consulta desde el servidor.
 */
export function clienteOperacionNavegador(): SupabaseClient {
  if (!cliente) {
    const { url, anonKey } = configOperacion();
    cliente = createBrowserClient(url, anonKey);
  }
  return cliente;
}
