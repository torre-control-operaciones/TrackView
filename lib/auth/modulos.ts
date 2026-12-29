/**
 * Módulos de la aplicación y control de acceso por "PERFILES".secciones.
 * Lógica pura (sin acceso a datos): se usa en el proxy, el layout y el menú.
 */

export const RUTA_INICIO = '/centro-control';
export const RUTA_LOGIN = '/login';

export interface Modulo {
  /** Clave estable; también se acepta en "PERFILES".secciones. */
  clave: string;
  nombre: string;
  ruta: string;
}

/** Clave del módulo de administración (usuarios, permisos y catálogos). */
export const CLAVE_ADMINISTRAR = 'administrar';

export const MODULOS_APP: readonly Modulo[] = [
  { clave: 'centro-control', nombre: 'Centro de control', ruta: '/centro-control' },
  { clave: 'entrega-turno', nombre: 'Entrega de turno', ruta: '/entrega-turno' },
  { clave: 'bitacoras', nombre: 'Bitácoras', ruta: '/bitacoras' },
  { clave: 'unidades', nombre: 'Unidades', ruta: '/unidades' },
  { clave: 'analisis', nombre: 'Análisis', ruta: '/analisis' },
  { clave: 'incidencias', nombre: 'Incidencias', ruta: '/incidencias' },
  { clave: CLAVE_ADMINISTRAR, nombre: 'Administrar', ruta: '/administrar' }
] as const;

/** Roles con acceso permanente e irrevocable a todos los módulos. */
const ROLES_TOTALES = new Set(['desarrollador', 'admin', 'administrador']);

/** "Centro de control", "centro_control" y "CENTRO-CONTROL" producen "centrocontrol". */
function llave(v: string): string {
  return v.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^a-z0-9]/g, '');
}

/** rol = 'desarrollador' o 'admin': acceso permanente a todo. */
export function esRolTotal(rol: string | null | undefined): boolean {
  return !!rol && ROLES_TOTALES.has(llave(rol));
}

/** rol = 'desarrollador': cuenta protegida, invisible para cualquier otro rol en Administrar. */
export function esDesarrollador(rol: string | null | undefined): boolean {
  return !!rol && llave(rol) === 'desarrollador';
}

/** Roles operativos que reciben turno. La misma lista está en supabase/recepcion_turno_roles.sql. */
const ROLES_RECEPCION = new Set(['coordinador', 'supervisor', 'jefe']);

/** Confirmar la recepción de un turno: permiso de edición o rol operativo. */
export function puedeRecibirTurno(rol: string | null | undefined, editar: boolean): boolean {
  return editar || (!!rol && ROLES_RECEPCION.has(llave(rol)));
}

/** Única cuenta que elige sus propios paneles aunque tenga rol de acceso total. */
const CUENTA_PANELES_PROPIOS = { usuario: 'MELORTEGA', email: 'desarrollador@melanyortega.com' } as const;

/** usuario = 'MELORTEGA' y email = 'desarrollador@melanyortega.com' (ambos deben coincidir). */
export function esCuentaPanelesPropios(c: { usuario?: string | null; email?: string | null }): boolean {
  return c.usuario?.trim().toUpperCase() === CUENTA_PANELES_PROPIOS.usuario
    && c.email?.trim().toLowerCase() === CUENTA_PANELES_PROPIOS.email;
}

export interface AccesoSecciones {
  /** null = sin configurar (todos los módulos operativos); [] = ninguno. */
  secciones: string[] | null;
  /** "PERFILES".puede_administrar. */
  administrar: boolean;
  rol?: string | null;
  /** Identidad, solo para reconocer la cuenta de esCuentaPanelesPropios(). */
  usuario?: string | null;
  email?: string | null;
}

/** La lista de secciones incluye el módulo (por clave, nombre o ruta). */
function incluye(secciones: string[], m: Modulo): boolean {
  const permitidas = new Set(secciones.filter((s) => typeof s === 'string' && s.trim()).map(llave));
  return permitidas.has(llave(m.clave)) || permitidas.has(llave(m.nombre)) || permitidas.has(llave(m.ruta));
}

/**
 * Acceso al módulo Administrar: rol desarrollador/admin (siempre),
 * puede_administrar = true o "Administrar" en secciones.
 */
export function puedeAdministrar({ secciones, administrar, rol }: AccesoSecciones): boolean {
  if (esRolTotal(rol) || administrar) return true;
  const admin = MODULOS_APP.find((m) => m.clave === CLAVE_ADMINISTRAR)!;
  return !!secciones && incluye(secciones, admin);
}

/**
 * Módulos visibles para el perfil.
 *  - rol desarrollador/admin: todos, siempre.
 *  - secciones sin configurar (null): los módulos operativos.
 *  - secciones configuradas: solo los indicados ("Todas" = todos los operativos).
 *  - Administrar: solo con puedeAdministrar().
 */
export function modulosPermitidos(acceso: AccesoSecciones): Modulo[] {
  // Paneles propios: respeta sus secciones, pero Administrar siempre queda visible.
  if (esCuentaPanelesPropios(acceso)) {
    const lista = acceso.secciones;
    return MODULOS_APP.filter((m) => m.clave === CLAVE_ADMINISTRAR || !lista || incluye(lista, m));
  }
  if (esRolTotal(acceso.rol)) return [...MODULOS_APP];
  const admin = puedeAdministrar(acceso);
  const lista = acceso.secciones;
  const todas = !lista || lista.some((s) => ['todas', 'todos', 'all'].includes(llave(String(s))));
  return MODULOS_APP.filter((m) =>
    m.clave === CLAVE_ADMINISTRAR ? admin : (todas || incluye(lista!, m))
  );
}

/** Módulo al que pertenece una ruta (o null si no es de un módulo). */
export function moduloDeRuta(ruta: string): Modulo | null {
  return MODULOS_APP.find((m) => ruta === m.ruta || ruta.startsWith(`${m.ruta}/`)) ?? null;
}

/** Ficha 360 y demás rutas fuera de los módulos quedan permitidas a cualquier sesión válida. */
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
