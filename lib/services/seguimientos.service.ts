import 'server-only';

import type { FilaIncidencia, FilaSeguimiento } from '@/lib/types/operacion';
import type { Seguimiento } from '@/lib/types/dominio';
import { ErrorServicio, TABLAS, leerTodo, verificar } from './base';
import { puedeValidarCierre } from '@/lib/auth/areas';
import { requerirContexto } from './contexto';
import { aSeguimiento } from './mapeos';
import { registrarEventoBitacora } from './bitacora.service';
import { registrarCambio } from './auditoria.service';
import { valorLegible } from './auditoria-formato';
import { CACHE, invalidarCache } from './cache';
import { calcularProximoSeguimiento, estadosParaTipo, minutosSeguimientoDe } from './catalogos.service';
import { esCerrada } from './reglas';
import { textoDuracion } from './transferencia-reglas';
import {
  OPCIONES_GENERO_COSTO, OPCIONES_RESPONSABILIDAD, faltantesCierreAseguradora, opcionDe
} from '@/components/centro-control/tipos';

/** La incidencia ya no tiene reloj de seguimiento: estatus o estado operativo "Cerrada", o cancelada. */
function incidenciaFinalizada(estatusFila: unknown, estadoOperativo: unknown): boolean {
  const estatus = String(estatusFila ?? '').trim().toLowerCase();
  return esCerrada(estatus) || estatus.startsWith('cancelad') || estatus.startsWith('atendid') || esCerrada(estadoOperativo);
}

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
  /**
   * Estado operativo elegido (catálogo de estados por tipo de incidencia).
   * Se guarda en INCIDENCIAS.estado_operativo.
   */
  estado?: string | null;
  coordinador?: string | null;
  fechaHora?: string;
  /**
   * Datos de aseguradora capturados junto con el seguimiento. Solo se guardan en
   * INCIDENCIAS si la columna sigue vacía: una vez registrados no se sobrescriben.
   */
  noSiniestro?: string | null;
  ajustador?: string | null;
  /** Responsabilidad (Responsable / Afectado) y Generó costo (Con costo / Sin costo). */
  responsabilidad?: string | null;
  generoCosto?: string | null;
  /** El estado es obligatorio (panel "Ver seguimiento") cuando el tipo tiene estados en el catálogo. */
  exigirEstado?: boolean;
}

const vacio = (v: unknown) => v === null || v === undefined || String(v).trim() === '';

/**
 * Registra un seguimiento. La fecha límite NO se captura: se calcula con la
 * regla de tiempo de la situación o, si no tiene, la del tipo. El trigger de la base actualiza en la
 * incidencia ultimo_seguimiento_fecha/texto y proximo_seguimiento (= fecha_limite).
 *
 * Estado "Cerrada": detiene el seguimiento (estatus = 'cerrada', sin fecha
 * límite y proximo_seguimiento = null). En una incidencia ya cerrada, una nota
 * "sin cambio" no reinicia el reloj; elegir otro estado la reabre.
 */
