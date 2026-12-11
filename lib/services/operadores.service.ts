import 'server-only';

import { cache } from 'react';
import type { FilaOperador } from '@/lib/types/operacion';
import type { Operador } from '@/lib/types/dominio';
import { claveEmpleado, indexarUnico, normalizarNumeroEmpleado } from '@/lib/utils/claves';
import { ErrorServicio, TABLAS, col, leerTodo, sinIndefinidos, verificar } from './base';
import { crearClienteOperacion } from '@/lib/supabase/operacion';
import { requerirContexto } from './contexto';
import { aOperador } from './mapeos';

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

/** OPERADORES completo indexado por claveEmpleado (memorizado por petición). */
export const cargarIndiceOperadores = cache(async (): Promise<IndiceOperadores> => {
  const op = await crearClienteOperacion();
  const filas = await leerTodo<FilaOperador>(
    (a, b) => op.from(TABLAS.operadores).select('*').order(col('OPERADOR')).range(a, b),
    'Leer OPERADORES'
  );
  const operadores = filas.map(aOperador).filter((o) => o.clave);
  return { operadores, porClave: indexarUnico(operadores, (o) => o.clave) };
});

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
}

/** "Revisar datos" de la Ficha 360: teléfono, contacto de emergencia y verificación. */
export async function actualizarContactoOperador(
  noEmpleado: string,
  cambios: CambiosContactoOperador
): Promise<Operador> {
  const ctx = await requerirContexto('editar');
  const variantes = variantesEmpleado(noEmpleado);
  if (!variantes.length) throw new ErrorServicio('DATOS_INVALIDOS', 'NO. EMPLEADO inválido.');

  const fila = sinIndefinidos({
    TEL: cambios.telefono,
    'CONTACTO DE EMERGENCIA': cambios.contactoEmergencia,
    PARENTESCO: cambios.parentesco,
    TELEFONO: cambios.telefonoEmergencia,
    CONTACTO: cambios.contacto,
    contacto_verificado: cambios.contactoVerificado,
    estatus: cambios.estatus
  });

  const data = verificar(
    await ctx.op.from(TABLAS.operadores).update(fila).in(col('NO. EMPLEADO'), variantes).select('*'),
    `Actualizar operador ${noEmpleado}`
  ) as FilaOperador[] | null;
  if (!data?.length) throw new ErrorServicio('NO_ENCONTRADO', `No existe el operador ${noEmpleado}.`);
  return aOperador(data[0]);
}
