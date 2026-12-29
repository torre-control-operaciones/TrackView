'use server';

import { revalidatePath } from 'next/cache';
import {
  ErrorServicio, catalogosNuevaIncidencia, crearIncidencia, listarOpciones, listarSituaciones, listarTiposIncidencia
} from '@/lib/services';
import { situacionesDeTipo } from '@/lib/services/catalogos-reglas';
import {
  OPCIONES_CONTESTO, type CatalogosNuevaIncidencia, type EnvioNuevaIncidencia,
  type ResultadoNuevaIncidencia
} from '@/lib/types/bitacoras';

/**
 * Acciones de servidor del formulario reutilizable "Nueva incidencia".
 * Toda la validación de permisos vive en lib/services (requerirContexto).
 */

function mensajeDe(error: unknown): string {
  if (error instanceof ErrorServicio) {
    if (error.codigo === 'BASE_DE_DATOS') {
      console.error('[incidencias]', error.message, error.detalle);
      return 'No se pudo guardar en la base de datos. Intenta de nuevo.';
    }
    return error.message;
  }
  console.error('[incidencias] Error inesperado:', error);
  return 'Ocurrió un error inesperado. Intenta de nuevo.';
}

/** Catálogos del formulario (para pantallas que no los precargan). */
export async function cargarCatalogosNuevaIncidencia(): Promise<CatalogosNuevaIncidencia> {
  return catalogosNuevaIncidencia();
}

/** Texto recortado; '' -> null. Rechaza valores no textuales o demasiado largos. */
function campo(valor: unknown, nombre: string, max: number): string | null {
  if (valor === null || valor === undefined) return null;
  if (typeof valor !== 'string') throw new ErrorServicio('DATOS_INVALIDOS', `${nombre} no es válido.`);
  const t = valor.trim();
  if (t.length > max) throw new ErrorServicio('DATOS_INVALIDOS', `${nombre} excede ${max} caracteres.`);
  return t || null;
}

function fechaValida(v: string | null): v is string {
  if (!v || !/^\d{4}-\d{2}-\d{2}$/.test(v)) return false;
  const d = new Date(`${v}T00:00:00Z`);
  return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === v;
}

function coordenadasValidas(v: string): boolean {
  const m = v.match(/^\s*(-?\d{1,2}(?:\.\d+)?)\s*,\s*(-?\d{1,3}(?:\.\d+)?)\s*$/);
  if (!m) return false;
  const lat = Number(m[1]);
  const lng = Number(m[2]);
  return Math.abs(lat) <= 90 && Math.abs(lng) <= 180;
}

/**
 * Guarda en INCIDENCIAS (el trigger asigna el folio consecutivo INC-####),
 * crea el evento en bitacora_eventos (lo hace crearIncidencia) y revalida
 * todas las pantallas del panel. Las demás sesiones se actualizan por Realtime.
 */
