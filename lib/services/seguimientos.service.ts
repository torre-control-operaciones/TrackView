import 'server-only';

import type { FilaIncidencia, FilaSeguimiento } from '@/lib/types/operacion';
import type { Seguimiento } from '@/lib/types/dominio';
import { ErrorServicio, TABLAS, leerTodo, verificar } from './base';
import { requerirContexto } from './contexto';
import { aSeguimiento } from './mapeos';
import { registrarEventoBitacora } from './bitacora.service';
import { CACHE, invalidarCache } from './cache';

/** Columnas que lee aSeguimiento (en lugar de `select('*')`). */
const COLUMNAS_SEGUIMIENTO = 'id,id_incidencia,fecha_hora,coordinador,siguiente_paso,fecha_limite,creado_por';

/** Línea de tiempo de una incidencia (más reciente primero). */
export async function listarSeguimientos(idIncidencia: string): Promise<Seguimiento[]> {
  const ctx = await requerirContexto();
  const filas = verificar(
    await ctx.op.from(TABLAS.seguimientos).select(COLUMNAS_SEGUIMIENTO)
      .eq('id_incidencia', idIncidencia)
      .order('fecha_hora', { ascending: false }),
    'Leer SEGUIMIENTOS'
  ) as FilaSeguimiento[];
  return filas.map(aSeguimiento);
}

/** Seguimientos de varias incidencias (Ficha 360, Evaluación). */
export async function listarSeguimientosDe(idsIncidencia: string[]): Promise<Seguimiento[]> {
  if (!idsIncidencia.length) return [];
  const ctx = await requerirContexto();
  const salida: Seguimiento[] = [];
  // Lotes para no exceder la longitud de URL de PostgREST.
  for (let i = 0; i < idsIncidencia.length; i += 150) {
    const lote = idsIncidencia.slice(i, i + 150);
    const filas = await leerTodo<FilaSeguimiento>(
      (a, b) => ctx.op.from(TABLAS.seguimientos).select(COLUMNAS_SEGUIMIENTO).in('id_incidencia', lote)
        .order('fecha_hora', { ascending: false }).range(a, b),
      'Leer SEGUIMIENTOS'
    );
    salida.push(...filas.map(aSeguimiento));
  }
  return salida.sort((a, b) => b.fechaHora.localeCompare(a.fechaHora));
}

export interface NuevoSeguimiento {
  idIncidencia: string;
  siguientePaso: string;
  /** Próxima fecha/hora límite (ISO). Alimenta INCIDENCIAS.proximo_seguimiento. */
  fechaLimite?: string | null;
  coordinador?: string | null;
  fechaHora?: string;
  /**
   * Datos de aseguradora capturados junto con el seguimiento. Solo se guardan en
   * INCIDENCIAS si la columna sigue vacía: una vez registrados no se sobrescriben.
   */
  noSiniestro?: string | null;
  ajustador?: string | null;
}

const vacio = (v: unknown) => v === null || v === undefined || String(v).trim() === '';

/**
 * Registra un seguimiento. El trigger de la base actualiza en la incidencia
 * ultimo_seguimiento_fecha/texto y proximo_seguimiento.
 */
export async function registrarSeguimiento(datos: NuevoSeguimiento): Promise<Seguimiento> {
  const ctx = await requerirContexto('editar');
  const paso = datos.siguientePaso?.trim();
  if (!paso) throw new ErrorServicio('DATOS_INVALIDOS', 'Describe el seguimiento o siguiente paso.');
  if (datos.fechaLimite && Number.isNaN(new Date(datos.fechaLimite).getTime())) {
    throw new ErrorServicio('DATOS_INVALIDOS', 'La fecha límite no es válida.');
  }

  const incidencia = verificar(
    await ctx.op.from(TABLAS.incidencias)
      .select('id, folio, "NO. EMPLEADO", "UNIDAD", viaje_codigo, estatus, "NO. DE SINIESTRO", "AJUSTADOR"')
      .eq('id', datos.idIncidencia).maybeSingle(),
    'Leer incidencia'
  ) as Pick<FilaIncidencia, 'id' | 'folio' | 'NO. EMPLEADO' | 'UNIDAD' | 'viaje_codigo' | 'estatus' | 'NO. DE SINIESTRO' | 'AJUSTADOR'> | null;
  if (!incidencia) throw new ErrorServicio('NO_ENCONTRADO', 'La incidencia no existe.');

  // No. de siniestro y ajustador: se escriben una sola vez (solo si la columna está vacía).
  const siniestro = datos.noSiniestro?.trim().slice(0, 100) || null;
  const ajustador = datos.ajustador?.trim().slice(0, 150) || null;
  const aseguradora: Partial<Pick<FilaIncidencia, 'NO. DE SINIESTRO' | 'AJUSTADOR'>> = {};
  if (siniestro && vacio(incidencia['NO. DE SINIESTRO'])) aseguradora['NO. DE SINIESTRO'] = siniestro;
  if (ajustador && vacio(incidencia['AJUSTADOR'])) aseguradora['AJUSTADOR'] = ajustador;
  if (Object.keys(aseguradora).length) {
    let consulta = ctx.op.from(TABLAS.incidencias).update(aseguradora).eq('id', incidencia.id);
    // Candado ante dos capturas simultáneas: solo se actualiza si sigue vacía.
    if (aseguradora['NO. DE SINIESTRO']) consulta = consulta.or('"NO. DE SINIESTRO".is.null,"NO. DE SINIESTRO".eq.""');
    if (aseguradora['AJUSTADOR']) consulta = consulta.or('"AJUSTADOR".is.null,"AJUSTADOR".eq.""');
    const actualizadas = verificar(await consulta.select('id'), 'Registrar datos de aseguradora') as { id: unknown }[];
    if (!actualizadas.length) {
      throw new ErrorServicio('DATOS_INVALIDOS', 'El número de siniestro o el ajustador ya fueron registrados por alguien más. Vuelve a abrir el seguimiento.');
    }
  }

  const fila = {
    id_incidencia: String(incidencia.id),
    fecha_hora: datos.fechaHora ?? new Date().toISOString(),
    coordinador: datos.coordinador?.trim() || ctx.sesion.nombre,
    siguiente_paso: paso,
    fecha_limite: datos.fechaLimite || null
  };
  const creado = verificar(
    await ctx.op.from(TABLAS.seguimientos).insert(fila).select('*').single(),
    'Registrar seguimiento'
  ) as FilaSeguimiento;

  await registrarEventoBitacora({
    tipo: 'seguimiento',
    titulo: `Seguimiento ${incidencia.folio ?? ''}`.trim(),
    detalle: paso,
    noEmpleado: incidencia['NO. EMPLEADO'] != null ? String(incidencia['NO. EMPLEADO']) : null,
    unidadEco: incidencia['UNIDAD'],
    viajeCodigo: incidencia.viaje_codigo,
    incidenciaId: String(incidencia.id)
  }, { silencioso: true });

  invalidarCache(CACHE.operacion);
  return aSeguimiento(creado);
}
