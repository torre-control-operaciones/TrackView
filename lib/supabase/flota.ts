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

/** Vigencia de las URLs firmadas de Storage: 15 minutos. */
export const VIGENCIA_URL_FIRMADA_S = 15 * 60;

/**
 * Si el valor es una URL de Storage de ESTE proyecto (pública o firmada,
 * p. ej. ".../storage/v1/object/public/fotos-unidades/123/a.jpg"), devuelve
 * el bucket y la ruta para volver a firmarla. Los enlaces públicos dejan de
 * funcionar al hacer privado el bucket.
 */
function rutaDeUrlPropia(valor: string): { bucket: string; ruta: string } | null {
  try {
    const u = new URL(valor);
    if (u.host !== new URL(configFlota().url).host) return null;
    const m = u.pathname.match(/\/storage\/v1\/object\/(?:public|sign|authenticated)\/([^/]+)\/(.+)$/);
    return m ? { bucket: decodeURIComponent(m[1]), ruta: decodeURIComponent(m[2]) } : null;
  } catch {
    return null;
  }
}

/**
 * Devuelve una URL firmada temporal (15 min) para un archivo de Storage. Los
 * buckets son privados: nunca se entregan enlaces públicos permanentes. Una
 * URL absoluta de otro sitio (p. ej. "URL IMAGEN" capturada a mano) se
 * devuelve igual; una URL de Storage de este proyecto se vuelve a firmar.
 */
export async function urlFirmadaFlota(
  bucket: string,
  ruta: string | null | undefined,
  segundos = VIGENCIA_URL_FIRMADA_S
): Promise<string | null> {
  let r = (ruta ?? '').trim();
  let b = bucket;
  if (!r) return null;
  if (/^https?:\/\//i.test(r)) {
    const propia = rutaDeUrlPropia(r);
    if (!propia) return r;
    if (propia.bucket !== BUCKET_FOTOS && propia.bucket !== BUCKET_DOCUMENTOS) return null;
    b = propia.bucket;
    r = propia.ruta;
  }
  const { data, error } = await crearClienteFlota().storage.from(b).createSignedUrl(r, Math.min(segundos, VIGENCIA_URL_FIRMADA_S));
  if (error) return null;
  return data?.signedUrl ?? null;
}
