import 'server-only';

import type { Ficha360 } from '@/lib/types/dominio';
import { claveEco, claveEmpleado } from '@/lib/utils/claves';
import { requerirContexto } from './contexto';
import { cargarIndiceFlota, conFotos } from './flota.service';
import { listarIncidencias } from './incidencias.service';
import { listarMaterial } from './material.service';
import { cargarIndiceOperadores } from './operadores.service';
import { listarSeguimientosDe } from './seguimientos.service';
import { listarEventosBitacora } from './bitacora.service';
import { elegirViajeActual, listarViajes } from './viajes.service';

/**
 * Ficha 360 del operador: cruza por NO. EMPLEADO las tablas de Operación
 * (INCIDENCIAS, SEGUIMIENTOS, MATERIAL, viajes, bitacora_eventos) y, por
 * UNIDADES.operador_no_empleado / viajes.unidad_eco / INCIDENCIAS.UNIDAD, la
 * unidad del proyecto Flota.
 */
export async function obtenerFicha360(noEmpleado: string): Promise<Ficha360 | null> {
  await requerirContexto();
  const clave = claveEmpleado(noEmpleado);
  const operador = (await cargarIndiceOperadores()).porClave.get(clave);
  if (!operador) return null;

  const [incidencias, material, viajes, bitacora, flota] = await Promise.all([
    listarIncidencias({ noEmpleado: operador.noEmpleado, estatus: 'todas', limite: 1000 }),
    listarMaterial({ noEmpleado: operador.noEmpleado }),
    listarViajes({ noEmpleado: operador.noEmpleado, limite: 200 }),
    listarEventosBitacora({ noEmpleado: operador.noEmpleado, limite: 300 }),
    cargarIndiceFlota()
  ]);
  const seguimientos = await listarSeguimientosDe(incidencias.map((i) => i.id));
  const viajeActual = elegirViajeActual(viajes);

  // Unidad: 1) asignada en UNIDADES, 2) la del viaje en curso, 3) la de la última incidencia.
  const unidadBase =
    flota.unidadPorOperador.get(clave) ??
    (viajeActual?.unidadEco ? flota.unidadPorEco.get(claveEco(viajeActual.unidadEco)) : undefined) ??
    incidencias.find((i) => i.unidadFicha)?.unidadFicha ??
    null;

  const datosFaltantes: string[] = [];
  if (!operador.telefono) datosFaltantes.push('Teléfono');
  if (!operador.contactoEmergencia) datosFaltantes.push('Contacto de emergencia');
  if (!operador.telefonoEmergencia) datosFaltantes.push('Teléfono de emergencia');
  if (!operador.contactoVerificado) datosFaltantes.push('Contacto sin verificar');

  return {
    operador,
    unidad: unidadBase ? await conFotos(unidadBase) : null,
    viajeActual,
    viajes,
    incidencias,
    seguimientos,
    material,
    bitacora,
    resumen: {
      incidenciasAbiertas: incidencias.filter((i) => i.estatus === 'abierta').length,
      incidenciasCerradas: incidencias.filter((i) => i.estatus === 'cerrada').length,
      seguimientosRegistrados: seguimientos.length,
      viajesFinalizados: viajes.filter((v) => v.estatus === 'Finalizado').length,
      materialPorDevolver: material.filter((m) => m.estado === 'Por devolver' || m.estado === 'Vencido').length,
      materialDevuelto: material.filter((m) => m.estado === 'Devuelto').length,
      datosFaltantes
    }
  };
}
