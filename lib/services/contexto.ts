import 'server-only';

import { cache } from 'react';
import { redirect } from 'next/navigation';
import type { SupabaseClient } from '@supabase/supabase-js';
import { crearAdminOperacion, crearClienteOperacion } from '@/lib/supabase/operacion';
import { crearClienteFlota } from '@/lib/supabase/flota';
import type { FilaPerfil } from '@/lib/types/operacion';
import { buscarPerfil } from '@/lib/auth/perfil';
import { enModoSistema } from '@/lib/supabase/modo-sistema';
import { esRolTotal, modulosPermitidos, puedeAdministrar, puedeRecibirTurno, puedeVerRuta, rutaInicial, type AccesoSecciones } from '@/lib/auth/modulos';
import { areasIncidenciasPermitidas } from '@/lib/auth/areas';
import { ErrorServicio } from './base';

export type Permiso = 'editar' | 'recibir' | 'respaldar' | 'administrar';

export interface Sesion {
  usuarioId: string;
  email: string | null;
  nombre: string;
  /** "PERFILES".usuario (clave de acceso, p. ej. MELORTEGA). */
  usuario: string | null;
  rol: string | null;
  secciones: string[] | null;
  permisos: Record<Permiso, boolean>;
  /** Datos de "PERFILES" que deciden los módulos visibles (ver lib/auth/modulos.ts). */
  acceso: AccesoSecciones;
  /** Áreas visibles en Incidencias ("PERFILES".areas_incidencias); null = todas. */
  areasIncidencias: string[] | null;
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

function accesoDe(perfil: FilaPerfil): AccesoSecciones {
  return {
    secciones: Array.isArray(perfil.secciones) ? perfil.secciones : null,
    administrar: perfil.puede_administrar === true,
    rol: perfil.rol ?? null,
    usuario: perfil.usuario ?? null,
    email: perfil.email ?? null
  };
}

/**
 * rol desarrollador/admin: todos los permisos, siempre. Administrar también se
 * obtiene con puede_administrar o con "Administrar" en secciones.
 */
function permisosDe(perfil: FilaPerfil): Record<Permiso, boolean> {
  if (esRolTotal(perfil.rol)) return { administrar: true, editar: true, recibir: true, respaldar: true };
  const admin = puedeAdministrar(accesoDe(perfil));
  const editar = admin || perfil.puede_editar === true;
  return {
    administrar: admin,
    editar,
    recibir: puedeRecibirTurno(perfil.rol, editar),
    respaldar: admin || perfil.puede_respaldar === true
  };
}

/** Sesión técnica de las tareas automáticas (modo sistema): solo lectura, sin permisos de edición. */
const SESION_SISTEMA: Sesion = {
  usuarioId: 'sistema',
  email: null,
  nombre: 'Tarea automática',
  usuario: null,
  rol: 'sistema',
  secciones: null,
  permisos: { editar: false, recibir: false, respaldar: false, administrar: false },
  acceso: { secciones: ['Análisis'], administrar: false, rol: 'sistema' },
  areasIncidencias: null
};

/** Sesión del usuario actual (memorizada por petición). null si no hay sesión válida. */
export async function obtenerSesion(): Promise<Sesion | null> {
  if (enModoSistema()) return SESION_SISTEMA;
  return obtenerSesionUsuario();
}

const obtenerSesionUsuario = cache(async (): Promise<Sesion | null> => {
  const op = await crearClienteOperacion();
  const { data, error } = await op.auth.getUser();
  if (error || !data.user) return null;
  const usuario = data.user;

  // El usuario ya quedó verificado por Auth (getUser). Su perfil se lee con
  // service_role en el servidor: así una política RLS defectuosa de "PERFILES"
  // no produce un error de Postgres en cada petición. Sin la llave se usa la
  // sesión (RLS). Se busca por id y, si no coincide, por el correo YA
  // verificado por Auth (ver lib/auth/perfil.ts).
  const criterio = { id: usuario.id, email: usuario.email ?? null };
  const conLlave = Boolean(process.env.SUPABASE_SERVICE_ROLE_KEY);
  let perfil: FilaPerfil | null = null;
  try {
    perfil = (await buscarPerfil(conLlave ? crearAdminOperacion() : op, criterio)).perfil;
  } catch (e) {
    const { code, message } = (e ?? {}) as { code?: string; message?: string };
    console.error('[sesion] No se pudo leer "PERFILES":', code ?? '', message ?? e);
  }

  if (!perfil || perfil.activo !== true) return null;

  return {
    usuarioId: usuario.id,
    email: usuario.email ?? (perfil.email as string | null) ?? null,
    nombre: (perfil.nombre as string | null) || (perfil.usuario as string | null) || usuario.email || 'Usuario',
    usuario: perfil.usuario ? String(perfil.usuario).toUpperCase() : null,
    rol: (perfil.rol as string | null) ?? null,
    secciones: Array.isArray(perfil.secciones) ? perfil.secciones : null,
    permisos: permisosDe(perfil),
    acceso: accesoDe(perfil),
    areasIncidencias: areasIncidenciasPermitidas(perfil.rol, perfil.areas_incidencias)
  };
});

/**
 * Acceso al módulo de `ruta`, al inicio de cada página: el layout no se vuelve a
 * ejecutar al navegar con enlaces internos, así que su revisión no basta.
 */
export async function exigirRuta(ruta: string): Promise<void> {
  const sesion = await obtenerSesion();
  if (!sesion || puedeVerRuta(ruta, sesion.acceso)) return;
  redirect(modulosPermitidos(sesion.acceso).length ? rutaInicial(sesion.acceso) : '/api/auth/logout?motivo=sin-acceso');
}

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
