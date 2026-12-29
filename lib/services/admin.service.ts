import 'server-only';

import type { PostgrestError } from '@supabase/supabase-js';
import { crearAdminOperacion } from '@/lib/supabase/operacion';
import { normalizarPerfil } from '@/lib/auth/perfil';
import { CLAVE_ADMINISTRAR, MODULOS_APP, esCuentaPanelesPropios, esDesarrollador, esRolTotal, modulosPermitidos, puedeAdministrar } from '@/lib/auth/modulos';
import { AREA_SIN_ASIGNAR, TODAS_LAS_AREAS, areasIncidenciasPermitidas, normalizarAreasGuardar } from '@/lib/auth/areas';
import { ErrorServicio, TABLAS, verificar } from './base';
import { requerirContexto, type Contexto } from './contexto';
import { CACHE, invalidarCache } from './cache';
import { registrarCambio } from './auditoria.service';
import { resumenCambios } from './auditoria-formato';
import { aEstadoIncidencia, aSituacionIncidencia, aTipoIncidencia } from './catalogos.service';
import {
  CATALOGO_ESTADOS, CATALOGO_SITUACIONES, MINUTOS_SEGUIMIENTO_MAXIMO, SEVERIDADES, type EstadoIncidencia, type SituacionIncidencia,
  type TipoIncidencia
} from './catalogos-reglas';
import { NOMBRE_ROL, ROLES_USUARIO, type RolUsuario } from './admin-reglas';
import { AREAS_TRANSFERENCIA_BASE, mismaArea, unirAreas } from './transferencia-reglas';

/** Mismos valores por defecto que catalogos.service (listarOpciones) si el catálogo está vacío. */
const AREAS_POR_DEFECTO = ['Mantenimiento', 'Operaciones', 'Capacitadores', 'Gestor', 'Seguridad'];

/**
 * Módulo "Administrar": usuarios ("PERFILES" + Supabase Auth), matriz de
 * acceso a paneles y catálogos (tipos de incidencia con su regla de tiempo y
 * estados por tipo).
 *
 * Toda función exige el permiso "administrar" (rol desarrollador/admin,
 * puede_administrar o "Administrar" en secciones) y después escribe con
 * service_role: RLS no permite a los usuarios modificar estas tablas.
 */

export interface UsuarioAdmin {
  id: string;
  nombre: string;
  usuario: string;
  email: string;
  rol: string;
  activo: boolean;
  puedeEditar: boolean;
  puedeAdministrar: boolean;
  /** Valor guardado en "PERFILES".secciones (null = sin configurar). */
  secciones: string[] | null;
  /** Claves de los módulos que ve hoy (MODULOS_APP). */
  modulos: string[];
  /** rol desarrollador/admin: acceso permanente a todo (no se puede restringir ni dar de baja). */
  accesoTotal: boolean;
  /** Cuenta MELORTEGA: elige sus paneles (solo ella misma puede cambiarlos). */
  panelesPropios: boolean;
  /** Áreas visibles en Incidencias ("PERFILES".areas_incidencias); null = todas. */
  areasIncidencias: string[] | null;
}

export interface DatosUsuario {
  nombre: string;
  usuario: string;
  email: string;
  rol: string;
  puedeEditar: boolean;
  /** Obligatoria al crear; opcional al editar (vacía = no cambia). */
  password?: string | null;
  /** Claves de módulos; al crear, null = módulos operativos. */
  modulos?: string[] | null;
}

export interface DatosTipoIncidencia {
  codigo: string;
  descripcion: string;
  critica: boolean;
  severidad: string;
  tiempoSeguimientoMinutos: number;
}

/** Situaciones que se vinculan o quitan de un tipo; `nuevas` = nombres por crear ya vinculados. */
export interface CambiosSituaciones {
  agregar: string[];
  quitar: string[];
  nuevas: string[];
}

/** Modal de alta / edición: el tipo con su área, su regla de transferencia y sus situaciones. */
export interface DatosTipoCompleto extends DatosTipoIncidencia {
  area: string | null;
  transferencia: DatosReglaTransferencia;
  situaciones: CambiosSituaciones;
}

export interface DatosEstadoIncidencia {
  valor: string;
  tipoCodigo: string | null;
  activo: boolean;
  orden: number;
}

export type DatosSituacion = Omit<SituacionIncidencia, 'id'>;

async function contextoAdmin(): Promise<Contexto> {
  return requerirContexto('administrar');
}

function admin() {
  return crearAdminOperacion();
}

/** Columna nueva aún no creada (supabase/administrar_y_reglas_tiempo.sql pendiente). */
function faltaColumna(e: PostgrestError | null, columna: string): boolean {
  return !!e && (e.code === 'PGRST204' || e.code === '42703') && e.message.includes(columna);
}

const MENSAJE_SQL = 'Falta ejecutar supabase/administrar_y_reglas_tiempo.sql en la base de Operación.';

/** La base aún no acepta la regla 0 ("sin tiempo de seguimiento"): falta el SQL actualizado. */
function reglaCeroRechazada(e: PostgrestError | null): boolean {
  return e?.code === '23514' && (e.message ?? '').includes('cat_tipos_incidencia_tiempo_check');
}

export function limpiar(v: unknown, nombre: string, min: number, max: number): string {
  if (typeof v !== 'string') throw new ErrorServicio('DATOS_INVALIDOS', `${nombre} no es válido.`);
  const t = v.trim().replace(/\s+/g, ' ');
  if (t.length < min) throw new ErrorServicio('DATOS_INVALIDOS', `${nombre} es obligatorio.`);
  if (t.length > max) throw new ErrorServicio('DATOS_INVALIDOS', `${nombre} excede ${max} caracteres.`);
  return t;
}

/* ───────────────────────── Usuarios ───────────────────────── */

async function leerPerfiles() {
  const { data, error } = await admin().from(TABLAS.perfiles).select('*').limit(5000);
  verificar({ data, error }, 'Leer usuarios');
  return ((data ?? []) as Record<string, unknown>[]).map(normalizarPerfil);
}

function aUsuarioAdmin(p: ReturnType<typeof normalizarPerfil>): UsuarioAdmin {
  const acceso = {
    secciones: Array.isArray(p.secciones) ? p.secciones : null, administrar: p.puede_administrar === true, rol: p.rol,
    usuario: p.usuario, email: p.email
  };
  return {
    id: p.id,
    nombre: p.nombre ?? '',
    usuario: p.usuario ?? '',
    email: p.email ?? '',
    rol: p.rol ?? '',
    activo: p.activo === true,
    puedeEditar: p.puede_editar === true,
    puedeAdministrar: p.puede_administrar === true,
    secciones: acceso.secciones,
    modulos: modulosPermitidos(acceso).map((m) => m.clave),
    accesoTotal: esRolTotal(p.rol),
    panelesPropios: esCuentaPanelesPropios(p),
    areasIncidencias: areasIncidenciasPermitidas(p.rol, p.areas_incidencias)
  };
}

