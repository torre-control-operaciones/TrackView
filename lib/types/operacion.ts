/**
 * Filas de supabaseOperacion con los nombres EXACTOS de las columnas.
 * Las columnas heredadas se tipan como texto/unknown porque su tipo real
 * depende de cómo se cargaron los datos (CSV/Excel).
 */

export type Id = string | number;

export interface FilaIncidencia {
  id: Id;
  'OPERADOR': string | null;
  'NO. EMPLEADO': string | number | null;
  'FECHA': string | null;
  'HORA': string | null;
  'INCIDENCIA': string | null;
  'UNIDAD': string | null;
  'REMOLQUE 1': string | null;
  'REMOLQUE 2': string | null;
  'UBICACION': string | null;
  'COORDENADAS': string | null;
  '¿OP CONTESTO?': string | null;
  'REPORTA': string | null;
  'COMENTARIOS': string | null;
  'NO. DE SINIESTRO': string | null;
  'AJUSTADOR': string | null;
  'RESPONSABILIDAD': string | null;
  'GENERO COSTO': string | null;
  estatus: string | null;
  area_escalamiento: string | null;
  creado_en: string | null;
  creado_por: string | null;
  folio: string | null;
  prioridad: Prioridad | null;
  viaje_codigo: string | null;
  proximo_seguimiento: string | null;
  ultimo_seguimiento_fecha: string | null;
  ultimo_seguimiento_texto: string | null;
  /** Estado elegido en el panel SEGUIMIENTO (supabase/administrar_y_reglas_tiempo.sql). */
  estado_operativo?: string | null;
  /** Situación elegida al registrar (supabase/situaciones_incidencia.sql). */
  situacion?: string | null;
  /** Momento de la transferencia al área (supabase/reglas_transferencia.sql). */
  transferida_en?: string | null;
  /** Momento en que el área empezó a atender (En proceso) o se cerró la incidencia. */
  atendida_area_en?: string | null;
  /** Momento en que el área la resolvió (supabase/tiempos_area.sql). */
  resuelta_area_en?: string | null;
  /** Nombre de quien reporta y momento del cierre (supabase/reporta_nombre_y_cierre.sql). */
  reporta_nombre?: string | null;
  cerrada_en?: string | null;
  /** Metas vigentes al asignarla (supabase/tiempos_area.sql); null = sin meta. */
  meta_respuesta_aplicada_min?: number | null;
  meta_resolucion_aplicada_min?: number | null;
}

export interface FilaSeguimiento {
  id: Id;
  id_incidencia: string;
  fecha_hora: string;
  coordinador: string | null;
  siguiente_paso: string | null;
  fecha_limite: string | null;
  creado_por: string | null;
}

export interface FilaMaterial {
  id: Id;
  'OPERADOR': string | null;
  'NO. EMPLEADO': string | number | null;
  'FECHA DE PRESTAMO': string | null;
  'CONDICIONES DEL PRESTAMO': string | null;
  'FECHA DE ENTREGA': string | null;
  'CONDICIONES DE LA ENTREGA': string | null;
  'ESTATUS': string | null;
  'COMENTARIOS': string | null;
  material: string | null;
  fecha_prevista_devolucion: string | null;
  usuario_registra: string | null;
}

export interface FilaOperador {
  'OPERADOR': string | null;
  'NO. EMPLEADO': string | number | null;
  'FECHA DE INGRESO': string | null;
  'TEL': string | null;
  'FECHA DE NACIMIENTO': string | null;
  'EDAD': string | number | null;
  'LICENCIA FEDERAL': string | null;
  'VIGENCIA DE LA LICENCIA': string | null;
  'NSS': string | null;
  /** Expediente médico (supabase/expediente_medico.sql). */
  'EXP. MED'?: string | null;
  'ANTIGÜEDAD': string | number | null;
  'CONTACTO DE EMERGENCIA': string | null;
  'PARENTESCO': string | null;
  'TELEFONO': string | null;
  'CONTACTO': string | null;
  contacto_verificado: boolean;
  estatus: string;
}