export async function registrarNuevaIncidencia(entrada: EnvioNuevaIncidencia): Promise<ResultadoNuevaIncidencia> {
  try {
    if (!entrada || typeof entrada !== 'object') throw new ErrorServicio('DATOS_INVALIDOS', 'Datos inválidos.');

    const noEmpleado = campo(entrada.noEmpleado, 'NO. EMPLEADO', 30);
    const tipo = campo(entrada.tipo, 'Tipo de incidencia', 120);
    const situacion = campo(entrada.situacion, 'Situación', 80);
    const fecha = campo(entrada.fecha, 'Fecha', 10);
    const hora = campo(entrada.hora, 'Hora', 5);
    const coordenadas = campo(entrada.coordenadas, 'Coordenadas', 60);
    const reporta = campo(entrada.reporta, 'Reportado por', 60);
    // ¿Op Contestó? solo aplica cuando reporta alguien distinto al operador.
    const reportaOperador = (reporta ?? '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toUpperCase() === 'OPERADOR';
    const contesto = reportaOperador ? null : campo(entrada.contesto, '¿Contestó?', 20);
    const reportaNombre = reportaOperador ? null : campo(entrada.reportaNombre, 'Nombre de quien reporta', 120);
    const ubicacion = campo(entrada.ubicacion, 'Ubicación', 200);
    const unidad = campo(entrada.unidad, 'Unidad', 40);
    const comentarios = campo(entrada.comentarios, 'Comentarios', 2000);
    const origen = campo(entrada.origen, 'Origen', 120);
    const destino = campo(entrada.destino, 'Destino', 120);

    if (!noEmpleado) throw new ErrorServicio('DATOS_INVALIDOS', 'Selecciona un operador.');
    if (!tipo) throw new ErrorServicio('DATOS_INVALIDOS', 'Selecciona el tipo de incidencia.');
    if (!fechaValida(fecha)) throw new ErrorServicio('DATOS_INVALIDOS', 'La fecha no es válida.');
    if (!hora || !/^([01]\d|2[0-3]):[0-5]\d$/.test(hora)) throw new ErrorServicio('DATOS_INVALIDOS', 'La hora no es válida.');
    const faltan = [!ubicacion && 'Ubicación', !unidad && 'Unidad', !comentarios && 'Comentarios'].filter(Boolean);
    if (faltan.length) throw new ErrorServicio('DATOS_INVALIDOS', `Completa los campos obligatorios: ${faltan.join(', ')}.`);
    if (!origen !== !destino) throw new ErrorServicio('DATOS_INVALIDOS', 'Captura Origen y Destino, o deja ambos vacíos.');
    if (contesto && !(OPCIONES_CONTESTO as readonly string[]).includes(contesto)) {
      throw new ErrorServicio('DATOS_INVALIDOS', 'Valor de "¿Contestó?" no válido.');
    }
    if (coordenadas && !coordenadasValidas(coordenadas)) {
      throw new ErrorServicio('DATOS_INVALIDOS', 'Las coordenadas deben tener el formato "lat, lng".');
    }

    // El tipo, su situación y "Reportado por" deben existir en los catálogos.
    const [tipos, situaciones, opcionesReporta] = await Promise.all([listarTiposIncidencia(), listarSituaciones(), listarOpciones('reporta')]);
    const tipoCatalogo = tipos.find((t) => t.descripcion === tipo);
    if (tipos.length && !tipoCatalogo) {
      throw new ErrorServicio('DATOS_INVALIDOS', 'El tipo de incidencia no está en el catálogo.');
    }
    // Si el catálogo cambió con el formulario abierto, el usuario no ve la lista vigente: se le pide recargar.
    const opcionesSituacion = situacionesDeTipo(situaciones, tipoCatalogo?.codigo);
    if (opcionesSituacion.length && !situacion) {
      throw new ErrorServicio('DATOS_INVALIDOS', 'Este tipo de incidencia requiere una Situación. Si no ves el campo, recarga la página.');
    }
    if (situacion && !opcionesSituacion.includes(situacion)) {
      throw new ErrorServicio('DATOS_INVALIDOS', 'La Situación ya no está disponible para este tipo. Recarga la página y elige otra.');
    }
    if (!reporta && opcionesReporta.length) throw new ErrorServicio('DATOS_INVALIDOS', 'Completa el campo obligatorio: Reportado por.');
    if (reporta && opcionesReporta.length && !opcionesReporta.includes(reporta)) {
      throw new ErrorServicio('DATOS_INVALIDOS', '"Reportado por" no está en el catálogo.');
    }

    const incidencia = await crearIncidencia({
      noEmpleado,
      tipo,
      // undefined: no se envía la columna (puede faltar supabase/situaciones_incidencia.sql).
      situacion: situacion ?? undefined,
      fecha,
      hora,
      unidad,
      viajeCodigo: campo(entrada.viajeCodigo, 'Viaje', 40),
      ubicacion,
      contesto,
      reporta,
      // undefined: no se envía la columna (puede faltar supabase/reporta_nombre_y_cierre.sql).
      reportaNombre: reportaNombre ?? undefined,
      comentarios,
      remolque1: campo(entrada.remolque1, 'Remolque 1', 40),
      remolque2: campo(entrada.remolque2, 'Remolque 2', 40),
      coordenadas,
      prioridad: tipoCatalogo?.critica ? 'Crítica' : 'Media',
      estatus: 'abierta'
    }, origen && destino ? { origen, destino } : null);

    // Bitácoras, Incidencias, Centro de control y Ficha 360 viven bajo el layout del panel.
    revalidatePath('/', 'layout');
    return { ok: true, id: incidencia.id, folio: incidencia.folio, aviso: incidencia.aviso };
  } catch (error) {
    return { ok: false, error: mensajeDe(error) };
  }
}
