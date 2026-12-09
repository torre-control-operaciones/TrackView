export type Rol = 'coordinador' | 'gerencia' | 'jefe' | 'desarrollador' | 'supervisor';
export type Semaforo = 'verde' | 'amarillo' | 'rojo';
export type EstatusIncidencia = 'abierta' | 'cerrada' | 'cancelada';

/** Severidad editable desde Usuarios y permisos · Formularios. */
export type SeveridadIncidencia = 'bajo' | 'medio' | 'critico';

export const SEVERIDADES: { value: SeveridadIncidencia; label: string }[] = [
  { value: 'critico', label: 'Crítico' },
  { value: 'medio', label: 'Medio' },
  { value: 'bajo', label: 'Bajo' }
];

/** Valores válidos de "Quién reporta" en Dashboard · Seguimiento. */
export const REPORTA_VALORES = [
  'SIS', 'Sodisa', 'Operador', 'Externo', 'Mantenimiento', 'Operaciones',
  'Capacitadores', 'Gestor'
] as const;

/** Áreas a las que se puede transferir una incidencia desde el cierre. */
export const AREAS_ESCALAMIENTO = [
  'Mantenimiento', 'Operaciones', 'Capacitadores', 'Gestor', 'Seguridad'
] as const;

/** Áreas que cuentan como incidencia escalada en el tablero. */
export const AREAS_ESCALADAS = [
  'Mantenimiento', 'Operaciones', 'Capacitadores', 'Gestor'
] as const;

export const ESTATUS_FINAL_VALORES = [
  'Robo frustrado', 'Robo recuperado', 'Robo parcial', 'Infracción',
  'Corralón', 'Dádiva', 'Sin relevancia'
] as const;

/** Permisos efectivos del usuario, guardados en public.perfiles. */
export interface Permisos {
  puede_editar: boolean;
  puede_respaldar: boolean;
  puede_administrar: boolean;
}

export interface Perfil extends Permisos {
  id: string;
  nombre: string;
  usuario?: string;
  email?: string;
  rol: Rol;
  region: string;
  regiones?: string[];
  /** Apartados que puede ver: bitacoras, unidades, dashboard, respaldo, admin. */
  secciones?: string[];
  activo: boolean;
}

/** Apartados de la plataforma que se pueden habilitar por usuario. */
export const SECCIONES: { value: string; label: string }[] = [
  { value: 'bitacoras', label: 'Bitácoras' },
  { value: 'unidades', label: 'Unidades' },
  { value: 'dashboard', label: 'Dashboard' },
  { value: 'respaldo', label: 'Respaldo' },
  { value: 'admin', label: 'Usuarios y permisos' }
];

export const TODAS_LAS_SECCIONES = SECCIONES.map((s) => s.value);

export interface Operador {
  id: string;
  nombre: string;
  unidad: string;
  semaforo: Semaforo;
  puntaje: number;
  incidenciasMes: number;
  ultimaIncidencia: string;
  abiertas: number;
  material: string;
  telefono: string;
  contacto: string;
  parentesco: string;
  base: string;
  /**
   * Columnas adicionales que ya existen en la tabla "Operadores"
   * (fecha de ingreso, fecha de nacimiento, CURP, RFC, NSS, etc.).
   */
  extras?: { campo: string; valor: string }[];
}

/** Catálogo del material (se conserva por compatibilidad; el préstamo nuevo no lo usa). */
export interface Material {
  id: string;
  descripcion: string;
  estatus: string;
}

/**
 * Préstamo de material con los 8 campos operativos:
 * Operador, No. Empleado, Fecha del Préstamo, Condiciones del Préstamo,
 * Fecha de Entrega, Condiciones de la Entrega, Estatus y Comentario.
 */
export type EstatusPrestamo = 'Prestamo' | 'Entregado' | 'Reposicion';

export interface PrestamoMaterial {
  id: string;
  operador: string;
  no_empleado: string;
  fecha_prestamo: string | null;
  condiciones_prestamo: string;
  fecha_entrega: string | null;
  condiciones_entrega: string;
  estatus: EstatusPrestamo;
  comentario: string;
}

/**
 * Columnas reales de public."Unidades":
 * ECO, PROVEEDOR, MARCA, MODELO, PLACAS, POLIZA, No. DE SERIE, No. MOTOR,
 * T.P, Estatus, URL IMAGEN y URL DOCUMENTOS.
 */
export interface Unidad {
  id_eco: string;
  proveedor: string;
  marca: string;
  modelo: string;
  n_serie: string;
  n_motor: string;
  placas: string;
  poliza: string;
  /** T.P: tipo de unidad (tracto, remolque, etc.). */
  tipo: string;
  estatus: string;
  foto: string;
  /** URL DOCUMENTOS. */
  documentos: string;
}

