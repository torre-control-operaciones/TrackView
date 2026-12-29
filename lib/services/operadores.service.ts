import 'server-only';

import { cache } from 'react';
import type { FilaOperador } from '@/lib/types/operacion';
import type { Operador } from '@/lib/types/dominio';
import { claveEmpleado, indexarUnico, normalizarNumeroEmpleado } from '@/lib/utils/claves';
import { ErrorServicio, TABLAS, col, leerTodo, sinIndefinidos, verificar } from './base';
import { crearClienteOperacion } from '@/lib/supabase/operacion';
import { obtenerSesion, requerirContexto } from './contexto';
import { aOperador } from './mapeos';
import { CACHE, TTL_LARGO_MS, enCache, invalidarCache } from './cache';
import { registrarCambio } from './auditoria.service';
import { camposCambiados } from './auditoria-formato';
import {
  claveNombreOperador, limpiarNombreOperador, numeroEmpleadoValido,
  type FilaArchivoOperador, type ResumenImportacion
} from '@/lib/utils/operadores-import';

/**
 * Variantes de NO. EMPLEADO para consultas exactas: "24" busca también "024",
 * "0024"... porque los datos se cargaron desde Excel con formatos mezclados.
 */
export function variantesEmpleado(noEmpleado: string): string[] {
  const limpio = normalizarNumeroEmpleado(noEmpleado);
  const clave = claveEmpleado(limpio);
  if (!clave) return [];
  const v = new Set([limpio, clave]);
  if (/^\d+$/.test(clave)) for (let n = clave.length + 1; n <= 8; n++) v.add(clave.padStart(n, '0'));
  return [...v];
}

export interface IndiceOperadores {
  operadores: Operador[];
  porClave: Map<string, Operador>;
  /** Registrados sin NO. EMPLEADO (alta rápida): solo se listan en Bitácoras. */
  sinNumero: Operador[];
}

/**
 * OPERADORES completo indexado por claveEmpleado. Memorizado por petición y,
 * por usuario (se lee con su sesión y RLS), 3 min en memoria del servidor con
 * revalidación en segundo plano. Se invalida al editar un operador.
 */
export const cargarIndiceOperadores = cache(async (): Promise<IndiceOperadores> => {
  const sesion = await obtenerSesion();
  if (!sesion) return leerIndiceOperadores();
  return enCache(`${CACHE.operacion}${sesion.usuarioId}:operadores`, leerIndiceOperadores, TTL_LARGO_MS);
});

async function leerIndiceOperadores(): Promise<IndiceOperadores> {
  const op = await crearClienteOperacion();
  const filas = await leerTodo<FilaOperador>(
    (a, b) => op.from(TABLAS.operadores).select('*').order(col('OPERADOR')).range(a, b),
    'Leer OPERADORES'
  );
  const todos = filas.map(aOperador);
  const operadores = todos.filter((o) => o.clave);
  return { operadores, porClave: indexarUnico(operadores, (o) => o.clave), sinNumero: todos.filter((o) => !o.clave) };
}

export interface FiltrosOperadores {
  busqueda?: string;
  estatus?: string;
}

export async function listarOperadores(filtros: FiltrosOperadores = {}): Promise<Operador[]> {
  await requerirContexto();
  const { operadores } = await cargarIndiceOperadores();
  const q = filtros.busqueda?.trim().toUpperCase();
  return operadores.filter((o) =>
    (!filtros.estatus || o.estatus.toLowerCase() === filtros.estatus.toLowerCase()) &&
    (!q || o.nombre.toUpperCase().includes(q) || o.noEmpleado.includes(q) || o.clave === claveEmpleado(q))
  );
}

export async function obtenerOperador(noEmpleado: string): Promise<Operador | null> {
  await requerirContexto();
  return (await cargarIndiceOperadores()).porClave.get(claveEmpleado(noEmpleado)) ?? null;
}

