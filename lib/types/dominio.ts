/**
 * Modelos de dominio que consume la interfaz. La capa de servicios traduce
 * las filas (nombres de columna heredados) a estos objetos y realiza los
 * cruces entre supabaseOperacion y supabaseFlotaStorage.
 */
import type {
  EstatusViaje, FilaAuditoriaEvento, FilaBitacoraEvento, FilaEntregaTurno, Id, Prioridad
} from './operacion';

export type EstatusIncidencia = 'abierta' | 'cerrada' | 'cancelada';

/** Estado mostrado en tablas (columna "Estado" de las referencias). */
export type EstadoVisualIncidencia = 'Por atender' | 'En seguimiento' | 'En proceso' | 'Resuelta' | 'Solo registro' | 'Cerrada' | 'Cancelada';

/** solo_registro: el tipo de incidencia no tiene tiempo de seguimiento (sin SLA); nunca vence. */
export type TipoAlerta = 'vencido' | 'por_vencer' | 'critica_sin_area' | 'en_plazo' | 'solo_registro';

export interface AlertaSeguimiento {
  tipo: TipoAlerta;
  /** Texto listo para la píldora: "Vence en 12 min", "Vencido hace 20 min"... */
  texto: string;
  /** Minutos hasta el vencimiento (negativo si ya venció). */
  minutos: number | null;
}

export interface Operador {
  noEmpleado: string;
  clave: string;
  nombre: string;
  telefono: string | null;
  fechaIngreso: string | null;
  fechaNacimiento: string | null;
  edad: string | null;
  licenciaFederal: string | null;
  vigenciaLicencia: string | null;
  nss: string | null;
  expedienteMedico: string | null;
  antiguedad: string | null;
  contactoEmergencia: string | null;
  parentesco: string | null;
  telefonoEmergencia: string | null;
  contacto: string | null;
  contactoVerificado: boolean;
  estatus: string;
}

export interface Unidad {
  id: Id;
  eco: string;
  clave: string;
  proveedor: string | null;
  marca: string | null;
  modelo: string | null;
  noSerie: string | null;
  noMotor: string | null;
  placas: string | null;
  poliza: string | null;
  tarjetaCirculacion: string | null;
  urlDocumentos: string | null;
  estatus: string | null;
  capacidad: string | null;
  operadorNoEmpleado: string | null;
  fotosGaleria: { ruta: string; url: string | null; descripcion?: string; principal?: boolean }[];
  actualizadoEn: string | null;
}

export interface Remolque {
  eco: string;
  clave: string;
  proveedor: string | null;
  marca: string | null;
  modelo: string | null;
  noSerie: string | null;
  tipo: string | null;
  /** Columna "Estatus" de REMOLQUES, si la tabla la tiene. */
  estatus?: string | null;
  placas: string | null;
  polizas: string | null;
  tarjetaCirculacion: string | null;
  urlDocumentos: string | null;
}

export interface Incidencia {
  id: string;
  folio: string | null;
  operador: string | null;
  noEmpleado: string | null;
  fecha: string | null;
  hora: string | null;
  tipo: string | null;
  unidad: string | null;
  remolque1: string | null;
  remolque2: string | null;
  ubicacion: string | null;
  coordenadas: string | null;
  contesto: string | null;
  reporta: string | null;
  comentarios: string | null;
  noSiniestro: string | null;
  ajustador: string | null;
  responsabilidad: string | null;
  generoCosto: string | null;
  estatus: EstatusIncidencia;
  areaEscalamiento: string | null;
  prioridad: Prioridad;
  viajeCodigo: string | null;
  proximoSeguimiento: string | null;
  ultimoSeguimientoFecha: string | null;
  ultimoSeguimientoTexto: string | null;
  creadoEn: string | null;
  creadoPor: string | null;
  /** El tipo (cat_tipos_incidencia) no tiene tiempo de seguimiento: solo registro, sin SLA. */
  soloRegistro?: boolean;
  /** INCIDENCIAS.estado_operativo (estado elegido en el panel SEGUIMIENTO). */
  estadoOperativo?: string | null;
  /** INCIDENCIAS.situacion (solo los tipos con situaciones configuradas). */
  situacion?: string | null;
  /** INCIDENCIAS.transferida_en: inicio del cronómetro de atención del área. */
  transferidaEn?: string | null;
  /** INCIDENCIAS.atendida_area_en: el área empezó a atender (o se cerró). */
  atendidaAreaEn?: string | null;
  /** INCIDENCIAS.resuelta_area_en: el área la resolvió (o se cerró). */
  resueltaAreaEn?: string | null;
  /** INCIDENCIAS.reporta_nombre: nombre de la sesión que registró la incidencia; null en las anteriores a la columna. */
  reportaNombre?: string | null;
  /** INCIDENCIAS.cerrada_en: lo escribe la base al cerrar; null en cierres anteriores a la columna. */
  cerradaEn?: string | null;
  /** Metas del área vigentes al asignarla; undefined = falta supabase/tiempos_area.sql. */
  metaRespuestaAreaMin?: number | null;
  metaResolucionAreaMin?: number | null;
}

