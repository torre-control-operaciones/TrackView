import 'server-only';

import type { SupabaseClient } from '@supabase/supabase-js';
import { TABLAS } from '@/lib/services/base';
import type { FilaPerfil } from '@/lib/types/operacion';

/**
 * Lectura tolerante de "PERFILES".
 *
 * La tabla se conserva tal como la administra el equipo, así que no se asume
 * el formato exacto de sus columnas: los nombres se comparan sin mayúsculas,
 * acentos ni espacios ("USUARIO", "Usuario", "E-MAIL" → usuario / email) y los
 * valores sí/no aceptan booleanos, "true", "si", "1", "activo"...
 */

function llave(v: string): string {
  return v.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^a-z0-9]/g, '');
}

/** Alias aceptados por campo (ya normalizados con llave()). */
const ALIAS: Record<string, string[]> = {
  id: ['id', 'uuid', 'userid', 'usuarioid', 'authid'],
  usuario: ['usuario', 'username', 'user', 'login'],
  email: ['email', 'correo', 'mail', 'correoelectronico'],
  nombre: ['nombre', 'nombrecompleto', 'name'],
  rol: ['rol', 'role', 'perfil', 'puesto'],
  activo: ['activo', 'active', 'habilitado', 'estatus', 'status'],
  puede_editar: ['puedeeditar', 'editar'],
  puede_respaldar: ['puederespaldar', 'respaldar', 'respaldos'],
  puede_administrar: ['puedeadministrar', 'administrar', 'admin', 'esadmin'],
  secciones: ['secciones', 'modulos', 'apartados'],
  areas_incidencias: ['areasincidencias', 'areasvisibles']
};

function campo(fila: Record<string, unknown>, nombre: keyof typeof ALIAS): unknown {
  const alias = ALIAS[nombre];
  for (const [k, v] of Object.entries(fila)) {
    if (alias.includes(llave(k))) return v;
  }
  return undefined;
}

function texto(v: unknown): string | null {
  if (v === null || v === undefined) return null;
  const t = String(v).trim();
  return t ? t : null;
}

/** true / false / null (sin dato). */
export function siNo(v: unknown): boolean | null {
  if (v === null || v === undefined || v === '') return null;
  if (typeof v === 'boolean') return v;
  if (typeof v === 'number') return v !== 0;
  const t = llave(String(v));
  if (['true', 't', 'si', 's', 'yes', 'y', '1', 'activo', 'activa', 'habilitado', 'verdadero'].includes(t)) return true;
  if (['false', 'f', 'no', 'n', '0', 'inactivo', 'inactiva', 'deshabilitado', 'baja', 'falso'].includes(t)) return false;
  return null;
}

function lista(v: unknown): string[] | null {
  // Un arreglo vacío es una configuración explícita (sin módulos), distinta de null (sin configurar).
  if (Array.isArray(v)) return v.map(String).map((x) => x.trim()).filter(Boolean);
  if (typeof v === 'string' && v.trim()) {
    const l = v.replace(/[{}"]/g, '').split(',').map((x) => x.trim()).filter(Boolean);
    return l.length ? l : null;
  }
  return null;
}

/** Convierte una fila cruda de "PERFILES" a los campos que usa la app. */
export function normalizarPerfil(fila: Record<string, unknown>): FilaPerfil {
  return {
    id: texto(campo(fila, 'id')) ?? '',
    usuario: texto(campo(fila, 'usuario')),
    email: texto(campo(fila, 'email'))?.toLowerCase() ?? null,
    nombre: texto(campo(fila, 'nombre')),
    rol: texto(campo(fila, 'rol')),
    // Sin columna "activo" se considera activo.
    activo: siNo(campo(fila, 'activo')) ?? (campo(fila, 'activo') === undefined ? true : null),
    puede_editar: siNo(campo(fila, 'puede_editar')),
    puede_respaldar: siNo(campo(fila, 'puede_respaldar')),
    puede_administrar: siNo(campo(fila, 'puede_administrar')),
    secciones: lista(campo(fila, 'secciones')),
    areas_incidencias: lista(campo(fila, 'areas_incidencias'))
  };
}

export interface CriterioPerfil {
  usuario?: string;
  id?: string;
  email?: string | null;
}

export interface ResultadoPerfil {
  perfil: FilaPerfil | null;
  /** Más de una fila coincide con el usuario. */
  duplicado: boolean;
}

/**
 * Busca un perfil por usuario, id o email (sin distinguir mayúsculas ni
 * espacios). Se lee la tabla completa porque es pequeña y así no depende de
 * cómo se llamen sus columnas. Lanza el error de Supabase si no se puede leer.
 */
export async function buscarPerfil(cliente: SupabaseClient, criterio: CriterioPerfil): Promise<ResultadoPerfil> {
  const { data, error } = await cliente.from(TABLAS.perfiles).select('*').limit(5000);
  if (error) throw error;
  const filas = ((data ?? []) as Record<string, unknown>[]).map(normalizarPerfil);

  const u = criterio.usuario?.trim().toLowerCase();
  if (u) {
    const hallados = filas.filter((p) => p.usuario?.trim().toLowerCase() === u);
    return { perfil: hallados.length === 1 ? hallados[0] : null, duplicado: hallados.length > 1 };
  }

  if (criterio.id) {
    const porId = filas.find((p) => p.id === criterio.id);
    if (porId) return { perfil: porId, duplicado: false };
  }

  const e = criterio.email?.trim().toLowerCase();
  if (e) {
    const porEmail = filas.filter((p) => p.email === e);
    return { perfil: porEmail.length === 1 ? porEmail[0] : null, duplicado: porEmail.length > 1 };
  }

  return { perfil: null, duplicado: false };
}
