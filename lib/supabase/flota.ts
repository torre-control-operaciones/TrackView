import 'server-only';

import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import { configFlota, secretoServidor } from './config';

/**
 * Cliente de supabaseFlotaStorage (UNIDADES, REMOLQUES, ESTADIAS, VELOCIDADES,
 * CAMARAS y Storage).
 *
 * El proyecto Flota no tiene usuarios propios: se consulta solo desde el
 * servidor con SUPABASE_FLOTA_SERVICE_ROLE_KEY, DESPUÉS de que la capa de
 * servicios validó la sesión en supabaseOperacion (ver services/contexto.ts).
 * RLS está activo sin políticas, así que la llave anon no lee datos directos.
 */

let flota: SupabaseClient | null = null;

export function crearClienteFlota(): SupabaseClient {
  if (!flota) {
    const { url } = configFlota();
    flota = createClient(url, secretoServidor('SUPABASE_FLOTA_SERVICE_ROLE_KEY'), {
      auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false }
    });
  }
  return flota;
}

export const BUCKET_FOTOS = 'fotos-unidades';
export const BUCKET_DOCUMENTOS = 'documentos-unidades';

/**
 * Devuelve una URL utilizable para un archivo de Storage. Si el valor ya es una
 * URL absoluta (por ejemplo, "URL IMAGEN" capturada a mano) se devuelve igual.
 */
export async function urlFirmadaFlota(
  bucket: string,
  ruta: string | null | undefined,
  segundos = 3600
): Promise<string | null> {
  const r = (ruta ?? '').trim();
  if (!r) return null;
  if (/^https?:\/\//i.test(r)) return r;
  const { data, error } = await crearClienteFlota().storage.from(bucket).createSignedUrl(r, segundos);
  if (error) return null;
  return data?.signedUrl ?? null;
}
