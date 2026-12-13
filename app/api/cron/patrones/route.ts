import { timingSafeEqual } from 'node:crypto';
import { ejecutarComoSistema } from '@/lib/supabase/modo-sistema';
import { crearClienteFlota } from '@/lib/supabase/flota';
import { generarPatronesProgramado } from '@/lib/services/ia/patrones.service';

export const dynamic = 'force-dynamic';
export const maxDuration = 60;

/** Compara el token sin filtrar su longitud ni su contenido por tiempo de respuesta. */
function tokenValido(recibido: string | null, esperado: string): boolean {
  const a = Buffer.from(recibido ?? '');
  const b = Buffer.from(`Bearer ${esperado}`);
  return a.length === b.length && timingSafeEqual(a, b);
}

/**
 * Limpieza única: la versión anterior guardaba un archivo por día en el bucket
 * "ia-cache" (proyecto Flota). Se vacía y elimina para no ocupar espacio.
 */
async function limpiarStorageAnterior(): Promise<void> {
  try {
    const storage = crearClienteFlota().storage;
    const { data } = await storage.getBucket('ia-cache');
    if (!data) return;
    await storage.emptyBucket('ia-cache');
    await storage.deleteBucket('ia-cache');
  } catch {
    // El bucket no existe o ya se eliminó.
  }
}

/**
 * GET /api/cron/patrones — Vercel Cron, todos los días a las 8:00 a.m. de
 * México (vercel.json: "0 14 * * *", 14:00 UTC). Genera el análisis de patrones
 * con IA y sobrescribe el único registro de ia_analisis_diario.
 * Protegida con CRON_SECRET (Vercel la envía como "Authorization: Bearer …").
 */
export async function GET(request: Request) {
  const secreto = process.env.CRON_SECRET?.trim();
  if (!secreto) {
    console.error('[cron/patrones] Falta CRON_SECRET en las variables de entorno.');
    return Response.json({ error: 'CRON_SECRET no configurado.' }, { status: 500 });
  }
  if (!tokenValido(request.headers.get('authorization'), secreto)) {
    return Response.json({ error: 'No autorizado.' }, { status: 401 });
  }
  try {
    const r = await ejecutarComoSistema(() => generarPatronesProgramado());
    await limpiarStorageAnterior();
    return Response.json(
      { ok: true, generadoEn: r.generadoEn, fuente: r.fuente, modelo: r.modelo ?? null, hallazgos: r.hallazgos.length },
      { headers: { 'Cache-Control': 'no-store' } }
    );
  } catch (e) {
    console.error('[cron/patrones] No se pudo generar el análisis:', e);
    return Response.json({ error: 'No se pudo generar el análisis.' }, { status: 500 });
  }
}
