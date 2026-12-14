import 'server-only';

import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import { createServerClient } from '@supabase/ssr';
import { cookies } from 'next/headers';
import { configOperacion, secretoServidor } from './config';
import { enModoSistema } from './modo-sistema';
import { COOKIE_SEGURA, cookieSegura } from '@/lib/auth/cookies';

/**
 * Cliente de supabaseOperacion con la SESIÓN del usuario (cookies).
 * Respeta RLS y permite que auth.uid() llegue a los triggers de folio,
 * seguimiento y auditoría. Es el cliente por defecto de la capa de servicios.
 *
 * Usar en Server Components, Server Actions y Route Handlers.
 */
export async function crearClienteOperacion(): Promise<SupabaseClient> {
  // Tareas automáticas sin usuario (ver modo-sistema.ts): no hay cookies, se usa la llave de servicio.
  if (enModoSistema()) return crearAdminOperacion();
  const { url, anonKey } = configOperacion();
  const almacen = await cookies();

  return createServerClient(url, anonKey, {
    cookieOptions: COOKIE_SEGURA,
    cookies: {
      getAll: () => almacen.getAll(),
      setAll: (lista) => {
        try {
          for (const { name, value, options } of lista) almacen.set(name, value, cookieSegura(options));
        } catch {
          // Llamado desde un Server Component: la renovación de la sesión la
          // realiza proxy.ts, por lo que aquí se puede ignorar.
        }
      }
    }
  });
}

let admin: SupabaseClient | null = null;

/**
 * Cliente con SUPABASE_SERVICE_ROLE_KEY (omite RLS). Solo para tareas de
 * sistema que ya validaron permisos en la capa de servicios (por ejemplo,
 * administración de perfiles). Nunca se expone al navegador.
 */
export function crearAdminOperacion(): SupabaseClient {
  if (!admin) {
    const { url } = configOperacion();
    admin = createClient(url, secretoServidor('SUPABASE_SERVICE_ROLE_KEY'), {
      auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false }
    });
  }
  return admin;
}
