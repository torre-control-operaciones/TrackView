/**
 * Áreas visibles en Incidencias por usuario ("PERFILES".areas_incidencias).
 * Lógica pura (sin acceso a datos): se usa en la sesión, en Administrar y en Incidencias.
 */
import { esRolTotal } from './modulos';

/** Valor que significa "todas las áreas" (default de la columna). */
export const TODAS_LAS_AREAS = 'Todas';
/** Incidencias sin area_escalamiento. */
export const AREA_SIN_ASIGNAR = 'Sin asignar';

const clave = (v: string) => v.normalize('NFD').replace(/[̀-ͯ]/g, '').trim().toLowerCase();

const esTodas = (v: string) => ['todas', 'todos', 'all', 'todas las areas'].includes(clave(v));

/**
 * Áreas que puede ver el usuario en Incidencias. null = todas.
 * Rol Desarrollador / Administrador: siempre todas. Sin configurar, vacío o con
 * "Todas": todas. Si no, solo las áreas indicadas ("Sin asignar" incluida).
 */
export function areasIncidenciasPermitidas(rol: string | null | undefined, lista: string[] | null | undefined): string[] | null {
  if (esRolTotal(rol)) return null;
  const limpias = (lista ?? []).map((a) => String(a).trim()).filter(Boolean);
  if (!limpias.length || limpias.some(esTodas)) return null;
  const vistas = new Map<string, string>();
  for (const a of limpias) if (!vistas.has(clave(a))) vistas.set(clave(a), a);
  return [...vistas.values()];
}

/** La incidencia (por su área de escalamiento) está dentro de las áreas permitidas. */
export function areaPermitida(area: string | null | undefined, permitidas: string[] | null): boolean {
  if (!permitidas) return true;
  const a = area?.trim();
  if (!a) return permitidas.some((p) => clave(p) === clave(AREA_SIN_ASIGNAR));
  return permitidas.some((p) => clave(p) === clave(a));
}

/** Roles que confirman o rechazan resoluciones de cualquier área que vean. */
const ROLES_VALIDACION = ['supervisor', 'jefe', 'gerencia'];

/**
 * Confirmar el cierre o rechazar la resolución de una incidencia asignada a `area`:
 * administradores, supervisión, quien ve todas las áreas y Operaciones (sobre otras áreas).
 * Un usuario limitado a su área no valida su propio trabajo.
 */
export function puedeValidarCierre(
  s: { rol: string | null; permisos: { editar: boolean; administrar: boolean }; areasIncidencias: string[] | null },
  area: string | null | undefined
): boolean {
  if (!s.permisos.editar) return false;
  if (s.permisos.administrar || ROLES_VALIDACION.includes(clave(s.rol ?? '')) || !s.areasIncidencias) return true;
  return s.areasIncidencias.some((a) => clave(a) === 'operaciones') && clave(area ?? '') !== 'operaciones';
}

/** Valor a guardar en "PERFILES".areas_incidencias. */
export function normalizarAreasGuardar(areas: unknown): string[] {
  if (!Array.isArray(areas)) return [TODAS_LAS_AREAS];
  const lista = areas.filter((a): a is string => typeof a === 'string').map((a) => a.trim().slice(0, 80)).filter(Boolean);
  return areasIncidenciasPermitidas(null, lista) ?? [TODAS_LAS_AREAS];
}