export async function registrarSeguimiento(datos: NuevoSeguimiento): Promise<Seguimiento> {
  const ctx = await requerirContexto('editar');
  const paso = datos.siguientePaso?.trim();
  if (!paso) throw new ErrorServicio('DATOS_INVALIDOS', 'Describe el seguimiento o siguiente paso.');
  const fechaHora = datos.fechaHora ? new Date(datos.fechaHora) : new Date();
  if (Number.isNaN(fechaHora.getTime())) throw new ErrorServicio('DATOS_INVALIDOS', 'La fecha no es válida.');

  // select('*'): estado_operativo solo existe tras supabase/administrar_y_reglas_tiempo.sql.
  const incidencia = verificar(
    await ctx.op.from(TABLAS.incidencias).select('*').eq('id', datos.idIncidencia).maybeSingle(),
    'Leer incidencia'
  ) as Pick<FilaIncidencia, 'id' | 'folio' | 'INCIDENCIA' | 'NO. EMPLEADO' | 'UNIDAD' | 'viaje_codigo' | 'estatus' | 'proximo_seguimiento' | 'NO. DE SINIESTRO' | 'AJUSTADOR' | 'RESPONSABILIDAD' | 'GENERO COSTO' | 'estado_operativo' | 'area_escalamiento' | 'transferida_en' | 'atendida_area_en' | 'situacion'> | null;
  if (!incidencia) throw new ErrorServicio('NO_ENCONTRADO', 'La incidencia no existe.');

  // Estado operativo: debe existir (activo) en el catálogo del tipo.
  const estado = datos.estado?.trim() || null;
  const cierra = esCerrada(estado);
  if (!estado && datos.exigirEstado && (await estadosParaTipo(incidencia['INCIDENCIA'])).length) {
    throw new ErrorServicio('DATOS_INVALIDOS', 'Selecciona el estado de la incidencia.');
  }

  // Responsabilidad y Generó costo: solo valores del catálogo.
  const responsabilidad = datos.responsabilidad?.trim() ? opcionDe(OPCIONES_RESPONSABILIDAD, datos.responsabilidad) : null;
  const generoCosto = datos.generoCosto?.trim() ? opcionDe(OPCIONES_GENERO_COSTO, datos.generoCosto) : null;
  if (datos.responsabilidad?.trim() && !responsabilidad) throw new ErrorServicio('DATOS_INVALIDOS', 'Responsabilidad no válida.');
  if (datos.generoCosto?.trim() && !generoCosto) throw new ErrorServicio('DATOS_INVALIDOS', '"Generó costo" no es válido.');

  if (cierra && incidencia.transferida_en && !puedeValidarCierre(ctx.sesion, incidencia.area_escalamiento)) {
    throw new ErrorServicio('SIN_PERMISO', 'El cierre lo confirma un supervisor. Usa «Actualizar estado» para marcarla como Resuelta.');
  }

  // Candado de cierre: una incidencia de aseguradora/siniestro no se cierra sin sus datos completos.
  if (cierra) {
    const faltan = faltantesCierreAseguradora({
      tipo: incidencia['INCIDENCIA'] ?? null,
      noSiniestro: (vacio(incidencia['NO. DE SINIESTRO']) ? datos.noSiniestro?.trim() : incidencia['NO. DE SINIESTRO']) || null,
      ajustador: (vacio(incidencia['AJUSTADOR']) ? datos.ajustador?.trim() : incidencia['AJUSTADOR']) || null,
      responsabilidad: responsabilidad ?? incidencia['RESPONSABILIDAD'] ?? null,
      generoCosto: generoCosto ?? incidencia['GENERO COSTO'] ?? null
    });
    if (faltan.length) {
      throw new ErrorServicio('DATOS_INVALIDOS', `No se puede cerrar: completa ${faltan.join(', ')} de la aseguradora/siniestro.`);
    }
  }
  const yaFinalizada = incidenciaFinalizada(incidencia.estatus, incidencia.estado_operativo);
  const reabre = yaFinalizada && !!estado && !cierra;
  // Sin reloj: se cierra ahora, o ya estaba cerrada y no se reabre.
  const detener = cierra || (yaFinalizada && !reabre);
  if (estado) {
    const permitidos = await estadosParaTipo(incidencia['INCIDENCIA']);
    if (!permitidos.includes(estado)) throw new ErrorServicio('DATOS_INVALIDOS', 'El estado no está disponible para este tipo de incidencia.');
  }

  // Cierre directo de una incidencia que el área no había empezado a atender: cuenta como su atención.
  // La resolución (resuelta_area_en) la completa el trigger de supabase/tiempos_area.sql.
  let respuestaArea: { area: string; minutos: number; en: string } | null = null;
  const inicioArea = incidencia.transferida_en ? Date.parse(incidencia.transferida_en) : NaN;
  if (cierra && !Number.isNaN(inicioArea) && !incidencia.atendida_area_en && incidencia.area_escalamiento?.trim()) {
    const fin = Math.max(fechaHora.getTime(), inicioArea);
    respuestaArea = { area: incidencia.area_escalamiento.trim(), minutos: (fin - inicioArea) / 60_000, en: new Date(fin).toISOString() };
  }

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

  // Responsabilidad / Generó costo: se actualizan si cambiaron.
  const clasificacion: Partial<Pick<FilaIncidencia, 'RESPONSABILIDAD' | 'GENERO COSTO'>> = {};
  if (responsabilidad && opcionDe(OPCIONES_RESPONSABILIDAD, incidencia['RESPONSABILIDAD']) !== responsabilidad) {
    clasificacion['RESPONSABILIDAD'] = responsabilidad;
  }
  if (generoCosto && opcionDe(OPCIONES_GENERO_COSTO, incidencia['GENERO COSTO']) !== generoCosto) {
    clasificacion['GENERO COSTO'] = generoCosto;
  }
  if (Object.keys(clasificacion).length) {
    verificar(await ctx.op.from(TABLAS.incidencias).update(clasificacion).eq('id', incidencia.id), 'Registrar responsabilidad y costo');
  }

  const fila = {
    id_incidencia: String(incidencia.id),
    fecha_hora: fechaHora.toISOString(),
    coordinador: datos.coordinador?.trim() || ctx.sesion.nombre,
    // El estado elegido (y la atención del área) quedan también en el historial.
    siguiente_paso: `${estado ? `[${estado}] ` : ''}${paso}${respuestaArea ? `\n— Atención del área ${respuestaArea.area} registrada (${textoDuracion(respuestaArea.minutos)} desde la transferencia)` : ''}`,
    // Hora límite automática: fecha del seguimiento + regla de la situación o del tipo.
    // Cerrada: sin fecha límite (el trigger deja proximo_seguimiento en null).
    fecha_limite: detener ? null : await calcularProximoSeguimiento(incidencia['INCIDENCIA'], incidencia.situacion, fechaHora)
  };

  // El estado se guarda al final, junto a la nota: un fallo anterior no deja la incidencia cerrada.
  if (estado) {
    const cambios: Record<string, unknown> = { estado_operativo: estado };
    if (cierra) Object.assign(cambios, { estatus: 'cerrada', proximo_seguimiento: null, ...(respuestaArea ? { atendida_area_en: respuestaArea.en } : {}) });
    else if (reabre) cambios.estatus = 'abierta';
    const r = await ctx.op.from(TABLAS.incidencias).update(cambios).eq('id', incidencia.id);
    if (r.error) {
      console.error('[seguimiento] estado_operativo:', r.error.message);
      throw new ErrorServicio('BASE_DE_DATOS', 'No se pudo guardar el estado. Verifica que se ejecutó supabase/administrar_y_reglas_tiempo.sql.');
    }
  }
  const alta = await ctx.op.from(TABLAS.seguimientos).insert(fila).select('*').single();
  if (alta.error && estado) {
    // Sin nota no hay cambio de estado: se restituye el que tenía.
    const r = await ctx.op.from(TABLAS.incidencias).update({
      estado_operativo: incidencia.estado_operativo ?? null, estatus: incidencia.estatus, proximo_seguimiento: incidencia.proximo_seguimiento,
      ...(respuestaArea ? { atendida_area_en: null } : {})
    }).eq('id', incidencia.id);
    if (r.error) console.error('[seguimiento] Restituir estado:', r.error.message);
  }
  const creado = verificar(alta, 'Registrar seguimiento') as FilaSeguimiento;

  await registrarEventoBitacora({
    tipo: 'seguimiento',
    titulo: `Seguimiento ${incidencia.folio ?? ''}`.trim(),
    detalle: estado ? `[${estado}] ${paso}` : paso,
    noEmpleado: incidencia['NO. EMPLEADO'] != null ? String(incidencia['NO. EMPLEADO']) : null,
    unidadEco: incidencia['UNIDAD'],
    viajeCodigo: incidencia.viaje_codigo,
    incidenciaId: String(incidencia.id)
  }, { silencioso: true });

  const nombreInc = [incidencia.folio ?? String(incidencia.id), incidencia['INCIDENCIA']].filter(Boolean).join(' · ');
  await registrarCambio(cierra ? 'incidencia_cerrada' : 'seguimiento_registrado',
    cierra
      ? `Se cerró la incidencia ${nombreInc} — “${valorLegible(paso)}”`
      : `Seguimiento a la incidencia ${nombreInc}${estado ? ` · estado ${estado}` : ''}${reabre ? ' (reabierta)' : ''}${respuestaArea ? ` · atención del área ${respuestaArea.area} en ${textoDuracion(respuestaArea.minutos)}` : ''}: “${valorLegible(paso)}”`,
    {
      tabla: TABLAS.seguimientos, registroId: creado.id,
      datos: {
        folio: incidencia.folio, incidencia_id: String(incidencia.id), estado, siniestro_registrado: !!aseguradora['NO. DE SINIESTRO'],
        ...(respuestaArea ? { area_atendio: respuestaArea.area, minutos_respuesta_area: Math.round(respuestaArea.minutos) } : {})
      }
    });

  invalidarCache(CACHE.operacion);
  return aSeguimiento(creado);
}