/**
 * Usuarios registrados en "PERFILES" (sin contraseñas). Las cuentas con rol
 * Desarrollador solo las ve otro Desarrollador: para cualquier otro perfil se
 * excluyen por completo de la respuesta.
 */
export async function listarUsuarios(): Promise<UsuarioAdmin[]> {
  const ctx = await contextoAdmin();
  const veDesarrolladores = esDesarrollador(ctx.sesion.rol);
  return (await leerPerfiles())
    .filter((p) => veDesarrolladores || !esDesarrollador(p.rol))
    .map(aUsuarioAdmin)
    .sort((a, b) => Number(b.activo) - Number(a.activo) || a.nombre.localeCompare(b.nombre, 'es'));
}

function validarUsuario(d: DatosUsuario, nuevo: boolean) {
  const nombre = limpiar(d?.nombre, 'Nombre', 2, 120);
  const usuario = limpiar(d?.usuario, 'Usuario', 2, 32).toUpperCase();
  if (!/^[A-Z0-9._-]+$/.test(usuario)) {
    throw new ErrorServicio('DATOS_INVALIDOS', 'El usuario solo admite letras sin acentos, números, punto, guion y guion bajo.');
  }
  const email = limpiar(d?.email, 'Correo', 5, 160).toLowerCase();
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) throw new ErrorServicio('DATOS_INVALIDOS', 'El correo no es válido.');
  const rol = (ROLES_USUARIO as readonly string[]).includes(d?.rol) ? (d.rol as RolUsuario) : null;
  if (!rol) throw new ErrorServicio('DATOS_INVALIDOS', 'Selecciona un rol válido.');
  const password = typeof d?.password === 'string' ? d.password : '';
  if (nuevo || password) {
    if (password.length < 8 || password.length > 72) {
      throw new ErrorServicio('DATOS_INVALIDOS', 'La contraseña debe tener entre 8 y 72 caracteres.');
    }
  }
  return { nombre, usuario, email, rol, password: password || null, puedeEditar: d?.puedeEditar === true };
}

/** Módulos -> valor de "PERFILES".secciones (nombres visibles) y puede_administrar. */
function seccionesDe(claves: unknown): { secciones: string[]; administrar: boolean } {
  if (!Array.isArray(claves)) throw new ErrorServicio('DATOS_INVALIDOS', 'Módulos no válidos.');
  const set = new Set(claves.filter((c): c is string => typeof c === 'string'));
  const modulos = MODULOS_APP.filter((m) => set.has(m.clave));
  return { secciones: modulos.map((m) => m.nombre), administrar: set.has(CLAVE_ADMINISTRAR) };
}

/**
 * - Rol Desarrollador: solo otro Desarrollador puede verlo, crearlo, asignarlo,
 *   editarlo, cambiar su contraseña o permisos y darlo de baja (403 si no).
 * - Rol Administrador: solo un Desarrollador o Administrador puede otorgarlo o tocarlo.
 */
function exigirRolTotal(ctx: Contexto, rolDestino: string | null | undefined, accion: string) {
  if (esDesarrollador(rolDestino) && !esDesarrollador(ctx.sesion.rol)) {
    throw new ErrorServicio('SIN_PERMISO', 'No tienes permiso para realizar esta operación.');
  }
  if (esRolTotal(rolDestino) && !esRolTotal(ctx.sesion.rol)) {
    throw new ErrorServicio('SIN_PERMISO', `Solo un perfil Desarrollador puede ${accion} un usuario con rol Administrador.`);
  }
}

/** Perfil objetivo; la cuenta Desarrollador es intocable para cualquier otro rol (403). */
async function perfilObjetivo(ctx: Contexto, id: string) {
  const perfiles = await leerPerfiles();
  const actual = perfiles.find((p) => p.id === id);
  if (!actual) throw new ErrorServicio('NO_ENCONTRADO', 'El usuario no existe.');
  if (esDesarrollador(actual.rol) && !esDesarrollador(ctx.sesion.rol)) {
    throw new ErrorServicio('SIN_PERMISO', 'No tienes permiso para realizar esta operación.');
  }
  return { perfiles, actual };
}

function duplicado(perfiles: ReturnType<typeof normalizarPerfil>[], usuario: string, email: string, excepto?: string) {
  const otros = perfiles.filter((p) => p.id !== excepto);
  if (otros.some((p) => p.usuario?.trim().toUpperCase() === usuario)) {
    throw new ErrorServicio('DATOS_INVALIDOS', 'Ese usuario no está disponible. Elige otro.');
  }
  if (otros.some((p) => p.email === email)) throw new ErrorServicio('DATOS_INVALIDOS', 'Ese correo no está disponible. Usa otro.');
}

/**
 * Alta: crea el usuario en Supabase Auth (UID automático, correo confirmado)
 * y su fila en "PERFILES". Si falla el perfil se elimina el usuario de Auth.
 * La contraseña solo se guarda en Auth (cifrada), nunca en "PERFILES".
 */
export async function crearUsuario(d: DatosUsuario): Promise<UsuarioAdmin> {
  const ctx = await contextoAdmin();
  const v = validarUsuario(d, true);
  exigirRolTotal(ctx, v.rol, 'crear');
  duplicado(await leerPerfiles(), v.usuario, v.email);
  const acceso = d.modulos ? seccionesDe(d.modulos) : null;

  const cliente = admin();
  const { data: creado, error: errorAuth } = await cliente.auth.admin.createUser({
    email: v.email,
    password: v.password!,
    email_confirm: true,
    user_metadata: { nombre: v.nombre, usuario: v.usuario }
  });
  if (errorAuth || !creado.user) {
    const msg = errorAuth?.message ?? '';
    if (/already|registered|exists/i.test(msg)) {
      throw new ErrorServicio('DATOS_INVALIDOS', 'Ese correo ya tiene una cuenta de acceso registrada.');
    }
    throw new ErrorServicio('BASE_DE_DATOS', `No se pudo crear la cuenta de acceso: ${msg}`);
  }

  const fila: Record<string, unknown> = {
    id: creado.user.id,
    nombre: v.nombre,
    usuario: v.usuario,
    email: v.email,
    rol: v.rol,
    region: 'Todas',
    regiones: ['Todas'],
    activo: true,
    puede_editar: v.puedeEditar || esRolTotal(v.rol),
    puede_respaldar: esRolTotal(v.rol),
    puede_administrar: esRolTotal(v.rol) || (acceso?.administrar ?? false)
  };
  if (acceso) fila.secciones = acceso.secciones;

  let r = await cliente.from(TABLAS.perfiles).insert(fila);
  if (faltaColumna(r.error, 'secciones')) {
    delete fila.secciones;
    r = await cliente.from(TABLAS.perfiles).insert(fila);
  }
  if (r.error) {
    await cliente.auth.admin.deleteUser(creado.user.id).catch(() => undefined);
    throw new ErrorServicio('BASE_DE_DATOS', `No se pudo registrar el perfil: ${r.error.message}`);
  }

  await registrarCambio('usuario_creado', `Alta del usuario ${v.nombre} (${v.usuario}) con rol ${NOMBRE_ROL[v.rol] ?? v.rol}`, {
    tabla: TABLAS.perfiles, registroId: creado.user.id, afectadoId: creado.user.id,
    datos: { usuario: v.usuario, email: v.email, rol: v.rol }
  });
  invalidarCache(CACHE.operacion);
  return aUsuarioAdmin(normalizarPerfil(fila));
}

