import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import { TODAS_LAS_SECCIONES, type Perfil, type Permisos, type Rol } from './types';

/*
 * Dos proyectos de Supabase:
 *  - KPI: Camaras, Estadias, Unidades y Velocidades.
 *  - INC: Operadores, Manivelas, Incidencias, perfiles, seguimientos y catálogo.
 *
 * El inicio de sesión abre una sesión en cada proyecto con el mismo correo y
 * contraseña. public.perfiles vive en el proyecto INC.
 */

const KPI_URL = process.env.NEXT_PUBLIC_SUPABASE_KPI_URL?.trim()
  || process.env.NEXT_PUBLIC_SUPABASE_URL?.trim();
const KPI_KEY = process.env.NEXT_PUBLIC_SUPABASE_KPI_KEY?.trim()
  || process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY?.trim();
const INC_URL = process.env.NEXT_PUBLIC_SUPABASE_INC_URL?.trim()
  || process.env.NEXT_PUBLIC_SUPABASE_URL?.trim();
const INC_KEY = process.env.NEXT_PUBLIC_SUPABASE_INC_KEY?.trim()
  || process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY?.trim();

function urlValida(valor?: string): boolean {
  if (!valor) return false;
  try {
    const u = new URL(valor);
    return u.protocol === 'https:' || u.protocol === 'http:';
  } catch {
    return false;
  }
}

export const supabaseKpiConfigurado = urlValida(KPI_URL) && Boolean(KPI_KEY);
export const supabaseIncConfigurado = urlValida(INC_URL) && Boolean(INC_KEY);

/**
 * Ambiente de prueba / demostración.
 * Se activa con NEXT_PUBLIC_MODO_PRUEBA=1 (por ejemplo en .env.local).
 * En ese modo la app usa datos de demostración en memoria y NUNCA escribe en
 * los proyectos reales de Supabase. En el despliegue de producción la variable
 * no se define, así que se sigue usando la base real.
 */
export const MODO_PRUEBA = process.env.NEXT_PUBLIC_MODO_PRUEBA === '1';

export const supabaseConfigurado = !MODO_PRUEBA && supabaseKpiConfigurado && supabaseIncConfigurado;

let kpiClient: SupabaseClient | null = null;
let incClient: SupabaseClient | null = null;

/** Cliente del proyecto KPI (Cámaras, Estadías, Unidades, Velocidades). */
export function getSupabaseKPI(): SupabaseClient | null {
  if (MODO_PRUEBA || !supabaseKpiConfigurado) return null;
  if (!kpiClient) {
    kpiClient = createClient(KPI_URL as string, KPI_KEY as string, {
      auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: false }
    });
  }
  return kpiClient;
}

/** Cliente del proyecto Incidencias (Operadores, Manivelas, Incidencias, perfiles). */
export function getSupabaseIncidencias(): SupabaseClient | null {
  if (MODO_PRUEBA || !supabaseIncConfigurado) return null;
  if (!incClient) {
    incClient = createClient(INC_URL as string, INC_KEY as string, {
      auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: false }
    });
  }
  return incClient;
}

/**
 * Cliente principal. public.perfiles y el inicio de sesión viven en el
 * proyecto Incidencias, por eso getSupabase() apunta ahí.
 */
export function getSupabase(): SupabaseClient | null {
  return getSupabaseIncidencias();
}

/** Permisos por defecto cuando la tabla perfiles todavía no tiene las columnas. */
export function permisosDeRol(rol: Rol): Permisos {
  switch (rol) {
    case 'desarrollador':
      return { puede_editar: true, puede_respaldar: true, puede_administrar: true };
    case 'coordinador':
      return { puede_editar: true, puede_respaldar: false, puede_administrar: false };
    case 'supervisor':
      return { puede_editar: true, puede_respaldar: false, puede_administrar: false };
    case 'jefe':
    case 'gerencia':
    default:
      return { puede_editar: false, puede_respaldar: false, puede_administrar: false };
  }
}

