import 'server-only';

import { crearAdminOperacion } from '@/lib/supabase/operacion';
import { fechaHoraCompletaOperacion } from '@/lib/utils/formato';
import { formatearNombreOperador } from '@/lib/utils/nombres';
import {
  normalizarCampos, plantillasAplicables, separarEstado,
  type DatosPlantilla, type DatosReporte, type PlantillaReporte
} from '@/lib/reportes/plantillas';
import { fechaIncidencia } from '@/components/ficha-360/comunes';
import { ErrorServicio, TABLAS, texto, verificar } from './base';
import { requerirContexto } from './contexto';
import { registrarCambio } from './auditoria.service';
import { buscarTipoIncidencia } from './catalogos.service';
import { limpiar } from './admin.service';
import { obtenerIncidencia } from './incidencias.service';

/** Plantillas del reporte PDF por incidencia (supabase/plantillas_reporte.sql). */

const MENSAJE_SQL = 'Falta ejecutar supabase/plantillas_reporte.sql en la base de Operación.';

function faltaTabla(e: { code?: string } | null): boolean {
  return e?.code === 'PGRST205' || e?.code === '42P01';
}

function aPlantilla(f: Record<string, unknown>): PlantillaReporte {
  return {
    id: String(f.id),
    nombre: texto(f.nombre) ?? 'Sin nombre',
    tipoCodigo: texto(f.tipo_incidencia_codigo),
    titulo: texto(f.encabezado_titulo) ?? 'Reporte de incidencia',
    subtitulo: texto(f.subtitulo_empresa) ?? '',
    campos: normalizarCampos(f.campos_iniciales),
    mostrarSeguimientos: f.mostrar_seguimientos !== false,
    textoPie: texto(f.texto_pie) ?? '',
    incluirFirma: f.incluir_firma === true,
    activa: f.activa === true
  };
}

/** Todas las plantillas (Administrar). null = la tabla aún no existe. */
export async function listarPlantillasReporte(): Promise<PlantillaReporte[] | null> {
  await requerirContexto('administrar');
  const r = await crearAdminOperacion().from(TABLAS.plantillasReporte).select('*').order('nombre');
  if (faltaTabla(r.error)) return null;
  return (verificar(r, 'Leer plantillas de reporte') as Record<string, unknown>[]).map(aPlantilla);
}

async function validar(d: DatosPlantilla) {
  const opcional = (v: unknown, nombre: string, max: number) => limpiar(v ?? '', nombre, 0, max) || null;
  const tipo = d?.tipoCodigo ? await buscarTipoIncidencia(String(d.tipoCodigo)) : null;
  if (d?.tipoCodigo && !tipo) throw new ErrorServicio('DATOS_INVALIDOS', 'El tipo de incidencia ya no existe. Elige otro.');
  const campos = normalizarCampos(d?.campos);
  if (!campos.length && d?.mostrarSeguimientos !== true) {
    throw new ErrorServicio('DATOS_INVALIDOS', 'Elige al menos un campo o incluye la cronología de seguimientos.');
  }
  return {
    nombre: limpiar(d?.nombre, 'Nombre', 2, 80),
    tipo_incidencia_codigo: tipo?.codigo ?? null,
    encabezado_titulo: limpiar(d?.titulo, 'Título del documento', 2, 90),
    subtitulo_empresa: opcional(d?.subtitulo, 'Subtítulo', 120),
    campos_iniciales: campos,
    mostrar_seguimientos: d?.mostrarSeguimientos === true,
    texto_pie: opcional(d?.textoPie, 'Texto de pie de página', 300),
    incluir_firma: d?.incluirFirma === true,
    activa: d?.activa === true
  };
}

/** Alta (id null) o edición. */
export async function guardarPlantillaReporte(id: string | null, d: DatosPlantilla): Promise<void> {
  await requerirContexto('administrar');
  const fila = await validar(d);
  const tabla = crearAdminOperacion().from(TABLAS.plantillasReporte);
  const r = id
    ? await tabla.update({ ...fila, actualizado_en: new Date().toISOString() }).eq('id', id).select('id')
    : await tabla.insert(fila).select('id');
  if (faltaTabla(r.error)) throw new ErrorServicio('DATOS_INVALIDOS', MENSAJE_SQL);
  const guardadas = verificar(r, 'Guardar plantilla de reporte') as { id: unknown }[];
  if (!guardadas.length) throw new ErrorServicio('NO_ENCONTRADO', 'La plantilla ya no existe.');
  await registrarCambio(id ? 'plantilla_editada' : 'plantilla_creada',
    `${id ? 'Edición de la' : 'Nueva'} plantilla de reporte “${fila.nombre}”`,
    { tabla: TABLAS.plantillasReporte, registroId: String(guardadas[0].id), datos: fila });
}