export interface OpcionesSeguimiento {
  /** Estados activos disponibles para el tipo de la incidencia. */
  estados: string[];
  /** INCIDENCIAS.estado_operativo (null si no hay o falta la columna). */
  estadoActual: string | null;
  /** Regla de tiempo de la situación o del tipo (minutos). */
  reglaMinutos: number;
  /** Estatus o estado "Cerrada" (o cancelada): el seguimiento ya no tiene reloj. */
  finalizada: boolean;
  /** Historial de estados del área, del más reciente al más antiguo (vacío si falta supabase/tiempos_area.sql). */
  avances: AvanceArea[];
}

/** Cambio de estado registrado por la base (tabla incidencia_avances). */
export interface AvanceArea {
  id: number;
  area: string | null;
  usuario_nombre: string | null;
  estado_anterior: string | null;
  estado_nuevo: string;
  cambiado_en: string;
}

/** Datos del formulario del panel SEGUIMIENTO: estados por tipo y regla de tiempo. */
export async function opcionesSeguimiento(idIncidencia: string): Promise<OpcionesSeguimiento> {
  const ctx = await requerirContexto();
  // select('*'): estado_operativo solo existe tras supabase/administrar_y_reglas_tiempo.sql.
  const fila = verificar(
    await ctx.op.from(TABLAS.incidencias).select('*').eq('id', idIncidencia).maybeSingle(),
    'Leer incidencia'
  ) as (Record<string, unknown> & { INCIDENCIA?: string | null; situacion?: string | null }) | null;
  if (!fila) throw new ErrorServicio('NO_ENCONTRADO', 'La incidencia no existe.');
  const tipo = fila['INCIDENCIA'] ?? null;
  const [estados, minutos, avances] = await Promise.all([
    estadosParaTipo(tipo), minutosSeguimientoDe(tipo, fila.situacion),
    ctx.op.from(TABLAS.avances).select('id,area,usuario_nombre,estado_anterior,estado_nuevo,cambiado_en')
      .eq('incidencia_id', idIncidencia).order('id', { ascending: false })
  ]);
  if (avances.error) console.error('[seguimiento] incidencia_avances:', avances.error.message);
  const actual = typeof fila.estado_operativo === 'string' && fila.estado_operativo.trim() ? fila.estado_operativo.trim() : null;
  const puedeCerrar = !fila.transferida_en || puedeValidarCierre(ctx.sesion, fila.area_escalamiento as string | null);
  return {
    estados: puedeCerrar ? estados : estados.filter((e) => !esCerrada(e)), estadoActual: actual, reglaMinutos: minutos,
    finalizada: incidenciaFinalizada(fila.estatus, fila.estado_operativo),
    avances: (avances.data ?? []) as AvanceArea[]
  };
}