/* Usuarios SOLO de demostración. Sustituir por Supabase Auth cuando haya entorno. */
export const DEMO_USERS: Record<string, { p: string; n: string; r: Rol }> = {
  jose: { p: '1234', n: 'Jose Cedillo', r: 'coordinador' },
  yair: { p: '1234', n: 'Yair Cortes', r: 'coordinador' },
  gilberto: { p: '1234', n: 'Gilberto Monreal', r: 'jefe' },
  melany: { p: '1234', n: 'Melany Ortega', r: 'desarrollador' },
  cedjose: { p: '1234', n: 'Jose Cedillo', r: 'coordinador' },
  yairco: { p: '1234', n: 'Yair Cortes', r: 'coordinador' },
  gilmonreal: { p: '1234', n: 'Gilberto Monreal', r: 'jefe' },
  melortega: { p: '1234', n: 'Melany Ortega', r: 'desarrollador' },
  coordinador: { p: '1234', n: 'Carlos Ruiz', r: 'coordinador' },
  gerencia: { p: '1234', n: 'Ana Patel', r: 'gerencia' }
};

export interface AuthUser extends Perfil {
  username: string;
}

const DEMO_KEY = 'sp_user';

export function guardarDemoUsuario(username: string) {
  if (typeof window !== 'undefined') sessionStorage.setItem(DEMO_KEY, username);
}

export function leerDemoUsuario(): string | null {
  if (typeof window === 'undefined') return null;
  return sessionStorage.getItem(DEMO_KEY);
}

export function borrarDemoUsuario() {
  if (typeof window !== 'undefined') sessionStorage.removeItem(DEMO_KEY);
}

function booleano(valor: unknown): boolean | undefined {
  if (valor === undefined || valor === null || valor === '') return undefined;
  return valor === true || String(valor).toLowerCase() === 'true';
}