/** Edita datos y rol (y, si se indica, la contraseña). Sincroniza el correo en Auth. */
export async function editarUsuario(id: string, d: DatosUsuario): Promise<void> {
  const ctx = await contextoAdmin();
  const { perfiles, actual } = await perfilObjetivo(ctx, id);
  const v = validarUsuario(d, false);
  exigirRolTotal(ctx, actual.rol, 'editar');
  exigirRolTotal(ctx, v.rol, 'asignar el rol a');
  if (id === ctx.sesion.usuarioId && esRolTotal(actual.rol) && !esRolTotal(v.rol)) {
    throw new ErrorServicio('DATOS_INVALIDOS', 'No puedes quitarte a ti mismo el rol Desarrollador.');
  }
  duplicado(perfiles, v.usuario, v.email, id);

  const cliente = admin();
  const cambiosAuth: { email?: string; email_confirm?: boolean; password?: string } = {};
  if (v.email !== actual.email) Object.assign(cambiosAuth, { email: v.email, email_confirm: true });
  if (v.password) cambiosAuth.password = v.password;
  if (Object.keys(cambiosAuth).length) {
    const { error } = await cliente.auth.admin.updateUserById(id, cambiosAuth);
    if (error) throw new ErrorServicio('BASE_DE_DATOS', `No se pudo actualizar la cuenta de acceso: ${error.message}`);
  }

  const total = esRolTotal(v.rol);
  const cambios: Record<string, unknown> = {
    nombre: v.nombre, usuario: v.usuario, email: v.email, rol: v.rol, puede_editar: v.puedeEditar || total
  };
  if (total) Object.assign(cambios, { puede_respaldar: true, puede_administrar: true });
  else if (esRolTotal(actual.rol)) {
    // Deja de ser rol total: pierde también los permisos que ese rol le había otorgado.
    Object.assign(cambios, { puede_respaldar: false, puede_administrar: false });
    if (Array.isArray(actual.secciones)) {
      cambios.secciones = actual.secciones.filter((s) => !puedeAdministrar({ secciones: [s], administrar: false }));
    }
  }
  verificar(await cliente.from(TABLAS.perfiles).update(cambios).eq('id', id), 'Actualizar usuario');

  const antes = Object.fromEntries(Object.keys(cambios).map((k) => [k, (actual as Record<string, unknown>)[k] ?? null]));
  const legible = (o: Record<string, unknown>) => ({ ...o, rol: NOMBRE_ROL[String(o.rol ?? '').toLowerCase()] ?? o.rol });
  const resumen = [resumenCambios(legible(antes), legible(cambios)), v.password ? 'contraseña actualizada' : ''].filter(Boolean).join('; ');
  await registrarCambio('usuario_editado', `Edición del usuario ${v.nombre} (${v.usuario})${resumen ? ` — ${resumen}` : ' — sin cambios de valor'}`, {
    tabla: TABLAS.perfiles, registroId: id, afectadoId: id, antes,
    datos: { ...cambios, contrasena_cambiada: Boolean(v.password) }
  });
  invalidarCache(CACHE.operacion);
}

/**
 * Baja / reactivación: cambia "PERFILES".activo (no borra el usuario ni su
 * historial) y bloquea o desbloquea su cuenta de Auth.
 */
export async function cambiarEstatusUsuario(id: string, activo: boolean): Promise<void> {
  const ctx = await contextoAdmin();
  const { actual } = await perfilObjetivo(ctx, id);
  if (!activo) {
    if (id === ctx.sesion.usuarioId) throw new ErrorServicio('DATOS_INVALIDOS', 'No puedes darte de baja a ti mismo.');
    if (esRolTotal(actual.rol)) {
      throw new ErrorServicio('DATOS_INVALIDOS', 'El rol Desarrollador / Administrador tiene acceso permanente: no se puede dar de baja.');
    }
  }
  exigirRolTotal(ctx, actual.rol, activo ? 'reactivar' : 'dar de baja');

  const cliente = admin();
  verificar(await cliente.from(TABLAS.perfiles).update({ activo }).eq('id', id), 'Cambiar estatus del usuario');
  // Bloqueo en Auth: impide renovar sesiones abiertas. ~100 años = indefinido.
  const { error } = await cliente.auth.admin.updateUserById(id, { ban_duration: activo ? 'none' : '876000h' });
  if (error) console.error('[admin] No se pudo actualizar el bloqueo en Auth:', error.message);

  const quien = actual.nombre ? `${actual.nombre}${actual.usuario ? ` (${actual.usuario})` : ''}` : (actual.usuario ?? id);
  await registrarCambio(activo ? 'usuario_reactivado' : 'usuario_baja',
    activo ? `Reactivación del usuario ${quien}` : `Baja del usuario ${quien}: ya no puede iniciar sesión`,
    { tabla: TABLAS.perfiles, registroId: id, afectadoId: id, datos: { usuario: actual.usuario, activo } });
  invalidarCache(CACHE.operacion);
}

