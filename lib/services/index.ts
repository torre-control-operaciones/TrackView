/**
 * Capa de servicios unificada de SEGURIDAD PATRIMONIAL.
 *
 * Las pantallas (Server Components / Server Actions) importan SOLO desde aquí.
 * Cada función valida la sesión (supabaseOperacion) y los permisos antes de
 * tocar datos, y resuelve los cruces entre proyectos:
 *
 *   NO. EMPLEADO  : INCIDENCIAS · MATERIAL · OPERADORES · viajes · bitacora_eventos
 *                   · UNIDADES.operador_no_empleado (Flota)
 *   UNIDAD        -> UNIDADES."ECO"  (Flota)
 *   REMOLQUE 1/2  -> REMOLQUES."ECO" (Flota)
 */
export { ErrorServicio, type CodigoError } from './base';
export { exigirRuta, obtenerSesion, requerirContexto, type Sesion, type Permiso } from './contexto';
export * from './reglas';

export {
  listarOperadores, obtenerOperador, actualizarContactoOperador, crearOperador, importarOperadores,
  type FiltrosOperadores, type CambiosContactoOperador
} from './operadores.service';

export {
  listarUnidades, listarRemolques, obtenerUnidad, obtenerRemolque, actualizarUnidad,
  leerTablaAnalisis, type FiltrosUnidades, type CambiosUnidad, type TablaAnalisis
} from './flota.service';

export {
  listarIncidencias, obtenerIncidencia, crearIncidencia, actualizarIncidencia, cambiarEstadoArea, cerrarIncidencia,
  resumenIncidencias, type FiltrosIncidencias, type NuevaIncidencia, type DetalleIncidencia,
  type DatosCierre
} from './incidencias.service';
export { listarHistorialIncidencias } from './historial-incidencias.service';
export type { DatosIncidencia } from './mapeos';

export {
  listarSeguimientos, listarSeguimientosDe, registrarSeguimiento, opcionesSeguimiento,
  type AvanceArea, type NuevoSeguimiento, type OpcionesSeguimiento
} from './seguimientos.service';

export {
  listarMaterial, registrarPrestamo, registrarDevolucion, type NuevoPrestamo
} from './material.service';

export {
  listarViajes, obtenerViaje, crearViaje, actualizarViaje, type FiltrosViajes, type DatosViaje
} from './viajes.service';

export {
  listarEventosBitacora, registrarEventoBitacora, type FiltrosBitacora, type NuevoEventoBitacora
} from './bitacora.service';

export {
  prepararEntregaTurno, armarBorradorEntrega, registrarEntregaTurno, confirmarRecepcionTurno,
  listarEntregasTurno, turnoDe, turnoSiguiente, TURNOS, SIN_AREA_ENTREGA, type BorradorEntrega
} from './entregas-turno.service';

export {
  listarAuditoria, listarHistorialCambios, registrarEventoAuditoria, registrarCambio,
  type FiltrosAuditoria, type RegistroHistorial
} from './auditoria.service';
export {
  listarTiposIncidencia, listarOpciones, listarEstadosConfigurados, listarSituaciones, estadosParaTipo, minutosSeguimientoDe,
  calcularProximoSeguimiento, type TipoIncidencia, type EstadoIncidencia
} from './catalogos.service';
export {
  listarUsuarios, crearUsuario, editarUsuario, cambiarEstatusUsuario, guardarSecciones, guardarAreasIncidencias, listarAreasAcceso,
  crearTipoIncidencia, editarTipoIncidencia, eliminarTipoIncidencia, guardarAreaTipo, cambiarSituacionesTipo,
  crearEstadoIncidencia, editarEstadoIncidencia, eliminarEstadoIncidencia,
  crearSituacion, editarSituacion, eliminarSituacion, type DatosSituacion,
  listarAreasTransferencia, listarReglasTransferencia, guardarReglaTransferencia, type DatosReglaTransferencia,
  type UsuarioAdmin, type DatosUsuario, type DatosTipoIncidencia, type DatosTipoCompleto, type CambiosSituaciones, type DatosEstadoIncidencia
} from './admin.service';
export {
  listarPlantillasReporte, guardarPlantillaReporte, activarPlantillaReporte, eliminarPlantillaReporte, listarPlantillasSancion, datosReporteIncidencia, datosReporteOperador, datosReporteEvento
} from './plantillas-reporte.service';
export { registrarSancion } from './sanciones.service';
export { obtenerFicha360 } from './ficha360.service';
export { obtenerAlertas, obtenerTableroBitacoras, catalogosNuevaIncidencia } from './tablero-bitacoras.service';
export { obtenerFichaUnidad, obtenerFichaRemolque } from './fichas-flota.service';
export {
  resumenUnidades, buscarUnidades, exportarUnidadesCsv, crearUnidad, editarUnidad, documentosUnidad,
  subirFotoUnidad, subirDocumentoUnidad, categoriaEstatus, ESTATUS_UNIDAD, DOCUMENTOS,
  LIMITE_FOTO_MB, LIMITE_DOC_MB, vistaPreviaUnidad, vistaPreviaRemolque, buscarRemolques, buscarFlota,
  type DatosVistaFlota, type ViajeVista,
  type ResumenUnidades, type TipoFlota, type ElementoFlota, type VistaPreviaUnidad, type CategoriaEstatus, type DatosUnidad, type DocumentoUnidad, type TipoDocumento
} from './unidades.service';
export {
  PESTANAS_ANALISIS, META_VISIBILIDAD, UMBRAL_VELOCIDAD, DISTANCIA_CERCANA_M, ZONAS,
  normalizarPestana, normalizarFiltrosOperativos, opcionesFiltros,
  analisisIncidencias, analisisCamaras, analisisVelocidad, analisisEstadias, analisisSeguimiento,
  type PestanaAnalisis, type FiltrosOperativos, type OpcionesFiltros, type Zona, type Conteo, type PuntoMapa,
  type MarcadorMapa, type FilaRanking, type CicloFiscal, type DatosIncidencias, type DatosCamaras,
  type DatosVelocidad, type DatosEstadias, type DatosSeguimiento
} from './analisis-operativo.service';
export {
  obtenerAnalisis, normalizarFiltros as normalizarFiltrosAnalisis, PERIODOS_ANALISIS, SIN_AREA as SIN_AREA_ANALISIS,
  type Analisis, type FiltrosAnalisis, type ClavePeriodo, type Rebanada, type TiempoAtencion
} from './analisis.service';

export { invalidarCache, medir, CACHE } from './cache';