export interface CambiosContactoOperador {
  /** OPERADORES."OPERADOR" (llave primaria). */
  nombre?: string;
  telefono?: string | null;
  contactoEmergencia?: string | null;
  parentesco?: string | null;
  telefonoEmergencia?: string | null;
  contacto?: string | null;
  contactoVerificado?: boolean;
  estatus?: string;
  fechaNacimiento?: string | null;
  /** OPERADORES."EDAD" es entero en la base. */
  edad?: number | null;
  licenciaFederal?: string | null;
  vigenciaLicencia?: string | null;
  nss?: string | null;
  expedienteMedico?: string | null;
  /** Se guarda en OPERADORES."FECHA DE INGRESO SODISA" (nombre real de la columna). */
  fechaIngreso?: string | null;
}

/** Pestaña "Datos" de la Ficha 360: datos personales, licencia, NSS, contacto de emergencia y verificación. */
export async function actualizarContactoOperador(
  noEmpleado: string,
  cambios: CambiosContactoOperador
): Promise<Operador> {
  const ctx = await requerirContexto('editar');
  const variantes = variantesEmpleado(noEmpleado);
  if (!variantes.length) throw new ErrorServicio('DATOS_INVALIDOS', 'Número de empleado inválido.');

  const nombre = cambios.nombre === undefined ? undefined : limpiarNombreOperador(cambios.nombre);
  if (nombre === '') throw new ErrorServicio('DATOS_INVALIDOS', 'El nombre del operador es obligatorio.');

  const fila: Record<string, unknown> = sinIndefinidos({
    OPERADOR: nombre,
    TEL: cambios.telefono,
    'CONTACTO DE EMERGENCIA': cambios.contactoEmergencia,
    PARENTESCO: cambios.parentesco,
    TELEFONO: cambios.telefonoEmergencia,
    CONTACTO: cambios.contacto,
    contacto_verificado: cambios.contactoVerificado,
    estatus: cambios.estatus,
    'FECHA DE NACIMIENTO': cambios.fechaNacimiento,
    EDAD: cambios.edad,
    'LICENCIA FEDERAL': cambios.licenciaFederal,
    'VIGENCIA DE LA LICENCIA': cambios.vigenciaLicencia,
    NSS: cambios.nss,
    'EXP. MED': cambios.expedienteMedico,
    'FECHA DE INGRESO SODISA': cambios.fechaIngreso
  });
  if (cambios.edad !== undefined && cambios.edad !== null &&
      (!Number.isInteger(cambios.edad) || cambios.edad < 16 || cambios.edad > 99)) {
    throw new ErrorServicio('DATOS_INVALIDOS', 'La edad debe ser un número entero entre 16 y 99.');
  }
  if (!Object.keys(fila).length) throw new ErrorServicio('DATOS_INVALIDOS', 'No hay cambios que guardar.');

  // Valores previos: describen el cambio en el Historial y evitan reescribir el nombre si no cambió.
  const previo = ((await ctx.op.from(TABLAS.operadores).select('*').in(col('NO. EMPLEADO'), variantes).limit(1)).data ?? [])[0] as
    Record<string, unknown> | undefined;
  if (previo && !('EXP. MED' in previo)) {
    if (cambios.expedienteMedico) {
      throw new ErrorServicio('DATOS_INVALIDOS', 'Falta ejecutar supabase/expediente_medico.sql en la base de Operación para guardar el Exp. Med.');
    }
    delete fila['EXP. MED'];
  }
  if (nombre && previo) {
    if (nombre === limpiarNombreOperador(previo.OPERADOR)) delete fila.OPERADOR;
    else {
      const clave = claveEmpleado(noEmpleado);
      const { filas } = await leerCatalogoDuplicados(ctx);
      if (filas.some((f) => claveEmpleado(f['NO. EMPLEADO']) !== clave && claveNombreOperador(f.OPERADOR) === claveNombreOperador(nombre))) {
        throw new ErrorServicio('DATOS_INVALIDOS', `Ya existe un operador llamado ${nombre}.`);
      }
    }
  }
  const data = verificarSinDuplicar(
    await ctx.op.from(TABLAS.operadores).update(fila).in(col('NO. EMPLEADO'), variantes).select('*'),
    `Actualizar operador ${noEmpleado}`
  ) as FilaOperador[] | null;
  if (!data?.length) throw new ErrorServicio('NO_ENCONTRADO', `No existe el operador ${noEmpleado}.`);
  const operador = aOperador(data[0]);
  const campos = camposCambiados(previo, fila);
  await registrarCambio('operador_editado',
    `Datos del operador ${operador.nombre} (No. ${operador.noEmpleado})${campos.length ? ` — ${campos.join(', ')}` : ' — sin cambios de valor'}`,
    { tabla: TABLAS.operadores, registroId: operador.noEmpleado, datos: { campos } });
  invalidarCache(CACHE.operacion);
  return operador;
}