/** Matriz de acceso: guarda los módulos visibles en "PERFILES".secciones. */
export async function guardarSecciones(id: string, modulos: string[]): Promise<void> {
  const ctx = await contextoAdmin();
  const { actual } = await perfilObjetivo(ctx, id);
  const propios = esCuentaPanelesPropios(actual);
  // Los paneles de MELORTEGA solo los cambia su propia sesión (403 para cualquier otro, admin incluido).
  if (propios && (id !== ctx.sesion.usuarioId || !esCuentaPanelesPropios(ctx.sesion))) {
    throw new ErrorServicio('SIN_PERMISO', 'Solo la propia cuenta puede cambiar sus paneles visibles.');
  }
  if (esRolTotal(actual.rol) && !propios) {
    throw new ErrorServicio('DATOS_INVALIDOS', 'El rol Desarrollador / Administrador ve todos los módulos siempre.');
  }
  // Administrar queda siempre encendido para la cuenta de paneles propios.
  const { secciones, administrar } = seccionesDe(propios ? [...modulos, CLAVE_ADMINISTRAR] : modulos);
  if (id === ctx.sesion.usuarioId && !administrar) {
    throw new ErrorServicio('DATOS_INVALIDOS', 'No puedes quitarte a ti mismo el acceso a Administrar.');
  }

  const r = await admin().from(TABLAS.perfiles)
    .update({ secciones, puede_administrar: administrar })
    .eq('id', id);
  if (faltaColumna(r.error, 'secciones')) throw new ErrorServicio('DATOS_INVALIDOS', MENSAJE_SQL);
  verificar(r, 'Guardar acceso a paneles');

  const previas = Array.isArray(actual.secciones) ? actual.secciones.map(String) : null;
  const agregados = previas ? secciones.filter((x) => !previas.includes(x)) : [];
  const quitados = previas ? previas.filter((x) => !secciones.includes(x)) : [];
  const detalle = previas
    ? [agregados.length && `agregó ${agregados.join(', ')}`, quitados.length && `quitó ${quitados.join(', ')}`].filter(Boolean).join('; ') || 'sin cambios'
    : `paneles: ${secciones.join(', ') || 'ninguno'}`;
  await registrarCambio('permisos', `Acceso a paneles de ${actual.nombre || actual.usuario || id}${actual.usuario ? ` (${actual.usuario})` : ''} — ${detalle}`, {
    tabla: TABLAS.perfiles, registroId: id, afectadoId: id, antes: { secciones: previas }, datos: { usuario: actual.usuario, secciones }
  });
  invalidarCache(CACHE.operacion);
}

const MENSAJE_SQL_AREAS = 'Falta ejecutar supabase/perfiles_areas_incidencias.sql en la base de Operación.';

/** Opciones de "Áreas visibles en Incidencias": áreas configuradas + "Sin asignar". */
export async function listarAreasAcceso(): Promise<string[]> {
  return unirAreas(await listarAreasTransferencia(), [AREA_SIN_ASIGNAR]);
}

/**
 * Matriz de acceso: áreas visibles en Incidencias ("PERFILES".areas_incidencias).
 * ['Todas'] = todas las áreas. El rol Desarrollador / Administrador ve siempre todas.
 */
export async function guardarAreasIncidencias(id: string, areas: string[]): Promise<void> {
  const ctx = await contextoAdmin();
  const { actual } = await perfilObjetivo(ctx, id);
  if (esRolTotal(actual.rol)) {
    throw new ErrorServicio('DATOS_INVALIDOS', 'El rol Desarrollador / Administrador ve todas las áreas siempre.');
  }
  const lista = normalizarAreasGuardar(areas);
  const validas = await listarAreasAcceso();
  if (lista[0] !== TODAS_LAS_AREAS && lista.some((a) => !validas.some((v) => mismaArea(v, a)))) {
    throw new ErrorServicio('DATOS_INVALIDOS', 'Alguna de las áreas seleccionadas no existe.');
  }

  const r = await admin().from(TABLAS.perfiles).update({ areas_incidencias: lista }).eq('id', id);
  if (faltaColumna(r.error, 'areas_incidencias')) throw new ErrorServicio('DATOS_INVALIDOS', MENSAJE_SQL_AREAS);
  verificar(r, 'Guardar áreas visibles en Incidencias');

  const previas = areasIncidenciasPermitidas(actual.rol, actual.areas_incidencias);
  await registrarCambio('permisos',
    `Áreas visibles en Incidencias de ${actual.nombre || actual.usuario || id}${actual.usuario ? ` (${actual.usuario})` : ''} — ${lista.join(', ')}`, {
      tabla: TABLAS.perfiles, registroId: id, afectadoId: id,
      antes: { areas_incidencias: previas ?? [TODAS_LAS_AREAS] }, datos: { usuario: actual.usuario, areas_incidencias: lista }
    });
  invalidarCache(CACHE.operacion);
}

/* ───────────────────── Tipos de incidencia ───────────────────── */

function validarTipo(d: DatosTipoIncidencia) {
  const codigo = limpiar(d?.codigo, 'Código', 2, 40).toLowerCase();
  if (!/^[a-z0-9_]+$/.test(codigo)) {
    throw new ErrorServicio('DATOS_INVALIDOS', 'El código solo admite minúsculas sin acentos, números y guion bajo.');
  }
  const descripcion = limpiar(d?.descripcion, 'Descripción', 2, 120);
  const severidad = (SEVERIDADES as readonly string[]).includes(d?.severidad) ? d.severidad : null;
  if (!severidad) throw new ErrorServicio('DATOS_INVALIDOS', 'Selecciona una severidad válida.');
  const minutos = Math.round(Number(d?.tiempoSeguimientoMinutos));
  // 0 = sin tiempo de seguimiento (solo registro informativo).
  if (!Number.isFinite(minutos) || (minutos !== 0 && (minutos < 1 || minutos > MINUTOS_SEGUIMIENTO_MAXIMO))) {
    throw new ErrorServicio('DATOS_INVALIDOS', `La regla de tiempo debe estar entre 1 minuto y ${MINUTOS_SEGUIMIENTO_MAXIMO / 1440} días, o marcarse sin seguimiento.`);
  }
  return {
    codigo,
    fila: { descripcion, critica: d?.critica === true, severidad, tiempo_seguimiento_minutos: minutos }
  };
}

async function leerTipos(): Promise<TipoIncidencia[]> {
  const { data, error } = await admin().from(TABLAS.catTiposIncidencia).select('*');
  verificar({ data, error }, 'Leer tipos de incidencia');
  return ((data ?? []) as Record<string, unknown>[]).map(aTipoIncidencia);
}

/** El tipo ya quedó guardado: si fallan sus situaciones se avisa sin perder lo demás. */
async function situacionesDelFormulario(codigo: string, d: CambiosSituaciones) {
  try {
    await cambiarSituacionesTipo(codigo, d);
  } catch (e) {
    invalidarCache(CACHE.operacion);
    if (!(e instanceof ErrorServicio)) throw e;
    throw new ErrorServicio(e.codigo, `El tipo se guardó, pero no todas sus situaciones: ${e.message} Revísalas desde la tabla.`, e.detalle);
  }
}