/** "PERFILES" se conserva intacta: solo se tipan las columnas que la app usa. */
export interface FilaPerfil {
  id: string;
  nombre?: string | null;
  usuario?: string | null;
  email?: string | null;
  rol?: string | null;
  activo?: boolean | null;
  puede_editar?: boolean | null;
  puede_respaldar?: boolean | null;
  puede_administrar?: boolean | null;
  secciones?: string[] | null;
  /** Áreas visibles en Incidencias (null o "Todas" = todas). */
  areas_incidencias?: string[] | null;
  [columna: string]: unknown;
}

export type Prioridad = 'Crítica' | 'Alta' | 'Media' | 'Baja';
export const PRIORIDADES: Prioridad[] = ['Crítica', 'Alta', 'Media', 'Baja'];

/** Equipo que se presta al operador (MATERIAL.material). */
export const EQUIPOS_PRESTAMO = ['Manivela', 'Extintor'] as const;
export type EquipoPrestamo = (typeof EQUIPOS_PRESTAMO)[number];
/** MATERIAL."CONDICIONES DEL PRESTAMO". */
export const CONDICIONES_PRESTAMO = ['Bueno', 'Malo'] as const;
export type CondicionPrestamo = (typeof CONDICIONES_PRESTAMO)[number];

export type EstatusViaje = 'Programado' | 'En curso' | 'Detenido' | 'Finalizado' | 'Cancelado';

export interface FilaViaje {
  id: number;
  codigo: string;
  no_empleado: string | null;
  unidad_eco: string | null;
  remolque_1: string | null;
  remolque_2: string | null;
  origen: string | null;
  destino: string | null;
  cliente: string | null;
  ruta: string | null;
  fecha_salida: string | null;
  eta: string | null;
  fecha_llegada: string | null;
  avance_pct: number;
  estatus: EstatusViaje;
  comentarios: string | null;
  creado_en: string;
  creado_por: string | null;
  actualizado_en: string;
}

export type TipoEventoBitacora =
  | 'viaje' | 'parada' | 'incidencia' | 'seguimiento' | 'material' | 'contacto' | 'nota';

export interface FilaBitacoraEvento {
  id: number;
  fecha_hora: string;
  no_empleado: string | null;
  unidad_eco: string | null;
  viaje_codigo: string | null;
  incidencia_id: string | null;
  tipo: TipoEventoBitacora;
  titulo: string;
  detalle: string | null;
  duracion_min: number | null;
  ubicacion: string | null;
  coordenadas: string | null;
  registrado_por: string | null;
  creado_en: string;
  creado_por: string | null;
}

/** Dos turnos de 12 h: Diurno 07:00–18:59, Nocturno 19:00–06:59 (ver lib/utils/turnos.ts). */
export type Turno = 'Diurno' | 'Nocturno';

export interface PendienteArea {
  area: string;
  pendientes: number;
  folios: string[];
}

export interface FilaEntregaTurno {
  id: number;
  fecha: string;
  /** Registros anteriores al esquema de dos turnos pueden traer otros valores. */
  turno_saliente: Turno | (string & {});
  turno_entrante: Turno | (string & {});
  entrega_usuario_id: string | null;
  entrega_nombre: string | null;
  recibe_usuario_id: string | null;
  recibe_nombre: string | null;
  abiertas: number;
  criticas: number;
  pendientes_por_area: PendienteArea[];
  observaciones: string | null;
  estatus: 'Pendiente de recepción' | 'Recibida';
  entregado_en: string;
  recibido_en: string | null;
  creado_en: string;
}

export interface FilaAuditoriaEvento {
  id: number;
  fecha_hora: string;
  usuario_id: string | null;
  usuario_email: string | null;
  tabla: string;
  registro_id: string | null;
  accion: 'INSERT' | 'UPDATE' | 'DELETE' | 'LOGIN' | 'EXPORT' | 'OTRO';
  datos_anteriores: Record<string, unknown> | null;
  datos_nuevos: Record<string, unknown> | null;
  descripcion: string | null;
}