/* ───────────── Alta rápida e importación (Bitácoras) ───────────── */

interface FilaCatalogo {
  OPERADOR: string | null;
  'NO. EMPLEADO': string | number | null;
  estatus: string | null;
  'FECHA DE INGRESO SODISA': string | null;
}

/** OPERADORES completo, sin caché: la validación de duplicados no puede usar datos viejos. */
async function leerCatalogoDuplicados(ctx: Awaited<ReturnType<typeof requerirContexto>>) {
  const filas = await leerTodo<FilaCatalogo>(
    (a, b) => ctx.op.from(TABLAS.operadores)
      .select(['OPERADOR', 'NO. EMPLEADO', 'estatus', 'FECHA DE INGRESO SODISA'].map(col).join(',')).range(a, b).returns<FilaCatalogo[]>(),
    'Leer OPERADORES'
  );
  return {
    filas,
    nombres: new Set(filas.map((f) => claveNombreOperador(f.OPERADOR)).filter(Boolean)),
    numeros: new Set(filas.map((f) => claveEmpleado(f['NO. EMPLEADO'])).filter(Boolean))
  };
}

/** "OPERADOR" es la llave primaria: un choque de nombre exacto llega como 23505. */
function verificarSinDuplicar(r: Parameters<typeof verificar>[0], contexto: string) {
  if (r.error?.code === '23505') throw new ErrorServicio('DATOS_INVALIDOS', 'Ya existe un operador con ese nombre.');
  return verificar(r, contexto);
}

/** Alta rápida: nombre obligatorio, No. de empleado opcional; rechaza duplicados. */
export async function crearOperador(datos: { nombre: string; noEmpleado?: string | null }): Promise<void> {
  const ctx = await requerirContexto('editar');
  const nombre = limpiarNombreOperador(datos.nombre);
  if (!nombre) throw new ErrorServicio('DATOS_INVALIDOS', 'El nombre del operador es obligatorio.');
  if (nombre.length > 120) throw new ErrorServicio('DATOS_INVALIDOS', 'El nombre excede 120 caracteres.');
  const numero = numeroEmpleadoValido(datos.noEmpleado);
  if (numero === undefined) throw new ErrorServicio('DATOS_INVALIDOS', 'El No. de empleado debe ser numérico.');

  const base = await leerCatalogoDuplicados(ctx);
  if (base.nombres.has(claveNombreOperador(nombre))) throw new ErrorServicio('DATOS_INVALIDOS', `Ya existe un operador llamado ${nombre}.`);
  if (numero !== null && base.numeros.has(String(numero))) {
    throw new ErrorServicio('DATOS_INVALIDOS', `Ya existe un operador con el No. de empleado ${numero}.`);
  }
  verificarSinDuplicar(await ctx.op.from(TABLAS.operadores)
    .insert({ OPERADOR: nombre, 'NO. EMPLEADO': numero, estatus: 'Activo' }), 'Registrar operador');
  await registrarCambio('operador_creado', `Alta del operador ${nombre}${numero !== null ? ` (No. ${numero})` : ' (sin No. de empleado)'}`,
    { tabla: TABLAS.operadores, registroId: numero ?? nombre, datos: { operador: nombre, no_empleado: numero } });
  invalidarCache(CACHE.operacion);
}

export const MAX_FILAS_IMPORTACION = 5000;
const COLUMNAS_TEXTO = [
  'TEL', 'FECHA DE INGRESO SODISA', 'FECHA DE NACIMIENTO', 'LICENCIA FEDERAL', 'VIGENCIA DE LA LICENCIA', 'NSS',
  'CONTACTO DE EMERGENCIA', 'PARENTESCO', 'TELEFONO'
] as const;