export async function crearTipoIncidencia(d: DatosTipoCompleto): Promise<void> {
  await contextoAdmin();
  const { codigo, fila } = validarTipo(d);
  const opcionales = { area: await validarArea(d.area, 'un área'), ...(await validarRegla(d.transferencia)) };
  validarCambiosSituaciones(d.situaciones);
  const tipos = await leerTipos();
  if (tipos.some((t) => t.codigo.toLowerCase() === codigo)) throw new ErrorServicio('DATOS_INVALIDOS', `El código ${codigo} ya existe.`);
  if (tipos.some((t) => t.descripcion.trim().toLowerCase() === fila.descripcion.toLowerCase())) {
    throw new ErrorServicio('DATOS_INVALIDOS', `Ya existe el tipo "${fila.descripcion}".`);
  }
  const extra = columnasCambiadas(SIN_OPCIONALES, opcionales);
  const r = await admin().from(TABLAS.catTiposIncidencia).insert({ codigo, ...fila, ...extra });
  verificarSqlTipos(r.error);
  verificar(r, 'Registrar tipo de incidencia');
  await registrarCambio('tipo_creado', `Nuevo tipo de incidencia “${fila.descripcion}” · ${textoRegla(fila.tiempo_seguimiento_minutos)}${fila.critica ? ' · crítica' : ''}`, {
    tabla: TABLAS.catTiposIncidencia, registroId: codigo, datos: { codigo, ...fila, ...extra }
  });
  await situacionesDelFormulario(codigo, d.situaciones);
  invalidarCache(CACHE.operacion);
}

/** El código es la llave del tipo y no cambia; se edita todo lo demás. */
export async function editarTipoIncidencia(codigo: string, d: Omit<DatosTipoCompleto, 'codigo'>): Promise<void> {
  await contextoAdmin();
  const { fila } = validarTipo({ ...d, codigo });
  const opcionales = { area: await validarArea(d.area, 'un área'), ...(await validarRegla(d.transferencia)) };
  validarCambiosSituaciones(d.situaciones);
  const tipos = await leerTipos();
  const previo = tipos.find((t) => t.codigo === codigo);
  if (!previo) throw new ErrorServicio('NO_ENCONTRADO', 'El tipo de incidencia no existe.');
  if (tipos.some((t) => t.codigo !== codigo && t.descripcion.trim().toLowerCase() === fila.descripcion.toLowerCase())) {
    throw new ErrorServicio('DATOS_INVALIDOS', `Ya existe el tipo "${fila.descripcion}".`);
  }
  const extra = columnasCambiadas(previo, opcionales);
  const r = await admin().from(TABLAS.catTiposIncidencia).update({ ...fila, ...extra }).eq('codigo', codigo);
  verificarSqlTipos(r.error);
  verificar(r, 'Actualizar tipo de incidencia');
  const cambios = resumenCambios({
    descripcion: previo.descripcion, critica: previo.critica, severidad: previo.severidad,
    tiempo_seguimiento_minutos: textoRegla(previo.tiempoSeguimientoMinutos), area: previo.area ?? '—', ...reglaLegible(previo)
  }, {
    ...fila, tiempo_seguimiento_minutos: textoRegla(fila.tiempo_seguimiento_minutos), area: opcionales.area ?? '—', ...reglaLegible(opcionales)
  }, 9);
  await registrarCambio('tipo_editado', `Edición del tipo de incidencia “${fila.descripcion}”${cambios ? ` — ${cambios}` : ' — sin cambios de valor'}`, {
    tabla: TABLAS.catTiposIncidencia, registroId: codigo, datos: { codigo, ...fila, ...extra }
  });

  // Pasa a "solo registro": las incidencias abiertas de este tipo dejan de tener hora límite.
  if (fila.tiempo_seguimiento_minutos === 0) {
    const nombres = [...new Set([codigo, fila.descripcion, previo.descripcion])];
    let consulta = admin().from(TABLAS.incidencias).update({ proximo_seguimiento: null })
      .eq('estatus', 'abierta').in('INCIDENCIA', nombres);
    // Las situaciones con regla propia conservan su hora límite.
    const conRegla = (await leerSituaciones()).filter((s) => s.tiempoSeguimientoMinutos !== null);
    if (conRegla.length) {
      consulta = consulta.or(`situacion.is.null,situacion.not.in.(${conRegla.map((s) => `"${s.valor.replace(/[\\"]/g, '\\$&')}"`).join(',')})`);
    }
    const limpieza = await consulta;
    if (limpieza.error) console.error('[admin] Quitar hora límite de incidencias solo registro:', limpieza.error.message);
  }
  await situacionesDelFormulario(codigo, d.situaciones);
  invalidarCache(CACHE.operacion);
}

/** Elimina el tipo del catálogo y sus estados propios. Las incidencias registradas conservan su tipo. */
export async function eliminarTipoIncidencia(codigo: string): Promise<void> {
  await contextoAdmin();
  const cliente = admin();
  const previo = (await leerTipos()).find((t) => t.codigo === codigo);
  verificar(await cliente.from(TABLAS.catTiposIncidencia).delete().eq('codigo', codigo), 'Eliminar tipo de incidencia');
  await registrarCambio('tipo_eliminado', `Se eliminó el tipo de incidencia “${previo?.descripcion ?? codigo}” y sus estados propios`, {
    tabla: TABLAS.catTiposIncidencia, registroId: codigo
  });
  const r = await cliente.from(TABLAS.catOpciones).delete().eq('catalogo', CATALOGO_ESTADOS).eq('tipo_codigo', codigo);
  if (r.error && !faltaColumna(r.error, 'tipo_codigo')) console.error('[admin] Estados del tipo:', r.error.message);
  invalidarCache(CACHE.operacion);
}

/* ───────────────────── Reglas de transferencia ───────────────────── */

export interface DatosReglaTransferencia {
  transferenciaAutomatica: boolean;
  /** Área destino (INCIDENCIAS.area_escalamiento). Obligatoria si la regla está activa. */
  areaDestino: string | null;
  /** Meta informativa de atención del área, en minutos (null = sin meta). */
  metaMinutos: number | null;
  /** Tiempo objetivo del área para resolver, en minutos (null = sin meta). */
  metaResolucionMinutos: number | null;
}

const MENSAJE_SQL_TRANSFERENCIA = 'Falta ejecutar supabase/reglas_transferencia.sql en la base de Operación.';

/** Áreas válidas: catálogo areas_escalamiento + áreas base (SIS, SODISA, Tráfico…). */
export async function listarAreasTransferencia(): Promise<string[]> {
  await contextoAdmin();
  const { data } = await admin().from(TABLAS.catOpciones).select('*').eq('catalogo', 'areas_escalamiento');
  const configuradas = ((data ?? []) as Record<string, unknown>[])
    .filter((f) => f.activo !== false).map((f) => String(f.valor ?? ''));
  const enReglas = (await leerTipos()).flatMap((t) => [t.areaTransferenciaAuto, t.area]);
  return unirAreas(AREAS_TRANSFERENCIA_BASE, configuradas, enReglas, AREAS_POR_DEFECTO);
}

/** Tipos de incidencia con su regla de transferencia (pestaña Tipos de incidencia y reglas). */
export async function listarReglasTransferencia(): Promise<TipoIncidencia[]> {
  await contextoAdmin();
  return (await leerTipos()).sort((a, b) => a.descripcion.localeCompare(b.descripcion, 'es'));
}

