'use server';

import { revalidatePath } from 'next/cache';
import {
  ErrorServicio, actualizarContactoOperador, listarPlantillasSancion, registrarDevolucion, registrarPrestamo, registrarSancion, registrarSeguimiento
} from '@/lib/services';
import { MAX_DIAS_SANCION, type DatosSancion, type NuevaSancion, type PlantillaReporte } from '@/lib/reportes/plantillas';
import { CONDICIONES_PRESTAMO, EQUIPOS_PRESTAMO } from '@/lib/types/operacion';

/**
 * Acciones de servidor de la Ficha 360 del operador. Los permisos se validan
 * en lib/services (requerirContexto('editar')); aquí solo se sanea la entrada.
 */

export type ResultadoFicha = { ok: true } | { ok: false; error: string };

function mensajeDe(error: unknown): string {
  if (error instanceof ErrorServicio) {
    if (error.codigo === 'BASE_DE_DATOS') {
      console.error('[ficha360]', error.message, error.detalle);
      const { code } = (error.detalle ?? {}) as { code?: string };
      return `No se pudo guardar en la base de datos${code ? ` (código ${code})` : ''}. Intenta de nuevo.`;
    }
    return error.message;
  }
  console.error('[ficha360] Error inesperado:', error);
  return 'Ocurrió un error inesperado. Intenta de nuevo.';
}

async function ejecutar(fn: () => Promise<unknown>): Promise<ResultadoFicha> {
  try {
    await fn();
    // Ficha 360, Bitácoras, Incidencias y Centro de control viven bajo el layout del panel.
    revalidatePath('/', 'layout');
    return { ok: true };
  } catch (error) {
    return { ok: false, error: mensajeDe(error) };
  }
}

/** Texto recortado; '' -> null. Rechaza valores no textuales o demasiado largos. */
function campo(valor: unknown, nombre: string, max: number): string | null {
  if (valor === null || valor === undefined) return null;
  if (typeof valor !== 'string') throw new ErrorServicio('DATOS_INVALIDOS', `${nombre} no es válido.`);
  const t = valor.trim();
  if (t.length > max) throw new ErrorServicio('DATOS_INVALIDOS', `${nombre} excede ${max} caracteres.`);
  return t || null;
}

function fecha(valor: unknown, nombre: string): string | null {
  const v = campo(valor, nombre, 10);
  if (!v) return null;
  const d = new Date(`${v}T00:00:00Z`);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(v) || Number.isNaN(d.getTime()) || d.toISOString().slice(0, 10) !== v) {
    throw new ErrorServicio('DATOS_INVALIDOS', `${nombre} no es una fecha válida.`);
  }
  return v;
}

function telefono(valor: unknown, nombre: string): string | null {
  const v = campo(valor, nombre, 30);
  if (v && !/^[\d\s()+\-.]{7,30}$/.test(v)) {
    throw new ErrorServicio('DATOS_INVALIDOS', `${nombre} solo admite dígitos, espacios, +, -, ( y ).`);
  }
  return v;
}

/* ───────── Incidencias: seguimiento ───────── */

export async function registrarSeguimientoFicha(entrada: {
  idIncidencia: string; siguientePaso: string;
}): Promise<ResultadoFicha> {
  return ejecutar(async () => {
    const id = campo(entrada?.idIncidencia, 'Incidencia', 40);
    const paso = campo(entrada?.siguientePaso, 'Seguimiento', 2000);
    if (!id) throw new ErrorServicio('DATOS_INVALIDOS', 'Incidencia no válida.');
    if (!paso) throw new ErrorServicio('DATOS_INVALIDOS', 'Describe el seguimiento o siguiente paso.');
    // La hora límite la calcula el servicio con la regla de tiempo del tipo.
    await registrarSeguimiento({ idIncidencia: id, siguientePaso: paso });
  });
}

/* ───────── Sanción laboral ───────── */

