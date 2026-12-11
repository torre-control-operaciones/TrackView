/**
 * Módulos de la aplicación y control de acceso por public.perfiles.secciones.
 * Lógica pura (sin acceso a datos): se usa en el proxy, el layout y el menú.
 */

export const RUTA_INICIO = '/centro-control';
export const RUTA_LOGIN = '/login';

export interface Modulo {
  /** Clave estable; también se acepta en public.perfiles.secciones. */
  clave: string;
  nombre: string;
  ruta: string;
}

export const MODULOS_APP: readonly Modulo[] = [
  { clave: 'centro-control', nombre: 'Centro de control', ruta: '/centro-control' },
  { clave: 'entrega-turno', nombre: 'Entrega de turno', ruta: '/entrega-turno' },
  { clave: 'bitacoras', nombre: 'Bitácoras', ruta: '/bitacoras' },
  { clave: 'incidencias', nombre: 'Incidencias', ruta: '/incidencias' },
  { clave: 'unidades', nombre: 'Unidades', ruta: '/unidades' },
  { clave: 'analisis', nombre: 'Análisis', ruta: '/analisis' }
] as const;

/** "Centro de control", "centro_control" y "CENTRO-CONTROL" producen "centrocontrol". */
function llave(v: string): string {
  return v.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^a-z0-9]/g, '');
}

export interface AccesoSecciones {
  /** null o vacío = sin restricción por secciones. */
  secciones: string[] | null;
  administrar: boolean;
}

/**
 * Módulos visibles para el perfil. Los administradores y los perfiles sin
 * secciones configuradas ven todos. Las secciones se comparan sin acentos,
 * mayúsculas ni separadores contra la clave, el nombre o la ruta del módulo.
 */
export function modulosPermitidos({ secciones, administrar }: AccesoSecciones): Modulo[] {
  const lista = (secciones ?? []).filter((s) => typeof s === 'string' && s.trim());
  if (administrar || !lista.length) return [...MODULOS_APP];
  const permitidas = new Set(lista.map(llave));
  if (permitidas.has('todas') || permitidas.has('todos') || permitidas.has('all')) return [...MODULOS_APP];
  return MODULOS_APP.filter((m) =>
    permitidas.has(llave(m.clave)) || permitidas.has(llave(m.nombre)) || permitidas.has(llave(m.ruta))
  );
}

/** Módulo al que pertenece una ruta (o null si no es de un módulo). */
export function moduloDeRuta(ruta: string): Modulo | null {
  return MODULOS_APP.find((m) => ruta === m.ruta || ruta.startsWith(`${m.ruta}/`)) ?? null;
}

/** Ficha 360 y demás rutas fuera de los 6 módulos quedan permitidas a cualquier sesión válida. */
export function puedeVerRuta(ruta: string, acceso: AccesoSecciones): boolean {
  const modulo = moduloDeRuta(ruta);
  return !modulo || modulosPermitidos(acceso).some((m) => m.clave === modulo.clave);
}

/** Destino tras iniciar sesión: el primer módulo permitido. */
export function rutaInicial(acceso: AccesoSecciones): string {
  const permitidos = modulosPermitidos(acceso);
  return permitidos.some((m) => m.ruta === RUTA_INICIO) ? RUTA_INICIO : (permitidos[0]?.ruta ?? RUTA_INICIO);
}

/** Solo rutas internas (evita redirecciones abiertas como "//sitio.com" o "/\\sitio.com"). */
export function rutaInternaSegura(valor: unknown): string | null {
  if (typeof valor !== 'string' || !valor.startsWith('/') || valor.startsWith('//') || valor.includes('\\')) return null;
  if (valor.startsWith(RUTA_LOGIN) || valor.startsWith('/api/')) return null;
  return valor.length <= 512 ? valor : null;
}