function validarMeta(v: unknown, nombre: string): number | null {
  if (v === null || v === undefined || String(v) === '') return null;
  const m = Math.round(Number(v));
  if (!Number.isFinite(m) || m < 1 || m > MINUTOS_SEGUIMIENTO_MAXIMO) {
    throw new ErrorServicio('DATOS_INVALIDOS', `La meta de ${nombre} debe estar entre 1 minuto y ${MINUTOS_SEGUIMIENTO_MAXIMO / 1440} días.`);
  }
  return m;
}

/** Área de la lista (null = sin área). `nombre`: "un área" / "un área destino". */
async function validarArea(v: unknown, nombre: string): Promise<string | null> {
  const texto = typeof v === 'string' ? v.trim().replace(/\s+/g, ' ') : '';
  if (!texto) return null;
  const area = (await listarAreasTransferencia()).find((a) => mismaArea(a, texto));
  if (!area) throw new ErrorServicio('DATOS_INVALIDOS', `Selecciona ${nombre} de la lista.`);
  return area;
}

type ReglaTransferencia = Pick<TipoIncidencia,
  'transferenciaAutomatica' | 'areaTransferenciaAuto' | 'metaRespuestaAreaMinutos' | 'metaResolucionAreaMinutos'>;

async function validarRegla(d: DatosReglaTransferencia): Promise<ReglaTransferencia> {
  const activa = d?.transferenciaAutomatica === true;
  const area = await validarArea(d?.areaDestino, 'un área destino');
  if (activa && !area) throw new ErrorServicio('DATOS_INVALIDOS', 'Para activar la transferencia automática elige el área destino.');
  return {
    transferenciaAutomatica: activa,
    areaTransferenciaAuto: area,
    metaRespuestaAreaMinutos: validarMeta(d?.metaMinutos, 'respuesta'),
    metaResolucionAreaMinutos: validarMeta(d?.metaResolucionMinutos, 'resolución')
  };
}

const COLUMNAS_OPCIONALES = {
  area: 'area',
  transferenciaAutomatica: 'transferencia_automatica',
  areaTransferenciaAuto: 'area_transferencia_auto',
  metaRespuestaAreaMinutos: 'meta_respuesta_area_minutos',
  metaResolucionAreaMinutos: 'meta_resolucion_area_minutos'
} as const;
type CamposOpcionales = Pick<TipoIncidencia, keyof typeof COLUMNAS_OPCIONALES>;
const SIN_OPCIONALES: CamposOpcionales = {
  area: null, transferenciaAutomatica: false, areaTransferenciaAuto: null, metaRespuestaAreaMinutos: null, metaResolucionAreaMinutos: null
};

/** Solo las columnas que cambian: lo demás se guarda aunque falte ejecutar el SQL de alguna. */
function columnasCambiadas(previo: CamposOpcionales, nuevo: Partial<CamposOpcionales>): Record<string, unknown> {
  return Object.fromEntries((Object.keys(nuevo) as (keyof CamposOpcionales)[])
    .filter((k) => nuevo[k] !== previo[k]).map((k) => [COLUMNAS_OPCIONALES[k], nuevo[k]]));
}

function verificarSqlTipos(e: PostgrestError | null) {
  if (faltaColumna(e, 'tiempo_seguimiento_minutos') || reglaCeroRechazada(e)) throw new ErrorServicio('DATOS_INVALIDOS', MENSAJE_SQL);
  if (faltaColumna(e, 'meta_resolucion_area_minutos')) {
    throw new ErrorServicio('DATOS_INVALIDOS', 'Falta ejecutar supabase/tiempos_area.sql en la base de Operación.');
  }
  if (['transferencia_automatica', 'area_transferencia_auto', 'meta_respuesta_area_minutos'].some((c) => faltaColumna(e, c))) {
    throw new ErrorServicio('DATOS_INVALIDOS', MENSAJE_SQL_TRANSFERENCIA);
  }
  if (faltaColumna(e, "'area'")) {
    throw new ErrorServicio('DATOS_INVALIDOS', 'Falta ejecutar supabase/area_tipo_incidencia.sql en la base de Operación.');
  }
}

const reglaLegible = (t: ReglaTransferencia) => ({
  transferencia_automatica: t.transferenciaAutomatica ? 'activa' : 'inactiva',
  area_destino: t.areaTransferenciaAuto ?? '—',
  meta_de_respuesta: t.metaRespuestaAreaMinutos ? textoRegla(t.metaRespuestaAreaMinutos) : 'sin meta',
  meta_de_resolucion: t.metaResolucionAreaMinutos ? textoRegla(t.metaResolucionAreaMinutos) : 'sin meta'
});

async function tipoPrevio(codigo: string): Promise<TipoIncidencia> {
  const previo = (await leerTipos()).find((t) => t.codigo === codigo);
  if (!previo) throw new ErrorServicio('NO_ENCONTRADO', 'El tipo de incidencia no existe.');
  return previo;
}

export async function guardarReglaTransferencia(codigo: string, d: DatosReglaTransferencia): Promise<void> {
  await contextoAdmin();
  const regla = await validarRegla(d);
  const previo = await tipoPrevio(codigo);
  const fila = columnasCambiadas(previo, regla);
  if (!Object.keys(fila).length) return;
  const r = await admin().from(TABLAS.catTiposIncidencia).update(fila).eq('codigo', codigo);
  verificarSqlTipos(r.error);
  verificar(r, 'Guardar regla de transferencia');
  await registrarCambio('regla_transferencia',
    `Regla de transferencia de “${previo.descripcion}” — ${resumenCambios(reglaLegible(previo), reglaLegible(regla))}`,
    { tabla: TABLAS.catTiposIncidencia, registroId: codigo, datos: { codigo, ...fila } });
  invalidarCache(CACHE.operacion);
}

/** Cambia solo el área a la que pertenece el tipo (selector de la tabla). */
export async function guardarAreaTipo(codigo: string, valor: string | null): Promise<void> {
  await contextoAdmin();
  const area = await validarArea(valor, 'un área');
  const previo = await tipoPrevio(codigo);
  if (area === previo.area) return;
  const r = await admin().from(TABLAS.catTiposIncidencia).update({ area }).eq('codigo', codigo);
  verificarSqlTipos(r.error);
  verificar(r, 'Guardar área del tipo de incidencia');
  await registrarCambio('tipo_editado',
    `Edición del tipo de incidencia “${previo.descripcion}” — ${resumenCambios({ area: previo.area ?? '—' }, { area: area ?? '—' })}`,
    { tabla: TABLAS.catTiposIncidencia, registroId: codigo, datos: { codigo, area } });
  invalidarCache(CACHE.operacion);
}