export async function activarPlantillaReporte(id: string, activa: boolean): Promise<void> {
  await requerirContexto('administrar');
  const filas = verificar(
    await crearAdminOperacion().from(TABLAS.plantillasReporte)
      .update({ activa, actualizado_en: new Date().toISOString() }).eq('id', id).select('nombre'),
    'Cambiar estatus de la plantilla'
  ) as { nombre: string }[];
  if (!filas.length) throw new ErrorServicio('NO_ENCONTRADO', 'La plantilla ya no existe.');
  await registrarCambio('plantilla_editada', `Se ${activa ? 'activó' : 'desactivó'} la plantilla de reporte “${filas[0].nombre}”`,
    { tabla: TABLAS.plantillasReporte, registroId: id, datos: { activa } });
}

export async function eliminarPlantillaReporte(id: string): Promise<void> {
  await requerirContexto('administrar');
  const filas = verificar(
    await crearAdminOperacion().from(TABLAS.plantillasReporte).delete().eq('id', id).select('nombre'),
    'Eliminar plantilla de reporte'
  ) as { nombre: string }[];
  if (!filas.length) throw new ErrorServicio('NO_ENCONTRADO', 'La plantilla ya no existe.');
  await registrarCambio('plantilla_eliminada', `Se eliminó la plantilla de reporte “${filas[0].nombre}”`,
    { tabla: TABLAS.plantillasReporte, registroId: id });
}

/** Incidencia completa + todos sus SEGUIMIENTOS (del primero al último) + plantillas que aplican a su tipo. */
export async function datosReporteIncidencia(idIncidencia: string): Promise<{ datos: DatosReporte; plantillas: PlantillaReporte[] }> {
  const ctx = await requerirContexto();
  const [detalle, r] = await Promise.all([
    obtenerIncidencia(idIncidencia),
    ctx.op.from(TABLAS.plantillasReporte).select('*').eq('activa', true).order('nombre')
  ]);
  if (!detalle) throw new ErrorServicio('NO_ENCONTRADO', 'La incidencia no existe.');
  // Sin la tabla se usa la plantilla estándar integrada.
  const filas = faltaTabla(r.error) ? [] : verificar(r, 'Leer plantillas de reporte') as Record<string, unknown>[];
  const { incidencia: i, seguimientos } = detalle;
  const operador = formatearNombreOperador(i.operadorFicha?.nombre ?? i.operador);

  return {
    plantillas: plantillasAplicables(filas.map(aPlantilla), (await buscarTipoIncidencia(i.tipo))?.codigo ?? null),
    datos: {
      folio: i.folio ?? 'Sin folio',
      estado: i.estatus === 'abierta' && i.estadoOperativo ? `${i.estadoVisual} · ${i.estadoOperativo}` : i.estadoVisual,
      emitido: fechaHoraCompletaOperacion(new Date().toISOString()) ?? '',
      operador,
      valores: {
        tipo: i.tipo,
        fecha_hora: fechaIncidencia(i.fecha, i.hora, i.creadoEn),
        prioridad: i.prioridad,
        area: i.areaEscalamiento,
        reporta: i.reporta,
        contesto: i.contesto,
        operador,
        no_empleado: i.noEmpleado,
        tracto: i.unidadFicha?.eco ?? i.unidad,
        remolques: [i.remolque1Ficha?.eco ?? i.remolque1, i.remolque2Ficha?.eco ?? i.remolque2].filter(Boolean).join(' / ') || null,
        ubicacion: i.ubicacion,
        coordenadas: i.coordenadas,
        no_siniestro: i.noSiniestro,
        ajustador: i.ajustador,
        responsabilidad: i.responsabilidad,
        genero_costo: i.generoCosto,
        comentarios: i.comentarios
      },
      seguimientos: seguimientos.toReversed().map((s) => {
        const { estado, detalle: actualizacion } = separarEstado(s.siguientePaso);
        return { fecha: fechaHoraCompletaOperacion(s.fechaHora) ?? '—', estado, usuario: s.coordinador, detalle: actualizacion };
      })
    }
  };
}
