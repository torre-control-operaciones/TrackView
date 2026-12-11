import 'server-only';

import { cache } from 'react';
import type { SupabaseClient } from '@supabase/supabase-js';
import { crearAdminOperacion, crearClienteOperacion } from '@/lib/supabase/operacion';
import { crearClienteFlota } from '@/lib/supabase/flota';
import type { FilaPerfil } from '@/lib/types/operacion';
import { ErrorServicio, TABLAS } from './base';

export type Permiso = 'editar' | 'respaldar' | 'administrar';

export interface Sesion {
  usuarioId: string;
  email: string | null;
  nombre: string;
  rol: string | null;
  secciones: string[] | null;
  permisos: Record<Permiso, boolean>;
}

/**
 * Contexto de cada operación de servicio:
 *  - op:    supabaseOperacion con la sesión del usuario (RLS + auth.uid()).
 *  - flota: supabaseFlotaStorage con service_role (solo servidor), habilitado
 *           únicamente después de validar la sesión.
 */
export interface Contexto {
  sesion: Sesion;
  op: SupabaseClient;
  flota: SupabaseClient;
}

function permisosDe(perfil: FilaPerfil): Record<Permiso, boolean> {
  const admin = perfil.puede_administrar === true;
  return {
    administrar: admin,
    editar: admin || perfil.puede_editar === true,
    respaldar: admin || perfil.puede_respaldar === true
  };
}

/** Sesión del usuario actual (memorizada por petición). null si no hay sesión válida. */
export const obtenerSesion = cache(async (): Promise<Sesion | null> => {
  const op = await crearClienteOperacion();
  const { data, error } = await op.auth.getUser();
  if (error || !data.user) return null;
  const usuario = data.user;

  // 1º con la sesión (RLS). Si public.perfiles no permite leer el propio registro,
  // se consulta con service_role filtrando por el id YA verificado por Auth.
  let perfil: FilaPerfil | null = null;
  const propio = await op.from(TABLAS.perfiles).select('*').eq('id', usuario.id).maybeSingle();
  if (!propio.error && propio.data) {
    perfil = propio.data as FilaPerfil;
  } else if (process.env.SUPABASE_SERVICE_ROLE_KEY) {
    const r = await crearAdminOperacion().from(TABLAS.perfiles).select('*').eq('id', usuario.id).maybeSingle();
    perfil = (r.data as FilaPerfil | null) ?? null;
  }

  if (!perfil || perfil.activo === false) return null;

  return {
    usuarioId: usuario.id,
    email: usuario.email ?? (perfil.email as string | null) ?? null,
    nombre: (perfil.nombre as string | null) || (perfil.usuario as string | null) || usuario.email || 'Usuario',
    rol: (perfil.rol as string | null) ?? null,
    secciones: Array.isArray(perfil.secciones) ? perfil.secciones : null,
    permisos: permisosDe(perfil)
  };
});

/**
 * Punto de entrada obligatorio de todos los servicios: valida sesión y, si se
 * indica, el permiso requerido. Lanza ErrorServicio si no se cumple.
 */
export async function requerirContexto(permiso?: Permiso): Promise<Contexto> {
  const sesion = await obtenerSesion();
  if (!sesion) throw new ErrorServicio('NO_AUTENTICADO', 'Inicia sesión para continuar.');
  if (permiso && !sesion.permisos[permiso]) {
    throw new ErrorServicio('SIN_PERMISO', `Tu perfil no tiene permiso para ${permiso}.`);
  }
  return { sesion, op: await crearClienteOperacion(), flota: crearClienteFlota() };
}