/** "30 min", "2 h", "1 día" o "sin seguimiento". */
function textoRegla(minutos: number): string {
  if (!minutos) return 'sin seguimiento';
  if (minutos % 1440 === 0) return `${minutos / 1440} día${minutos === 1440 ? '' : 's'}`;
  if (minutos % 60 === 0) return `${minutos / 60} h`;
  return `${minutos} min`;
}

/** Nombre visible de un tipo para el Historial ("estados generales" si no tiene tipo). */
async function nombreTipo(codigo: string | null | undefined): Promise<string> {
  if (!codigo) return 'todos los tipos';
  return (await leerTipos()).find((t) => t.codigo === codigo)?.descripcion ?? codigo;
}

/* ───────────────────── Estados por tipo ───────────────────── */

async function leerEstados(): Promise<EstadoIncidencia[]> {
  const { data, error } = await admin().from(TABLAS.catOpciones).select('*').eq('catalogo', CATALOGO_ESTADOS);
  verificar({ data, error }, 'Leer estados');
  return ((data ?? []) as Record<string, unknown>[]).map(aEstadoIncidencia);
}

async function validarEstado(d: DatosEstadoIncidencia, excepto?: string) {
  const valor = limpiar(d?.valor, 'Estado', 2, 80);
  const tipoCodigo = typeof d?.tipoCodigo === 'string' && d.tipoCodigo.trim() ? d.tipoCodigo.trim() : null;
  if (tipoCodigo && !(await leerTipos()).some((t) => t.codigo === tipoCodigo)) {
    throw new ErrorServicio('DATOS_INVALIDOS', 'El tipo de incidencia no existe.');
  }
  const orden = Math.round(Number(d?.orden ?? 0));
  if (!Number.isFinite(orden) || orden < 0 || orden > 999) throw new ErrorServicio('DATOS_INVALIDOS', 'El orden debe estar entre 0 y 999.');
  const estados = await leerEstados();
  if (estados.some((e) => e.id !== excepto && e.tipoCodigo === tipoCodigo && e.valor.toLowerCase() === valor.toLowerCase())) {
    throw new ErrorServicio('DATOS_INVALIDOS', `El estado "${valor}" ya existe para ese tipo.`);
  }
  return { valor, tipo_codigo: tipoCodigo, activo: d?.activo !== false, orden };
}

export async function crearEstadoIncidencia(d: DatosEstadoIncidencia): Promise<void> {
  await contextoAdmin();
  const fila = await validarEstado(d);
  const r = await admin().from(TABLAS.catOpciones).insert({ catalogo: CATALOGO_ESTADOS, ...fila });
  if (faltaColumna(r.error, 'tipo_codigo') || faltaColumna(r.error, 'activo') || faltaColumna(r.error, 'orden')) {
    throw new ErrorServicio('DATOS_INVALIDOS', MENSAJE_SQL);
  }
  verificar(r, 'Registrar estado');
  await registrarCambio('estado_creado', `Nuevo estado “${fila.valor}” para ${await nombreTipo(fila.tipo_codigo)}${fila.activo ? '' : ' (inactivo)'}`, {
    tabla: TABLAS.catOpciones, datos: fila
  });
  invalidarCache(CACHE.operacion);
}

export async function editarEstadoIncidencia(id: string, d: DatosEstadoIncidencia): Promise<void> {
  await contextoAdmin();
  const fila = await validarEstado(d, id);
  const previo = (await leerEstados()).find((e) => e.id === id);
  const r = await admin().from(TABLAS.catOpciones).update(fila).eq('id', id).eq('catalogo', CATALOGO_ESTADOS).select('id');
  if (faltaColumna(r.error, 'tipo_codigo') || faltaColumna(r.error, 'activo') || faltaColumna(r.error, 'orden')) {
    throw new ErrorServicio('DATOS_INVALIDOS', MENSAJE_SQL);
  }
  if (!verificar(r, 'Actualizar estado')?.length) throw new ErrorServicio('NO_ENCONTRADO', 'El estado no existe.');
  const antes = previo
    ? { valor: previo.valor, tipo_codigo: await nombreTipo(previo.tipoCodigo), activo: previo.activo, orden: previo.orden }
    : null;
  const cambios = resumenCambios(antes, { ...fila, tipo_codigo: await nombreTipo(fila.tipo_codigo) });
  await registrarCambio('estado_editado', `Edición del estado “${fila.valor}”${cambios ? ` — ${cambios}` : ' — sin cambios de valor'}`, {
    tabla: TABLAS.catOpciones, registroId: id, datos: fila
  });
  invalidarCache(CACHE.operacion);
}

export async function eliminarEstadoIncidencia(id: string): Promise<void> {
  await contextoAdmin();
  const previo = (await leerEstados()).find((e) => e.id === id);
  verificar(
    await admin().from(TABLAS.catOpciones).delete().eq('id', id).eq('catalogo', CATALOGO_ESTADOS),
    'Eliminar estado'
  );
  await registrarCambio('estado_eliminado',
    `Se eliminó el estado “${previo?.valor ?? id}”${previo ? ` de ${await nombreTipo(previo.tipoCodigo)}` : ''}`,
    { tabla: TABLAS.catOpciones, registroId: id });
  invalidarCache(CACHE.operacion);
}

/* ───────────────────── Situaciones de incidencia ───────────────────── */

const MENSAJE_SQL_SITUACIONES = 'Falta ejecutar (o volver a ejecutar) supabase/situaciones_incidencia.sql en la base de Operación.';

/** Columna nueva ausente o catálogo aún no permitido por cat_opciones_catalogo_check. */
function verificarSqlSituaciones(e: PostgrestError | null) {
  if (faltaColumna(e, 'tipos_codigos') || faltaColumna(e, 'tiempo_seguimiento_minutos') || (e?.code === '23514' && e.message.includes('cat_opciones_catalogo_check'))) {
    throw new ErrorServicio('DATOS_INVALIDOS', MENSAJE_SQL_SITUACIONES);
  }
}

async function leerSituaciones(): Promise<SituacionIncidencia[]> {
  const { data, error } = await admin().from(TABLAS.catOpciones).select('*').eq('catalogo', CATALOGO_SITUACIONES);
  verificar({ data, error }, 'Leer situaciones');
  return ((data ?? []) as Record<string, unknown>[]).map(aSituacionIncidencia);
}