/**
 * Importación masiva: inserta solo los operadores nuevos (estatus Activo).
 * Una fila se omite si su nombre o su No. de empleado ya existen en la base
 * (o se repiten en el archivo); nunca se sobrescribe ni se borra nada.
 * Devuelve además los operadores de la base que no venían en el archivo.
 */
export async function importarOperadores(filas: FilaArchivoOperador[]): Promise<ResumenImportacion> {
  const ctx = await requerirContexto('editar');
  if (!filas.length) throw new ErrorServicio('DATOS_INVALIDOS', 'El archivo no tiene filas con columnas reconocidas (No. Empleado / Operador).');
  if (filas.length > MAX_FILAS_IMPORTACION) throw new ErrorServicio('DATOS_INVALIDOS', `El archivo excede ${MAX_FILAS_IMPORTACION} filas.`);

  const base = await leerCatalogoDuplicados(ctx);
  const enArchivo = { nombres: new Set<string>(), numeros: new Set<string>() };
  const vistos = { nombres: new Set<string>(), numeros: new Set<string>() };
  const nuevos: Record<string, unknown>[] = [];
  const omitidos: ResumenImportacion['omitidos'] = [];

  filas.forEach((f, i) => {
    const nombre = limpiarNombreOperador(f.OPERADOR);
    const kn = claveNombreOperador(nombre);
    const numero = numeroEmpleadoValido(f['NO. EMPLEADO']);
    const kNum = numero ? String(numero) : '';
    if (kn) enArchivo.nombres.add(kn);
    if (kNum) enArchivo.numeros.add(kNum);
    const omitir = (motivo: string) =>
      omitidos.push({ fila: i + 2, operador: nombre || '—', noEmpleado: f['NO. EMPLEADO'] ?? '', motivo });

    if (!nombre) return omitir('Sin nombre de operador');
    if (nombre.length > 120) return omitir('Nombre demasiado largo');
    if (numero === undefined) return omitir('No. de empleado no numérico');
    if (kNum && base.numeros.has(kNum)) return omitir('Ya existe (No. de empleado)');
    if (base.nombres.has(kn)) return omitir('Ya existe (nombre)');
    if ((kNum && vistos.numeros.has(kNum)) || vistos.nombres.has(kn)) return omitir('Repetido en el archivo');
    vistos.nombres.add(kn);
    if (kNum) vistos.numeros.add(kNum);

    const fila: Record<string, unknown> = { OPERADOR: nombre, 'NO. EMPLEADO': numero, estatus: 'Activo' };
    for (const c of COLUMNAS_TEXTO) if (f[c]) fila[c] = f[c]!.slice(0, 200);
    const edad = Number(f.EDAD);
    if (Number.isInteger(edad) && edad >= 16 && edad <= 99) fila.EDAD = edad;
    nuevos.push(fila);
  });

  for (let i = 0; i < nuevos.length; i += 500) {
    verificarSinDuplicar(await ctx.op.from(TABLAS.operadores).insert(nuevos.slice(i, i + 500)), 'Importar OPERADORES');
  }

  const ausentes = base.filas
    .filter((f) => {
      const kNum = claveEmpleado(f['NO. EMPLEADO']);
      return !enArchivo.nombres.has(claveNombreOperador(f.OPERADOR)) && !(kNum && enArchivo.numeros.has(kNum));
    })
    .map((f) => ({
      noEmpleado: normalizarNumeroEmpleado(f['NO. EMPLEADO']),
      operador: limpiarNombreOperador(f.OPERADOR),
      estatus: f.estatus ?? 'Activo',
      fechaIngreso: f['FECHA DE INGRESO SODISA'] ?? null
    }))
    .sort((a, b) => a.operador.localeCompare(b.operador, 'es'));

  await registrarCambio('operadores_importados',
    `Importación de operadores: ${nuevos.length} nuevos, ${omitidos.length} omitidos, ${ausentes.length} en base ausentes del archivo`,
    { tabla: TABLAS.operadores, datos: { agregados: nuevos.length, omitidos: omitidos.length, ausentes: ausentes.length } });
  if (nuevos.length) invalidarCache(CACHE.operacion);
  return { agregados: nuevos.length, omitidos, ausentes };
}