/** Incidencia con los cruces resueltos (NO. EMPLEADO, UNIDAD, REMOLQUE 1/2). */
export interface IncidenciaCruzada extends Incidencia {
  estadoVisual: EstadoVisualIncidencia;
  /** Estados a los que el usuario actual puede pasarla (lib/services/transferencia-reglas.ts). */
  acciones: EstadoVisualIncidencia[];
  alerta: AlertaSeguimiento | null;
  operadorFicha: Operador | null;
  unidadFicha: Unidad | null;
  remolque1Ficha: Remolque | null;
  remolque2Ficha: Remolque | null;
}

export interface Seguimiento {
  id: string;
  idIncidencia: string;
  fechaHora: string;
  coordinador: string | null;
  siguientePaso: string | null;
  fechaLimite: string | null;
  creadoPor: string | null;
}

export type EstadoMaterial = 'Por devolver' | 'Devuelto' | 'Vencido' | 'Reposición';

export interface PrestamoMaterial {
  id: string;
  operador: string | null;
  noEmpleado: string | null;
  material: string | null;
  fechaPrestamo: string | null;
  condicionesPrestamo: string | null;
  fechaEntrega: string | null;
  condicionesEntrega: string | null;
  fechaPrevistaDevolucion: string | null;
  estatus: string | null;
  estado: EstadoMaterial;
  comentarios: string | null;
  usuarioRegistra: string | null;
}

export interface Viaje {
  id: number;
  codigo: string;
  noEmpleado: string | null;
  unidadEco: string | null;
  remolque1: string | null;
  remolque2: string | null;
  origen: string | null;
  destino: string | null;
  cliente: string | null;
  ruta: string | null;
  fechaSalida: string | null;
  eta: string | null;
  fechaLlegada: string | null;
  avancePct: number;
  estatus: EstatusViaje;
  comentarios: string | null;
}

export type EventoBitacora = FilaBitacoraEvento;
export type EntregaTurno = FilaEntregaTurno;
export type EventoAuditoria = FilaAuditoriaEvento;

export interface Ficha360 {
  operador: Operador;
  unidad: Unidad | null;
  viajeActual: Viaje | null;
  viajes: Viaje[];
  incidencias: IncidenciaCruzada[];
  seguimientos: Seguimiento[];
  material: PrestamoMaterial[];
  bitacora: EventoBitacora[];
  /** ESTADIAS, VELOCIDADES y CAMARAS del operador (último año, Flota). */
  telemetria: TelemetriaOperador;
  resumen: {
    incidenciasAbiertas: number;
    incidenciasCerradas: number;
    seguimientosRegistrados: number;
    viajesFinalizados: number;
    materialPorDevolver: number;
    materialDevuelto: number;
    datosFaltantes: string[];
  };
}

/** Registros mínimos de telemetría (t = marca de tiempo en ms) para filtrar por período en pantalla. */
export interface TelemetriaOperador {
  estadias: { t: number; minutos: number | null; noAutorizada: boolean; distanciaM: number | null; zonaRiesgo: boolean }[];
  velocidades: { t: number; kmh: number | null }[];
  /** Una entrada por columna semanal "Visibilidad SNN" con valor. */
  camaras: { t: number; semana: number; pct: number }[];
  /** Tablas que no se pudieron leer. */
  noDisponibles: string[];
}

export interface FichaUnidad {
  unidad: Unidad;
  operador: Operador | null;
  viajeActual: Viaje | null;
  incidencias: IncidenciaCruzada[];
}

export interface FichaRemolque {
  remolque: Remolque;
  incidencias: IncidenciaCruzada[];
}
