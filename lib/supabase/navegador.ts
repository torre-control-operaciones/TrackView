'use client';

import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import { configOperacion } from './config';
import { tokenTiempoReal } from '@/app/(app)/acciones';

let cliente: SupabaseClient | null = null;
let vigente: { token: string; expira: number } | null = null;
let pendiente: Promise<string | null> | null = null;
/** Tras un fallo, no se vuelve a pedir token antes de este instante (evita bucles al reconectar). */
let pausaHasta = 0;
const PAUSA_FALLO_MS = 60_000;

/** Margen para pedir un token nuevo antes de que venza el actual. */
const MARGEN_MS = 2 * 60_000;

/** Access token vigente obtenido del servidor (las cookies de sesión son HttpOnly). */
async function tokenActual(): Promise<string | null> {
  if (vigente && vigente.expira - Date.now() > MARGEN_MS) return vigente.token;
  if (Date.now() < pausaHasta) return null;
  pendiente ??= tokenTiempoReal()
    .then((t) => {
      vigente = t;
      if (!t) pausaHasta = Date.now() + PAUSA_FALLO_MS;
      return t?.token ?? null;
    })
    .catch(() => {
      pausaHasta = Date.now() + PAUSA_FALLO_MS;
      return null;
    })
    .finally(() => {
      pendiente = null;
    });
  return pendiente;
}

/**
 * Cliente de supabaseOperacion para el navegador: SOLO suscripciones en tiempo
 * real. Usa la llave anon y el token de acceso que entrega el servidor, por lo
 * que respeta RLS con la identidad del usuario. No guarda sesión en el
 * navegador; el inicio y cierre de sesión ocurren en el servidor.
 * El proyecto Flota NO tiene cliente de navegador: se consulta desde el servidor.
 */
export function clienteOperacionNavegador(): SupabaseClient {
  if (!cliente) {
    const { url, anonKey } = configOperacion();
    cliente = createClient(url, anonKey, {
      accessToken: async () => (await tokenActual()) ?? anonKey,
      auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false }
    });
  }
  return cliente;
}