export async function plantillasSancionFicha(): Promise<{ ok: true; datos: PlantillaReporte[] } | { ok: false; error: string }> {
  try {
    return { ok: true, datos: await listarPlantillasSancion() };
  } catch (error) {
    return { ok: false, error: mensajeDe(error) };
  }
}

/** Registra la sanción y devuelve lo que imprime el documento. */
export async function registrarSancionFicha(entrada: NuevaSancion): Promise<{ ok: true; datos: DatosSancion } | { ok: false; error: string }> {
  let datos: DatosSancion | undefined;
  const r = await ejecutar(async () => {
    const noEmpleado = campo(entrada?.noEmpleado, 'NO. EMPLEADO', 30);
    const puesto = campo(entrada?.puesto, 'Puesto', 80);
    const motivo = campo(entrada?.motivo, 'Motivo', 500);
    const fechaEvaluacion = fecha(entrada?.fechaEvaluacion, 'Fecha de evaluación');
    const fechaInicio = fecha(entrada?.fechaInicio, 'Fecha de inicio');
    const dias = entrada?.dias;
    if (!noEmpleado) throw new ErrorServicio('DATOS_INVALIDOS', 'Operador no válido.');
    if (!puesto || !motivo || !fechaEvaluacion || !fechaInicio) {
      throw new ErrorServicio('DATOS_INVALIDOS', 'Completa motivo, puesto, fecha de evaluación y fecha de inicio.');
    }
    if (!Number.isInteger(dias) || dias < 1 || dias > MAX_DIAS_SANCION) {
      throw new ErrorServicio('DATOS_INVALIDOS', `Los días de sanción deben ser de 1 a ${MAX_DIAS_SANCION}.`);
    }
    datos = await registrarSancion({
      noEmpleado, puesto, motivo, fechaEvaluacion, fechaInicio, dias, unidad: campo(entrada.unidad, 'Unidad asignada', 40)
    });
  });
  return r.ok ? { ok: true, datos: datos! } : r;
}

/* ───────── Material ───────── */

export async function registrarPrestamoFicha(entrada: {
  noEmpleado: string; material: string; fechaPrestamo: string; condicionesPrestamo: string; comentarios?: string | null;
}): Promise<ResultadoFicha> {
  return ejecutar(async () => {
    const noEmpleado = campo(entrada?.noEmpleado, 'NO. EMPLEADO', 30);
    const material = EQUIPOS_PRESTAMO.find((e) => e === entrada?.material);
    const condiciones = CONDICIONES_PRESTAMO.find((c) => c === entrada?.condicionesPrestamo);
    const fechaPrestamo = fecha(entrada?.fechaPrestamo, 'Fecha de préstamo');
    if (!noEmpleado) throw new ErrorServicio('DATOS_INVALIDOS', 'Operador no válido.');
    if (!material) throw new ErrorServicio('DATOS_INVALIDOS', `Selecciona el equipo: ${EQUIPOS_PRESTAMO.join(' o ')}.`);
    if (!condiciones) throw new ErrorServicio('DATOS_INVALIDOS', 'Selecciona las condiciones del préstamo: Bueno o Malo.');
    if (!fechaPrestamo) throw new ErrorServicio('DATOS_INVALIDOS', 'Indica la fecha de préstamo.');
    await registrarPrestamo({
      noEmpleado, material, fechaPrestamo,
      condicionesPrestamo: condiciones, comentarios: campo(entrada?.comentarios, 'Comentarios', 1000)
    });
  });
}