/** Datos editables de una unidad (alta manual o edición). */
export interface DatosUnidad {
  id_eco: string;
  proveedor: string;
  marca: string;
  modelo: string;
  n_serie: string;
  n_motor: string;
  placas: string;
  poliza: string;
  tipo: string;
  estatus: string;
  foto?: string;
  documentos: string;
}

export interface Incidencia {
  id: string;
  id_externo: string;
  id_operador: string;
  operador: string;
  unidad: string;
  fecha: string;
  tipo: string;
  corredor: string;
  region: string;
  lat: number;
  lng: number;
  estatus: EstatusIncidencia;
  causa_raiz: string;
  accion_correctiva: string;
  validacion_supervisor: string;
  no_empleado?: string;
  hora?: string;
  remolque_1?: string;
  remolque_2?: string;
  ubicacion?: string;
  coordenadas?: string;
  tipo_contacto?: string;
  contesto?: string;
  quien_detecta?: string;
  comentarios?: string;
  no_siniestro?: string;
  ajustador?: string;
  responsabilidad?: string;
  genera_costo?: string;
  creado_por?: string;
  /** Área a la que se transfirió la incidencia (null = no escalada). */
  area_escalamiento?: string;
  /** Momento en que se transfirió al área. */
  escalada_en?: string;
  /** Momento en que el área la tomó/atendió. */
  atendida_en?: string;
  /** Tiempo transcurrido entre el escalamiento y la atención, en milisegundos. */
  tiempo_atencion_ms?: number;
  /** Resultado final opcional después del escalamiento. */
  estatus_final?: string;
}

export interface Seguimiento {
  id: string;
  id_incidencia: string;
  fecha_hora: string;
  coordinador: string;
  canal: string;
  contesto: boolean;
  version_operador: string;
  paso_protocolo: string;
  cumple: boolean;
  validacion: 'coincide' | 'no_coincide' | 'no_verificable';
  siguiente_paso: string;
  responsable: string;
  fecha_limite: string;
  creado_por: string;
  creado_en: string;
  tipo?: 'seguimiento' | 'cierre';
  causa_raiz?: string;
  accion_correctiva?: string;
  validacion_supervisor?: string;
  area_escalamiento?: string;
  estatus_final?: string;
}

export type NuevoSeguimiento = Omit<Seguimiento, 'id' | 'creado_por' | 'creado_en'>;

/** Fila de public.v_scorecard_90 */
export interface Scorecard90 {
  id_operador: string;
  nombre: string;
  total_90: number;
  camara_tapada: number;
  paradas_no_aut: number;
  desvios: number;
  percance: number;
  robo_consumado: number;
  robo_parcial: number;
  cristalazo: number;
  volcadura: number;
  vandalismo: number;
}

/**
 * Fila de la tabla Estadias (proyecto KPI).
 * Columnas reales: Fecha Inicio, Hora Inicio, Fecha Fin, Hora Fin,
 * Duracion (h:mm), Duracion (min), Unidad, Operador, Estado, Latitud,
 * Longitud, % Autorizadas y % No Autorizadas.
 * `fecha` y `hora` se conservan como alias de inicio para pantallas antiguas.
 */
export interface Estadia {
  id: string;
  fecha?: string;
  hora?: string;
  fecha_inicio?: string;
  hora_inicio?: string;
  fecha_fin?: string;
  hora_fin?: string;
  /** Duración en minutos, tomada de "Duracion (min)" o calculada de "Duracion (h:mm)". */
  duracion_min?: number;
  unidad: string;
  operador: string;
  estado?: string;
  lat?: number;
  lng?: number;
  autorizadas?: number;
  pct_autorizadas?: number;
  no_autorizadas?: number;
  pct_no_autorizadas?: number;
  total?: number;
  distancia_m?: number;
}

/** Fila de la tabla public.cat_tipos_incidencia */
export interface TipoIncidencia {
  codigo: string;
  descripcion: string;
  /** Compatibilidad: verdadero cuando la severidad es crítica. */
  critica: boolean;
  severidad: SeveridadIncidencia;
}

export interface Camara {
  id: string;
  id_eco: string;
  operador: string;
  /** Estado por semana: Cubierta, Parcial u Obstruida. */
  semanas: string[];
  /** Etiquetas de cada semana (por ejemplo S40, S41…). */
  etiquetas?: string[];
  porcentaje: number;
}

export interface EventoVelocidad {
  id: string;
  id_operador: string;
  operador: string;
  unidad: string;
  region: string;
  fecha: string;
  tipo: string;
  velocidad_max: number;
  lat: number;
  lng: number;
}

export interface ParametroProveedor {
  codigo: string;
  descripcion: string;
  formula: string;
  fuente: string;
  meta: number;
  peso: number;
  resultado: number;
  region?: string;
  resultado_anterior?: number;
}
