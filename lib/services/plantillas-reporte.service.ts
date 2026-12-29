import 'server-only';

import { crearAdminOperacion } from '@/lib/supabase/operacion';
import { fechaHoraCompletaOperacion } from '@/lib/utils/formato';
import { formatearNombreOperador } from '@/lib/utils/nombres';
import {
  FIRMANTES_SANCION, PLANTILLA_ESTANDAR, PLANTILLA_OPERADOR, PLANTILLA_SANCION,
  normalizarBloques, normalizarCampos, plantillasAplicables, plantillasOperador, plantillasSancion, separarEstado,
  type DatosExpediente, type DatosPlantilla, type DatosReporte, type Firmantes, type PlantillaReporte
} from '@/lib/reportes/plantillas';
import type { DatosEvento } from '@/lib/reportes/excel-evento';
import { compararIncidenciasRecientes, mesesCumplidos } from '@/lib/utils/fechas';
import { PERIODOS_EVALUACION, esSancion, evaluarOperador } from '@/lib/utils/evaluacion-operador';
import { etiquetaEmpleado } from '@/lib/types/bitacoras';
import type { IncidenciaCruzada } from '@/lib/types/dominio';
import { aFechaInput, antiguedadDesde, fechaIncidencia, formatoFecha } from '@/components/ficha-360/comunes';
import { ErrorServicio, TABLAS, texto, verificar } from './base';
import { requerirContexto } from './contexto';
import { registrarCambio } from './auditoria.service';
import { buscarTipoIncidencia } from './catalogos.service';
import { tipoConSituacion } from './catalogos-reglas';
import { limpiar } from './admin.service';
import { obtenerFicha360 } from './ficha360.service';
import { obtenerIncidencia } from './incidencias.service';
import { obtenerViaje } from './viajes.service';

/** Plantillas de los reportes PDF por incidencia, por operador y de sanción laboral (supabase/plantillas_reporte.sql). */

const MENSAJE_SQL = 'Falta ejecutar supabase/plantillas_reporte.sql en la base de Operación.';

function faltaTabla(e: { code?: string } | null): boolean {
  return e?.code === 'PGRST205' || e?.code === '42P01';
}

/** La base aún no tiene la columna "alcance" (versión anterior del script). */
function faltaAlcance(e: { code?: string } | null): boolean {
  return e?.code === 'PGRST204' || e?.code === '42703';
}

function aFirmantes(v: unknown): Firmantes {
  const guardados = (v ?? {}) as Record<string, unknown>;
  return Object.fromEntries(FIRMANTES_SANCION.map(({ clave }) => [clave, texto(guardados[clave]) ?? ''])) as Firmantes;
}