/** Valida contra la base y devuelve la fila junto con su descripción para el Historial. */
async function prepararSituacion(d: DatosSituacion, excepto?: string) {
  const valor = limpiar(d?.valor, 'Situación', 2, 80);
  const orden = Math.round(Number(d?.orden ?? 0));
  if (!Number.isFinite(orden) || orden < 0 || orden > 999) throw new ErrorServicio('DATOS_INVALIDOS', 'El orden debe estar entre 0 y 999.');
  const minutos = d?.tiempoSeguimientoMinutos == null ? null : Math.round(Number(d.tiempoSeguimientoMinutos));
  if (minutos !== null && !(minutos >= 1 && minutos <= MINUTOS_SEGUIMIENTO_MAXIMO)) {
    throw new ErrorServicio('DATOS_INVALIDOS', `La regla de tiempo debe estar entre 1 minuto y ${MINUTOS_SEGUIMIENTO_MAXIMO / 1440} días, o quedar vacía para usar la del tipo.`);
  }
  const [tipos, situaciones] = await Promise.all([leerTipos(), leerSituaciones()]);
  if (situaciones.some((s) => s.id !== excepto && s.valor.toLowerCase() === valor.toLowerCase())) {
    throw new ErrorServicio('DATOS_INVALIDOS', `La situación "${valor}" ya existe. Edítala para agregarle más tipos.`);
  }
  // Se descartan los códigos de tipos ya eliminados del catálogo.
  const elegidos = tipos.filter((t) => Array.isArray(d?.tiposCodigos) && d.tiposCodigos.includes(t.codigo));
  const activo = d?.activo !== false;
  if (activo && !elegidos.length) throw new ErrorServicio('DATOS_INVALIDOS', 'Selecciona al menos un tipo de incidencia.');
  const previa = situaciones.find((s) => s.id === excepto) ?? null;
  const legible = (s: Omit<SituacionIncidencia, 'id'>) => ({
    situacion: s.valor, activo: s.activo, orden: s.orden,
    tiempo_seguimiento_minutos: s.tiempoSeguimientoMinutos === null ? 'la del tipo' : textoRegla(s.tiempoSeguimientoMinutos),
    tipos_codigos: tipos.filter((t) => s.tiposCodigos.includes(t.codigo)).map((t) => t.descripcion)
  });
  const tiposCodigos = elegidos.map((t) => t.codigo);
  return {
    fila: {
      valor, tipos_codigos: tiposCodigos, activo, orden,
      // Sin regla antes ni ahora no se envía: la columna puede faltar hasta reejecutar el SQL.
      ...(minutos !== null || previa?.tiempoSeguimientoMinutos != null ? { tiempo_seguimiento_minutos: minutos } : {})
    },
    datos: legible({ valor, tiposCodigos, activo, orden, tiempoSeguimientoMinutos: minutos }),
    antes: previa && legible(previa)
  };
}

export async function crearSituacion(d: DatosSituacion): Promise<void> {
  await contextoAdmin();
  const { fila, datos } = await prepararSituacion(d);
  const r = await admin().from(TABLAS.catOpciones).insert({ catalogo: CATALOGO_SITUACIONES, ...fila });
  verificarSqlSituaciones(r.error);
  verificar(r, 'Registrar situación');
  await registrarCambio('situacion_creada',
    `Nueva situación “${fila.valor}” para ${datos.tipos_codigos.join(', ') || 'ningún tipo'}${fila.activo ? '' : ' (inactiva)'}`,
    { tabla: TABLAS.catOpciones, datos });
  invalidarCache(CACHE.operacion);
}

function validarCambiosSituaciones(d: CambiosSituaciones): CambiosSituaciones {
  const ids = (v: unknown) => (Array.isArray(v) ? v.map(String) : []);
  const nuevas = ids(d?.nuevas).map((v) => limpiar(v, 'Situación', 2, 80));
  return { agregar: ids(d?.agregar), quitar: ids(d?.quitar), nuevas };
}

/** Agrega o quita el tipo en cada situación sin tocar sus demás tipos ni su regla; crea las nuevas ya vinculadas. */
export async function cambiarSituacionesTipo(codigo: string, d: CambiosSituaciones): Promise<void> {
  await contextoAdmin();
  const { agregar, quitar, nuevas } = validarCambiosSituaciones(d);
  if (!agregar.length && !quitar.length && !nuevas.length) return;
  const { descripcion } = await tipoPrevio(codigo);
  for (const s of await leerSituaciones()) {
    const vincular = agregar.includes(s.id);
    if ((!vincular && !quitar.includes(s.id)) || vincular === s.tiposCodigos.includes(codigo)) continue;
    const tipos_codigos = vincular ? [...s.tiposCodigos, codigo] : s.tiposCodigos.filter((c) => c !== codigo);
    const r = await admin().from(TABLAS.catOpciones).update({ tipos_codigos }).eq('id', s.id).eq('catalogo', CATALOGO_SITUACIONES);
    verificarSqlSituaciones(r.error);
    verificar(r, 'Actualizar situación');
    await registrarCambio('situacion_editada', `Situación “${s.valor}” ${vincular ? 'agregada a' : 'quitada de'} “${descripcion}”`, {
      tabla: TABLAS.catOpciones, registroId: s.id, antes: { tipos_codigos: s.tiposCodigos }, datos: { tipos_codigos }
    });
  }
  for (const valor of nuevas) {
    const orden = Math.min(999, Math.max(0, ...(await leerSituaciones()).map((s) => s.orden)) + 1);
    await crearSituacion({ valor, tiposCodigos: [codigo], activo: true, orden, tiempoSeguimientoMinutos: null });
  }
  invalidarCache(CACHE.operacion);
}

export async function editarSituacion(id: string, d: DatosSituacion): Promise<void> {
  await contextoAdmin();
  const { fila, datos, antes } = await prepararSituacion(d, id);
  const r = await admin().from(TABLAS.catOpciones).update(fila).eq('id', id).eq('catalogo', CATALOGO_SITUACIONES).select('id');
  verificarSqlSituaciones(r.error);
  if (!verificar(r, 'Actualizar situación')?.length) throw new ErrorServicio('NO_ENCONTRADO', 'La situación no existe.');
  const cambios = resumenCambios(antes, datos);
  await registrarCambio('situacion_editada', `Edición de la situación “${fila.valor}”${cambios ? ` — ${cambios}` : ' — sin cambios de valor'}`, {
    tabla: TABLAS.catOpciones, registroId: id, antes, datos
  });
  invalidarCache(CACHE.operacion);
}

/** Las incidencias registradas conservan su situación (se guarda como texto). */
export async function eliminarSituacion(id: string): Promise<void> {
  await contextoAdmin();
  const previa = (await leerSituaciones()).find((s) => s.id === id);
  verificar(
    await admin().from(TABLAS.catOpciones).delete().eq('id', id).eq('catalogo', CATALOGO_SITUACIONES),
    'Eliminar situación'
  );
  await registrarCambio('situacion_eliminada', `Se eliminó la situación “${previa?.valor ?? id}”`, { tabla: TABLAS.catOpciones, registroId: id });
  invalidarCache(CACHE.operacion);
}