export async function registrarDevolucionFicha(entrada: {
  id: string; fechaEntrega: string; condicionesEntrega: string; reposicion?: boolean;
}): Promise<ResultadoFicha> {
  return ejecutar(async () => {
    const id = campo(entrada?.id, 'Préstamo', 40);
    const fechaEntrega = fecha(entrada?.fechaEntrega, 'Fecha de entrega');
    const condiciones = campo(entrada?.condicionesEntrega, 'Condiciones de la entrega', 1000);
    if (!id || !/^\d+$/.test(id)) throw new ErrorServicio('DATOS_INVALIDOS', 'Préstamo no válido.');
    if (!fechaEntrega) throw new ErrorServicio('DATOS_INVALIDOS', 'Indica la fecha real de entrega.');
    if (fechaEntrega > new Date().toISOString().slice(0, 10)) {
      throw new ErrorServicio('DATOS_INVALIDOS', 'La fecha de entrega no puede ser futura.');
    }
    if (!condiciones) throw new ErrorServicio('DATOS_INVALIDOS', 'Describe las condiciones de la entrega.');
    await registrarDevolucion(id, { fechaEntrega, condicionesEntrega: condiciones, reposicion: entrada?.reposicion === true });
  });
}

/* ───────── Datos del operador ───────── */

export interface EnvioDatosOperador {
  noEmpleado: string;
  nombre: string | null;
  telefono: string | null;
  fechaNacimiento: string | null;
  edad: string | null;
  licenciaFederal: string | null;
  vigenciaLicencia: string | null;
  nss: string | null;
  expedienteMedico: string | null;
  fechaIngreso: string | null;
  contactoEmergencia: string | null;
  parentesco: string | null;
  telefonoEmergencia: string | null;
  contactoVerificado: boolean;
}

export async function guardarDatosOperador(e: EnvioDatosOperador): Promise<ResultadoFicha> {
  return ejecutar(async () => {
    const noEmpleado = campo(e?.noEmpleado, 'NO. EMPLEADO', 30);
    if (!noEmpleado) throw new ErrorServicio('DATOS_INVALIDOS', 'Operador no válido.');

    const edadTexto = campo(e.edad, 'Edad', 3);
    if (edadTexto && !/^\d{1,2}$/.test(edadTexto)) throw new ErrorServicio('DATOS_INVALIDOS', 'La edad debe ser un número entero.');
    const nss = campo(e.nss, 'NSS', 20);
    if (nss && !/^\d{11}$/.test(nss.replace(/[\s-]/g, ''))) {
      throw new ErrorServicio('DATOS_INVALIDOS', 'El NSS debe tener 11 dígitos.');
    }
    const fechaIngreso = fecha(e.fechaIngreso, 'Fecha de ingreso');
    if (fechaIngreso && fechaIngreso > new Date().toISOString().slice(0, 10)) {
      throw new ErrorServicio('DATOS_INVALIDOS', 'La fecha de ingreso no puede ser futura.');
    }
    const contactoEmergencia = campo(e.contactoEmergencia, 'Contacto de emergencia', 120);
    const telefonoEmergencia = telefono(e.telefonoEmergencia, 'Teléfono de emergencia');
    // Solo se puede marcar como verificado un contacto capturado.
    if (e.contactoVerificado === true && (!contactoEmergencia || !telefonoEmergencia)) {
      throw new ErrorServicio('DATOS_INVALIDOS', 'Para verificar el contacto captura nombre y teléfono de emergencia.');
    }

    await actualizarContactoOperador(noEmpleado, {
      nombre: campo(e.nombre, 'Nombre del operador', 120) ?? '',
      telefono: telefono(e.telefono, 'Teléfono'),
      fechaNacimiento: fecha(e.fechaNacimiento, 'Fecha de nacimiento'),
      edad: edadTexto ? Number(edadTexto) : null,
      licenciaFederal: campo(e.licenciaFederal, 'Licencia federal', 30),
      vigenciaLicencia: fecha(e.vigenciaLicencia, 'Vigencia de la licencia'),
      nss: nss ? nss.replace(/[\s-]/g, '') : null,
      expedienteMedico: campo(e.expedienteMedico, 'Exp. Med.', 60),
      fechaIngreso,
      contactoEmergencia,
      parentesco: campo(e.parentesco, 'Parentesco', 60),
      telefonoEmergencia,
      contactoVerificado: e.contactoVerificado === true
    });
  });
}
