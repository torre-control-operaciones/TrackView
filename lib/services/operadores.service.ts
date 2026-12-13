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
  const operadores = filas.map(aOperador).filter((o) => o.clave);
  return { operadores, porClave: indexarUnico(operadores, (o) => o.clave) };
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

  const fila = sinIndefinidos({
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
    'FECHA DE INGRESO SODISA': cambios.fechaIngreso
  });
  if (cambios.edad !== undefined && cambios.edad !== null &&
      (!Number.isInteger(cambios.edad) || cambios.edad < 16 || cambios.edad > 99)) {
    throw new ErrorServicio('DATOS_INVALIDOS', 'La edad debe ser un número entero entre 16 y 99.');
  }
  if (!Object.keys(fila).length) throw new ErrorServicio('DATOS_INVALIDOS', 'No hay cambios que guardar.');

  // Valores previos: solo para describir el cambio en el Historial de cambios.
  const previo = ((await ctx.op.from(TABLAS.operadores).select('*').in(col('NO. EMPLEADO'), variantes).limit(1)).data ?? [])[0] as
    Record<string, unknown> | undefined;
  const data = verificar(
    await ctx.op.from(TABLAS.operadores).update(fila).in(col('NO. EMPLEADO'), variantes).select('*'),
    `Actualizar operador ${noEmpleado}`
  ) as FilaOperador[] | null;
  if (!data?.length) throw new ErrorServicio('NO_ENCONTRADO', `No existe el operador ${noEmpleado}.`);
  const operador = aOperador(data[0]);
  const campos = camposCambiados(previo, fila as Record<string, unknown>);
  await registrarCambio('operador_editado',
    `Datos del operador ${operador.nombre} (No. ${operador.noEmpleado})${campos.length ? ` — ${campos.join(', ')}` : ' — sin cambios de valor'}`,
    { tabla: TABLAS.operadores, registroId: operador.noEmpleado, datos: { campos } });
  invalidarCache(CACHE.operacion);
  return operador;
}
