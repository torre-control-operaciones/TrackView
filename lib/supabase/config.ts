/**
 * Variables de entorno de los dos proyectos de Supabase.
 *
 * - supabaseOperacion:     INCIDENCIAS, SEGUIMIENTOS, MATERIAL, OPERADORES,
 *                          PERFILES, catálogos, viajes, bitácora, entregas de
 *                          turno y auditoría. Aquí vive el inicio de sesión.
 * - supabaseFlotaStorage:  UNIDADES, REMOLQUES, ESTADIAS, VELOCIDADES, CAMARAS
 *                          y Storage (fotos y documentos).
 *
 * Las variables NEXT_PUBLIC_* se escriben literalmente para que Next.js las
 * incorpore al bundle del navegador. Las llaves service_role solo se leen en
 * el servidor (ver operacion.ts y flota.ts).
 */

export interface ConfigProyecto {
  url: string;
  anonKey: string;
}

function validar(nombre: string, url: string | undefined, anon: string | undefined, nombreAnon: string): ConfigProyecto {
  const u = url?.trim();
  const k = anon?.trim();
  if (!u || !k) {
    throw new Error(`Falta configurar ${!u ? nombre : nombreAnon} en .env.local (ver .env.example).`);
  }
  try {
    const parsed = new URL(u);
    if (parsed.protocol !== 'https:' && parsed.hostname !== 'localhost' && parsed.hostname !== '127.0.0.1') {
      throw new Error();
    }
  } catch {
    throw new Error(`${nombre} no es una URL válida.`);
  }
  return { url: u, anonKey: k };
}

export function configOperacion(): ConfigProyecto {
  return validar(
    'NEXT_PUBLIC_SUPABASE_URL',
    process.env.NEXT_PUBLIC_SUPABASE_URL,
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY,
    'NEXT_PUBLIC_SUPABASE_ANON_KEY'
  );
}

export function configFlota(): ConfigProyecto {
  return validar(
    'NEXT_PUBLIC_SUPABASE_FLOTA_URL',
    process.env.NEXT_PUBLIC_SUPABASE_FLOTA_URL,
    process.env.NEXT_PUBLIC_SUPABASE_FLOTA_ANON_KEY,
    'NEXT_PUBLIC_SUPABASE_FLOTA_ANON_KEY'
  );
}

/** Lee una variable secreta del servidor; falla con un mensaje claro si falta. */
export function secretoServidor(nombre: 'SUPABASE_SERVICE_ROLE_KEY' | 'SUPABASE_FLOTA_SERVICE_ROLE_KEY'): string {
  if (typeof window !== 'undefined') {
    throw new Error(`${nombre} solo puede usarse en el servidor.`);
  }
  const valor = process.env[nombre]?.trim();
  if (!valor) throw new Error(`Falta configurar ${nombre} en el servidor (ver .env.example).`);
  return valor;
}