function listaRegiones(valor: unknown): string[] {
  if (Array.isArray(valor)) {
    const lista = valor.map(String).map((x) => x.trim()).filter(Boolean);
    return lista.length ? lista : ['Todas'];
  }
  if (typeof valor === 'string' && valor.trim()) {
    const lista = valor.replace(/[{}\"]/g, '').split(',').map((x) => x.trim()).filter(Boolean);
    return lista.length ? lista : ['Todas'];
  }
  return ['Todas'];
}

/** Apartados habilitados. Si no hay columna o está vacía, se habilitan todos. */
function listaSecciones(valor: unknown): string[] {
  let lista: string[] = [];
  if (Array.isArray(valor)) lista = valor.map(String);
  else if (typeof valor === 'string' && valor.trim()) {
    lista = valor.replace(/[{}\"]/g, '').split(',');
  }
  lista = lista.map((x) => x.trim().toLowerCase()).filter(Boolean);
  return lista.length ? lista : [...TODAS_LAS_SECCIONES];
}

/** Convierte una fila de public.perfiles en el usuario de la sesión. */
function perfilDesde(fila: Record<string, unknown>, id: string, email: string): AuthUser {
  const rol = (String(fila.rol ?? 'coordinador')) as Rol;
  const def = permisosDeRol(rol);
  const correo = String(fila.email ?? '') || email;
  const usuario = String(fila.usuario ?? '').trim() || correo.split('@')[0] || 'usuario';
  return {
    id,
    username: usuario,
    nombre: String(fila.nombre ?? '') || usuario,
    email: correo,
    rol,
    region: String(fila.region ?? 'Todas') || 'Todas',
    regiones: listaRegiones(fila.regiones),
    secciones: listaSecciones(fila.secciones),
    activo: fila.activo !== false && String(fila.activo ?? 'true').toLowerCase() !== 'false',
    puede_editar: booleano(fila.puede_editar) ?? def.puede_editar,
    puede_respaldar: booleano(fila.puede_respaldar) ?? def.puede_respaldar,
    puede_administrar: booleano(fila.puede_administrar) ?? def.puede_administrar
  };
}

function demoUser(username: string): AuthUser | null {
  const d = DEMO_USERS[username];
  if (!d) return null;
  return {
    id: 'demo-' + username,
    username,
    nombre: d.n,
    email: username + '@demo.local',
    rol: d.r,
    region: 'Todas',
    regiones: ['Todas'],
    secciones: [...TODAS_LAS_SECCIONES],
    activo: true,
    ...permisosDeRol(d.r)
  };
}

async function cerrarAmbasSesiones() {
  const inc = getSupabaseIncidencias();
  const kpi = getSupabaseKPI();
  await Promise.all([
    inc ? inc.auth.signOut().catch(() => undefined) : undefined,
    kpi ? kpi.auth.signOut().catch(() => undefined) : undefined
  ]);
  borrarDemoUsuario();
}

/**
 * Inicia sesión en los dos proyectos con el mismo correo y contraseña.
 * El identificador que captura la persona es su usuario; se resuelve al
 * correo real de public.perfiles con la función correo_para_usuario().
 */
export async function signIn(username: string, password: string): Promise<AuthUser> {
  if (!supabaseConfigurado) {
    const clave = username.trim().toLowerCase();
    const d = DEMO_USERS[clave];
    if (!d || d.p !== password) throw new Error('Usuario o contraseña incorrectos. Revisa los datos e inténtalo de nuevo.');
    guardarDemoUsuario(clave);
    return demoUser(clave) as AuthUser;
  }

  const inc = getSupabaseIncidencias() as SupabaseClient;
  const kpi = getSupabaseKPI() as SupabaseClient;
  const ident = username.trim();
  if (!ident) throw new Error('Captura tu usuario.');

  let email = ident;
  if (!ident.includes('@')) {
    const { data: rpc, error: errRpc } = await inc.rpc('correo_para_usuario', {
      p_usuario: ident
    });
    if (errRpc) {
      throw new Error('No se pudo validar el usuario. Ejecuta supabase/2_proyectos/inc_02_rpc_usuario.sql en el proyecto Incidencias.');
    }
    if (!rpc) throw new Error('Usuario o contraseña incorrectos. Revisa los datos e inténtalo de nuevo.');
    email = String(rpc);
  }

  const { data, error } = await inc.auth.signInWithPassword({ email, password });
  if (error) throw new Error('No se pudo iniciar sesión en Incidencias. Revisa tu usuario y contraseña.');
  if (!data.user) throw new Error('No se pudo iniciar sesión.');

  const { data: perfil, error: errPerfil } = await inc
    .from('perfiles')
    .select('*')
    .eq('id', data.user.id)
    .maybeSingle();

  if (errPerfil) {
    await cerrarAmbasSesiones();
    throw new Error('No se pudo leer public.perfiles. Ejecuta supabase/2_proyectos/inc_01_perfiles.sql en el proyecto Incidencias.');
  }
  if (!perfil) {
    await cerrarAmbasSesiones();
    throw new Error('Tu cuenta existe en Auth, pero no tiene perfil. Solicita al administrador que active tu usuario.');
  }
  if (perfil.activo === false) {
    await cerrarAmbasSesiones();
    throw new Error('Tu usuario está inactivo. Solicita acceso al coordinador.');
  }

  const kpiLogin = await kpi.auth.signInWithPassword({ email, password });
  if (kpiLogin.error) {
    await cerrarAmbasSesiones();
    throw new Error('Tu cuenta existe en Incidencias, pero no en el proyecto KPI. Crea la misma cuenta (mismo correo y contraseña) en los dos proyectos de Supabase.');
  }

  const correo = data.user.email || email;
  return perfilDesde(perfil as Record<string, unknown>, data.user.id, correo);
}

export async function signOut(): Promise<void> {
  await cerrarAmbasSesiones();
}

export async function currentUser(): Promise<AuthUser | null> {
  if (!supabaseConfigurado) {
    const u = leerDemoUsuario();
    return u ? demoUser(u) : null;
  }
  const inc = getSupabaseIncidencias() as SupabaseClient;
  const kpi = getSupabaseKPI() as SupabaseClient;
  const { data } = await inc.auth.getUser();
  if (!data.user) {
    await cerrarAmbasSesiones();
    return null;
  }
  const kpiUser = await kpi.auth.getUser();
  if (!kpiUser.data.user) {
    await cerrarAmbasSesiones();
    return null;
  }
  const { data: perfil, error } = await inc
    .from('perfiles')
    .select('*')
    .eq('id', data.user.id)
    .maybeSingle();
  if (error || !perfil || perfil.activo === false) {
    await cerrarAmbasSesiones();
    return null;
  }
  const email = data.user.email || '';
  return perfilDesde(perfil as Record<string, unknown>, data.user.id, email);
}

/** Dominio interno para las cuentas creadas desde la plataforma. */
export const DOMINIO_INTERNO = '@trackview.local';

export interface CuentaAuth {
  id: string;
  /** true si Supabase ya dejó iniciar sesión; false si falta confirmar el correo. */
  confirmada: boolean;
}

function mensajeAuth(mensaje: string): string {
  const m = mensaje.toLowerCase();
  if (m.includes('already registered') || m.includes('already exists')) {
    return 'Ese usuario ya existe en Supabase Auth. Usa otro usuario o captura su UUID.';
  }
  if (m.includes('password') && (m.includes('6') || m.includes('characters'))) {
    return 'La contraseña debe tener al menos 6 caracteres.';
  }
  if (m.includes('signups not allowed') || m.includes('signup is disabled')) {
    return 'Las altas automáticas están desactivadas en Supabase Auth. Actívalas en Authentication → Providers → Email, o usa la opción “La cuenta ya existe” con el UUID.';
  }
  if (m.includes('invalid email')) {
    return 'El correo interno no es válido. Revisa el usuario.';
  }
  if (m.includes('rate limit') || m.includes('too many')) {
    return 'Supabase limitó los intentos. Espera unos minutos e inténtalo de nuevo.';
  }
  return mensaje;
}

/** Cliente temporal sin sesión para no cerrar la sesión del administrador. */
function clienteTemporal(url: string, key: string): SupabaseClient {
  const memoria = new Map<string, string>();
  return createClient(url, key, {
    auth: {
      persistSession: false,
      autoRefreshToken: false,
      detectSessionInUrl: false,
      storage: {
        getItem: (k) => memoria.get(k) ?? null,
        setItem: (k, v) => { memoria.set(k, v); },
        removeItem: (k) => { memoria.delete(k); }
      }
    }
  });
}

async function crearEnProyecto(
  sb: SupabaseClient,
  email: string,
  password: string,
  nombre: string
): Promise<CuentaAuth> {
  const { data, error } = await sb.auth.signUp({
    email,
    password,
    options: { data: { nombre } }
  });
  if (error) throw new Error(mensajeAuth(error.message));
  if (!data.user) throw new Error('Supabase no devolvió el usuario creado.');
  if (data.user.identities && data.user.identities.length === 0) {
    throw new Error('Ese usuario ya existe en Supabase Auth. Usa otro usuario o captura su UUID.');
  }
  return { id: data.user.id, confirmada: Boolean(data.session) };
}

/**
 * Crea la cuenta en los dos proyectos con el mismo correo y contraseña.
 * Devuelve el UUID del proyecto Incidencias, que es el que usa public.perfiles.
 */
export async function crearCuentaAuth(
  email: string,
  password: string,
  nombre: string
): Promise<CuentaAuth> {
  if (!supabaseConfigurado) {
    throw new Error('Supabase no está configurado. En modo demostración no se crean cuentas reales.');
  }
  const inc = clienteTemporal(INC_URL as string, INC_KEY as string);
  const kpi = clienteTemporal(KPI_URL as string, KPI_KEY as string);
  const cuenta = await crearEnProyecto(inc, email, password, nombre);
  try {
    await crearEnProyecto(kpi, email, password, nombre);
  } catch (error) {
    const detalle = error instanceof Error ? error.message : String(error);
    throw new Error('La cuenta se creó en Incidencias, pero no en KPI: ' + detalle
      + ' Crea la cuenta también en el proyecto KPI con el mismo correo y contraseña.');
  }
  return cuenta;
}