function aPlantilla(f: Record<string, unknown>): PlantillaReporte {
  const base = [PLANTILLA_OPERADOR, PLANTILLA_SANCION].find((p) => p.alcance === f.alcance) ?? PLANTILLA_ESTANDAR;
  const { alcance } = base;
  return {
    id: String(f.id),
    alcance,
    nombre: texto(f.nombre) ?? 'Sin nombre',
    tipoCodigo: texto(f.tipo_incidencia_codigo),
    titulo: texto(f.encabezado_titulo) ?? base.titulo,
    subtitulo: texto(f.subtitulo_empresa) ?? '',
    campos: alcance === 'incidencia' ? normalizarCampos(f.campos_iniciales) : [],
    bloques: alcance === 'operador' ? normalizarBloques(f.campos_iniciales) : [],
    firmantes: aFirmantes(f.firmantes),
    mostrarSeguimientos: alcance === 'incidencia' && f.mostrar_seguimientos !== false,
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
  const operador = d?.alcance === 'operador';
  const sancion = d?.alcance === 'sancion';
  const incidencia = !operador && !sancion;
  const tipo = incidencia && d?.tipoCodigo ? await buscarTipoIncidencia(String(d.tipoCodigo)) : null;
  if (incidencia && d?.tipoCodigo && !tipo) throw new ErrorServicio('DATOS_INVALIDOS', 'El tipo de incidencia ya no existe. Elige otro.');
  const campos = operador ? normalizarBloques(d?.bloques) : incidencia ? normalizarCampos(d?.campos) : [];
  if (operador && !campos.length) throw new ErrorServicio('DATOS_INVALIDOS', 'Elige al menos un bloque del expediente.');
  if (incidencia && !campos.length && d?.mostrarSeguimientos !== true) {
    throw new ErrorServicio('DATOS_INVALIDOS', 'Elige al menos un campo o incluye la cronología de seguimientos.');
  }
  return {
    // Solo se envían donde aplican: las demás se guardan aunque falten las columnas.
    ...(operador ? { alcance: 'operador' } : {}),
    ...(sancion ? {
      alcance: 'sancion',
      firmantes: Object.fromEntries(FIRMANTES_SANCION.map((f) => [f.clave, opcional(d.firmantes?.[f.clave], f.puesto, 60) ?? '']))
    } : {}),
    nombre: limpiar(d?.nombre, 'Nombre', 2, 80),
    tipo_incidencia_codigo: tipo?.codigo ?? null,
    encabezado_titulo: limpiar(d?.titulo, 'Título del documento', 2, 90),
    subtitulo_empresa: opcional(d?.subtitulo, 'Subtítulo', 120),
    campos_iniciales: campos,
    mostrar_seguimientos: incidencia && d?.mostrarSeguimientos === true,
    texto_pie: opcional(d?.textoPie, 'Texto de pie de página', 300),
    incluir_firma: sancion || d?.incluirFirma === true,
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
  if (faltaTabla(r.error) || faltaAlcance(r.error)) throw new ErrorServicio('DATOS_INVALIDOS', MENSAJE_SQL);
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

/** Plantillas activas (todos los usuarios con sesión). Sin la tabla se usan las estándar integradas. */
async function plantillasActivas(): Promise<PlantillaReporte[]> {
  const { op } = await requerirContexto();
  const r = await op.from(TABLAS.plantillasReporte).select('*').eq('activa', true).order('nombre');
  return faltaTabla(r.error) ? [] : (verificar(r, 'Leer plantillas de reporte') as Record<string, unknown>[]).map(aPlantilla);
}

/** Plantillas de sanción laboral que se pueden usar. */
export async function listarPlantillasSancion(): Promise<PlantillaReporte[]> {
  return plantillasSancion(await plantillasActivas());
}

const equipo = (i: IncidenciaCruzada) => ({
  tracto: i.unidadFicha?.eco ?? i.unidad,
  remolques: [i.remolque1Ficha?.eco ?? i.remolque1, i.remolque2Ficha?.eco ?? i.remolque2].filter(Boolean).join(' / ') || null
});

/** Ficha 360 del operador con formato para el expediente + plantillas de operador activas. */
export async function datosReporteOperador(noEmpleado: string, dias: number): Promise<{ datos: DatosExpediente; plantillas: PlantillaReporte[] }> {
  const periodo = PERIODOS_EVALUACION.find((p) => p.dias === dias);
  if (!periodo) throw new ErrorServicio('DATOS_INVALIDOS', 'Período de evaluación no válido.');
  const [ficha, plantillas] = await Promise.all([obtenerFicha360(noEmpleado), plantillasActivas()]);
  if (!ficha) throw new ErrorServicio('NO_ENCONTRADO', 'El operador no existe.');
  const { operador: o } = ficha;
  const dia = (v: string | null) => (v ? formatoFecha(v, { hora: false }) : null);
  const incidencias = [...ficha.incidencias].sort(compararIncidenciasRecientes);
  const evaluacion = evaluarOperador(ficha, dias);

  return {
    plantillas: plantillasOperador(plantillas),
    datos: {
      noEmpleado: etiquetaEmpleado(o.noEmpleado),
      nombre: formatearNombreOperador(o.nombre),
      estatus: o.estatus,
      emitido: fechaHoraCompletaOperacion(new Date().toISOString()) ?? '',
      generales: [
        ['Teléfono', o.telefono],
        ['Fecha de nacimiento', dia(o.fechaNacimiento)],
        ['Edad', o.edad && /^\d+$/.test(o.edad) ? `${o.edad} años` : o.edad],
        ['Fecha de ingreso', dia(o.fechaIngreso)],
        ['Antigüedad', antiguedadDesde(aFechaInput(o.fechaIngreso)) ?? o.antiguedad]
      ],
      licencia: [['Licencia federal', o.licenciaFederal], ['Vigencia', dia(o.vigenciaLicencia)], ['NSS', o.nss], ['Exp. Med.', o.expedienteMedico]],
      emergencia: [
        ['Contacto', o.contactoEmergencia], ['Parentesco', o.parentesco], ['Teléfono', o.telefonoEmergencia],
        ['Verificado', o.contactoVerificado ? 'Sí' : 'No']
      ],
      sanciones: incidencias.filter(esSancion).map((i) => ({
        folio: i.folio ?? 'Sin folio', fecha: fechaIncidencia(i.fecha, i.hora, i.creadoEn), motivo: i.comentarios?.trim() || i.tipo || 'Sin descripción.'
      })),
      evaluacion: {
        periodo: periodo.nombre,
        generales: [
          ['Incidencias', String(evaluacion.incidencias)], ['Seguimientos registrados', String(evaluacion.seguimientos)],
          ['Viajes finalizados', String(evaluacion.viajes)]
        ],
        kpis: evaluacion.kpis.map((k) => ({ titulo: k.titulo, valor: k.valor, detalle: k.detalle.join('\n') + (k.destacado ?? '') }))
      },
      incidencias: incidencias.map((i) => {
        const { tracto, remolques } = equipo(i);
        return {
          folio: i.folio ?? 'Sin folio',
          tipo: i.tipo?.trim() || 'Sin tipo',
          situacion: i.situacion ?? null,
          fecha: fechaIncidencia(i.fecha, i.hora, i.creadoEn),
          equipo: [tracto, remolques].filter(Boolean).join(' / ') || null,
          ubicacion: i.ubicacion,
          prioridad: i.prioridad,
          estado: i.estadoVisual,
          siniestro: [i.noSiniestro, i.generoCosto].filter(Boolean).join(' / ') || null
        };
      })
    }
  };
}

/** Incidencia completa + todos sus SEGUIMIENTOS (del primero al último) + plantillas que aplican a su tipo. */
export async function datosReporteIncidencia(idIncidencia: string): Promise<{ datos: DatosReporte; plantillas: PlantillaReporte[] }> {
  const [detalle, plantillas] = await Promise.all([obtenerIncidencia(idIncidencia), plantillasActivas()]);
  if (!detalle) throw new ErrorServicio('NO_ENCONTRADO', 'La incidencia no existe.');
  const { incidencia: i, seguimientos } = detalle;
  const operador = formatearNombreOperador(i.operadorFicha?.nombre ?? i.operador);

  return {
    plantillas: plantillasAplicables(plantillas, (await buscarTipoIncidencia(i.tipo))?.codigo ?? null),
    datos: {
      folio: i.folio ?? 'Sin folio',
      estado: i.estatus === 'abierta' && i.estadoOperativo ? `${i.estadoVisual} · ${i.estadoOperativo}` : i.estadoVisual,
      emitido: fechaHoraCompletaOperacion(new Date().toISOString()) ?? '',
      operador,
      valores: {
        tipo: tipoConSituacion(i),
        fecha_hora: fechaIncidencia(i.fecha, i.hora, i.creadoEn),
        prioridad: i.prioridad,
        area: i.areaEscalamiento,
        reporta: i.reporta,
        contesto: i.contesto,
        operador,
        no_empleado: i.noEmpleado,
        ...equipo(i),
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

/** Datos del formato de evento en Excel. Lo que el sistema no guarda (color, colonia, responsable KCM…) va en null. */
export async function datosReporteEvento(idIncidencia: string): Promise<DatosEvento> {
  const detalle = await obtenerIncidencia(idIncidencia);
  if (!detalle) throw new ErrorServicio('NO_ENCONTRADO', 'La incidencia no existe.');
  const { incidencia: i, seguimientos } = detalle;
  const viaje = i.viajeCodigo ? await obtenerViaje(i.viajeCodigo) : null;
  const { operadorFicha: o, unidadFicha: u } = i;
  const dia = aFechaInput(i.fecha ?? i.creadoEn);
  const mayusculas = (v: string | null | undefined) => v?.trim().toUpperCase() || null;
  // "2026-04-25" -> "25/04/2026"; si no se puede leer, el texto tal como está guardado.
  const corta = (v: string | null | undefined) => aFechaInput(v).split('-').reverse().join('/') || v?.trim() || null;
  const edad = mesesCumplidos(o?.fechaNacimiento, dia);
  const antiguedad = mesesCumplidos(o?.fechaIngreso, dia);
  const vigencia = aFechaInput(o?.vigenciaLicencia);
  const remolque = (eco: string | null, r: IncidenciaCruzada['remolque1Ficha']): DatosEvento['remolque1'] => (r || eco ? {
    eco: r?.eco ?? eco, placas: r?.placas ?? null, serie: r?.noSerie ?? null, color: null, marca: r?.marca ?? null,
    tipo: r?.tipo ?? null, modelo: r?.modelo ?? null, motor: 'N/A', poliza: r?.polizas ?? null
  } : null);
  const remolque1 = remolque(i.remolque1, i.remolque1Ficha);
  const remolque2 = remolque(i.remolque2, i.remolque2Ficha);

  return {
    folio: i.folio ?? 'Sin folio',
    operador: {
      noEmpleado: o?.noEmpleado ?? i.noEmpleado,
      nombre: mayusculas(formatearNombreOperador(o?.nombre ?? i.operador)),
      nacimiento: corta(o?.fechaNacimiento),
      edad: edad === null ? null : String(Math.floor(edad / 12)),
      licencia: o?.licenciaFederal ?? null,
      vigencia: corta(o?.vigenciaLicencia),
      licenciaVigente: vigencia && dia ? vigencia >= dia : null,
      nss: o?.nss ?? null,
      ingreso: corta(o?.fechaIngreso),
      anios: antiguedad === null ? null : String(Math.floor(antiguedad / 12)),
      meses: antiguedad === null ? null : String(antiguedad % 12)
    },
    tracto: u || i.unidad ? {
      eco: u?.eco ?? i.unidad, placas: u?.placas ?? null, serie: u?.noSerie ?? null, color: null, marca: u?.marca ?? null,
      tipo: 'N/A', modelo: u?.modelo ?? null, motor: u?.noMotor ?? null, poliza: u?.poliza ?? null
    } : null,
    remolque1,
    remolque2,
    fecha: fechaEvento(dia),
    tipo: mayusculas(tipoConSituacion(i)),
    origen: mayusculas(viaje?.origen),
    destino: mayusculas(viaje?.destino),
    configuracion: remolque1 || remolque2 ? [remolque1 && remolque2 ? 'Full' : 'Sencillo', (remolque1 ?? remolque2)?.tipo].filter(Boolean).join(' ') : null,
    descripcion: mayusculas(i.comentarios),
    acciones: seguimientos.toReversed().map((s) => mayusculas(separarEstado(s.siguientePaso).detalle)).filter(Boolean).join('\n') || null,
    situacion: mayusculas(i.estadoOperativo ?? i.estadoVisual),
    ubicacion: mayusculas(i.ubicacion),
    coordenadas: i.coordenadas,
    noSiniestro: i.noSiniestro,
    ajustador: i.ajustador
  };
}

/** "2026-12-03" -> "JUEVES 03 DE DICIEMBRE 2026". */
function fechaEvento(dia: string): string | null {
  if (!dia) return null;
  const f = new Date(`${dia}T12:00:00Z`);
  const parte = (o: Intl.DateTimeFormatOptions) => new Intl.DateTimeFormat('es-MX', { ...o, timeZone: 'UTC' }).format(f);
  return `${parte({ weekday: 'long' })} ${dia.slice(8)} de ${parte({ month: 'long' })} ${dia.slice(0, 4)}`.toUpperCase();
}
