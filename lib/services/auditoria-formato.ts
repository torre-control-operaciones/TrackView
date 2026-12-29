/**
 * Vocabulario del Historial de cambios (auditoria_eventos): eventos, módulos,
 * etiquetas legibles de columnas y redacción de cambios. Funciones puras: las
 * usan tanto el registro (servidor) como la lectura de la bitácora.
 */
import type { TonoPildora } from '@/components/ficha-360/comunes';

/** Tipo de movimiento guardado en datos_nuevos.evento de cada registro explícito. */
export type EventoCambio =
  | 'incidencia_creada' | 'incidencia_editada' | 'incidencia_cerrada'
  | 'seguimiento_registrado'
  | 'entrega_turno' | 'recepcion_turno'
  | 'operador_editado' | 'operador_creado' | 'operadores_importados'
  | 'material_prestamo' | 'material_devolucion'
  | 'unidad_creada' | 'unidad_editada' | 'unidad_foto' | 'unidad_documento' | 'exportacion'
  | 'usuario_creado' | 'usuario_editado' | 'usuario_baja' | 'usuario_reactivado' | 'permisos'
  | 'tipo_creado' | 'tipo_editado' | 'tipo_eliminado' | 'regla_transferencia'
  | 'estado_creado' | 'estado_editado' | 'estado_eliminado'
  | 'situacion_creada' | 'situacion_editada' | 'situacion_eliminada'
  | 'plantilla_creada' | 'plantilla_editada' | 'plantilla_eliminada'
  | 'viaje_creado' | 'viaje_editado'
  | 'otro';

export type ModuloAuditoria =
  | 'Incidencias' | 'Seguimientos' | 'Entrega de turno' | 'Operadores' | 'Material'
  | 'Unidades' | 'Administrar' | 'Viajes' | 'Sistema';

interface DefinicionEvento {
  modulo: ModuloAuditoria;
  accion: string;
  tono: TonoPildora;
  /** Columna accion de auditoria_eventos (restringida por un CHECK en la base). */
  sql: 'INSERT' | 'UPDATE' | 'DELETE' | 'EXPORT' | 'OTRO';
}

export const EVENTOS: Record<EventoCambio, DefinicionEvento> = {
  incidencia_creada: { modulo: 'Incidencias', accion: 'Creación', tono: 'exito', sql: 'INSERT' },
  incidencia_editada: { modulo: 'Incidencias', accion: 'Edición', tono: 'marca', sql: 'UPDATE' },
  incidencia_cerrada: { modulo: 'Incidencias', accion: 'Cierre de incidencia', tono: 'neutro', sql: 'UPDATE' },
  seguimiento_registrado: { modulo: 'Seguimientos', accion: 'Registro de seguimiento', tono: 'marca', sql: 'INSERT' },
  entrega_turno: { modulo: 'Entrega de turno', accion: 'Entrega de turno', tono: 'alerta', sql: 'INSERT' },
  recepcion_turno: { modulo: 'Entrega de turno', accion: 'Recepción de turno', tono: 'exito', sql: 'UPDATE' },
  operador_editado: { modulo: 'Operadores', accion: 'Edición', tono: 'marca', sql: 'UPDATE' },
  operador_creado: { modulo: 'Operadores', accion: 'Alta de operador', tono: 'exito', sql: 'INSERT' },
  operadores_importados: { modulo: 'Operadores', accion: 'Importación de operadores', tono: 'exito', sql: 'INSERT' },
  material_prestamo: { modulo: 'Material', accion: 'Préstamo', tono: 'alerta', sql: 'INSERT' },
  material_devolucion: { modulo: 'Material', accion: 'Devolución', tono: 'exito', sql: 'UPDATE' },
  unidad_creada: { modulo: 'Unidades', accion: 'Creación', tono: 'exito', sql: 'INSERT' },
  unidad_editada: { modulo: 'Unidades', accion: 'Edición', tono: 'marca', sql: 'UPDATE' },
  unidad_foto: { modulo: 'Unidades', accion: 'Carga de foto', tono: 'marca', sql: 'UPDATE' },
  unidad_documento: { modulo: 'Unidades', accion: 'Carga de documento', tono: 'marca', sql: 'UPDATE' },
  exportacion: { modulo: 'Unidades', accion: 'Exportación', tono: 'neutro', sql: 'EXPORT' },
  usuario_creado: { modulo: 'Administrar', accion: 'Alta de usuario', tono: 'exito', sql: 'INSERT' },
  usuario_editado: { modulo: 'Administrar', accion: 'Edición de usuario', tono: 'marca', sql: 'UPDATE' },
  usuario_baja: { modulo: 'Administrar', accion: 'Baja de usuario', tono: 'critico', sql: 'UPDATE' },
  usuario_reactivado: { modulo: 'Administrar', accion: 'Reactivación de usuario', tono: 'exito', sql: 'UPDATE' },
  permisos: { modulo: 'Administrar', accion: 'Cambio de permisos', tono: 'alerta', sql: 'UPDATE' },
  tipo_creado: { modulo: 'Administrar', accion: 'Creación', tono: 'exito', sql: 'INSERT' },
  tipo_editado: { modulo: 'Administrar', accion: 'Edición', tono: 'marca', sql: 'UPDATE' },
  tipo_eliminado: { modulo: 'Administrar', accion: 'Eliminación', tono: 'critico', sql: 'DELETE' },
  regla_transferencia: { modulo: 'Administrar', accion: 'Regla de transferencia', tono: 'alerta', sql: 'UPDATE' },
  estado_creado: { modulo: 'Administrar', accion: 'Creación', tono: 'exito', sql: 'INSERT' },
  estado_editado: { modulo: 'Administrar', accion: 'Edición', tono: 'marca', sql: 'UPDATE' },
  estado_eliminado: { modulo: 'Administrar', accion: 'Eliminación', tono: 'critico', sql: 'DELETE' },
  situacion_creada: { modulo: 'Administrar', accion: 'Creación', tono: 'exito', sql: 'INSERT' },
  situacion_editada: { modulo: 'Administrar', accion: 'Edición', tono: 'marca', sql: 'UPDATE' },
  situacion_eliminada: { modulo: 'Administrar', accion: 'Eliminación', tono: 'critico', sql: 'DELETE' },
  plantilla_creada: { modulo: 'Administrar', accion: 'Creación', tono: 'exito', sql: 'INSERT' },
  plantilla_editada: { modulo: 'Administrar', accion: 'Edición', tono: 'marca', sql: 'UPDATE' },
  plantilla_eliminada: { modulo: 'Administrar', accion: 'Eliminación', tono: 'critico', sql: 'DELETE' },
  viaje_creado: { modulo: 'Viajes', accion: 'Creación', tono: 'exito', sql: 'INSERT' },
  viaje_editado: { modulo: 'Viajes', accion: 'Edición', tono: 'marca', sql: 'UPDATE' },
  otro: { modulo: 'Sistema', accion: 'Movimiento', tono: 'neutro', sql: 'OTRO' }
};

export function esEventoCambio(v: unknown): v is EventoCambio {
  return typeof v === 'string' && Object.prototype.hasOwnProperty.call(EVENTOS, v);
}

/** Columnas internas que nunca se muestran en el detalle. */
const OCULTAS = new Set([
  'id', 'creado_en', 'actualizado_en', 'creado_por', 'created_at', 'updated_at', 'folio_num',
  'ultimo_seguimiento_fecha', 'ultimo_seguimiento_texto', 'id_incidencia', 'usuario_registra',
  'entrega_usuario_id', 'recibe_usuario_id', 'evento', 'afectado_id'
]);

/** Nombre visible de cada columna (las de la base conservan su nombre heredado). */
const ETIQUETAS: Record<string, string> = {
  // INCIDENCIAS
  'OPERADOR': 'operador', 'NO. EMPLEADO': 'número de empleado', 'FECHA': 'fecha', 'HORA': 'hora',
  'INCIDENCIA': 'tipo de incidencia', 'UNIDAD': 'unidad', 'REMOLQUE 1': 'remolque 1', 'REMOLQUE 2': 'remolque 2',
  'UBICACION': 'ubicación', 'COORDENADAS': 'coordenadas', '¿OP CONTESTO?': '¿el operador contestó?',
  'REPORTA': 'quién reporta', reporta_nombre: 'nombre de quien reporta', cerrada_en: 'fecha de cierre', 'COMENTARIOS': 'comentarios', 'NO. DE SINIESTRO': 'número de siniestro',
  'AJUSTADOR': 'ajustador', 'RESPONSABILIDAD': 'responsabilidad', 'GENERO COSTO': '¿generó costo?',
  estatus: 'estatus', area_escalamiento: 'área de escalamiento', prioridad: 'prioridad',
  viaje_codigo: 'viaje', proximo_seguimiento: 'hora límite de seguimiento', estado_operativo: 'estado',
  folio: 'folio', transferida_en: 'transferida al área', atendida_area_en: 'atendida por el área', resuelta_area_en: 'resuelta por el área',
  meta_respuesta_aplicada_min: 'meta de respuesta aplicada', meta_resolucion_aplicada_min: 'meta de resolución aplicada',
  // Reglas de transferencia (cat_tipos_incidencia)
  area: 'área',
  transferencia_automatica: 'transferencia automática', area_destino: 'área destino', area_transferencia_auto: 'área destino',
  meta_de_respuesta: 'meta de respuesta del área', meta_respuesta_area_minutos: 'meta de respuesta del área',
  meta_de_resolucion: 'meta de resolución del área', meta_resolucion_area_minutos: 'meta de resolución del área',
  // SEGUIMIENTOS
  coordinador: 'coordinador', siguiente_paso: 'seguimiento', fecha_limite: 'fecha límite', fecha_hora: 'fecha y hora',
  // OPERADORES
  'TEL': 'teléfono', 'CONTACTO DE EMERGENCIA': 'contacto de emergencia', 'PARENTESCO': 'parentesco',
  'TELEFONO': 'teléfono de emergencia', 'CONTACTO': 'contacto', contacto_verificado: 'contacto verificado',
  'FECHA DE NACIMIENTO': 'fecha de nacimiento', 'EDAD': 'edad', 'LICENCIA FEDERAL': 'licencia federal',
  'VIGENCIA DE LA LICENCIA': 'vigencia de la licencia', 'NSS': 'NSS', 'EXP. MED': 'expediente médico', 'FECHA DE INGRESO SODISA': 'fecha de ingreso',
  // MATERIAL
  material: 'material', 'FECHA DE PRESTAMO': 'fecha de préstamo', 'CONDICIONES DEL PRESTAMO': 'condiciones del préstamo',
  'ESTATUS': 'estatus', 'FECHA DE ENTREGA': 'fecha de devolución', 'CONDICIONES DE LA ENTREGA': 'condiciones de la devolución',
  // UNIDADES
  'ECO': 'ECO', 'PROVEEDOR': 'proveedor', 'MARCA': 'marca', 'MODELO': 'modelo', 'No. DE SERIE': 'número de serie',
  'No. MOTOR': 'número de motor', 'PLACAS': 'placas', capacidad: 'capacidad', 'Estatus': 'estatus',
  'POLIZA': 'póliza', 'T.P': 'tarjeta de circulación', 'URL DOCUMENTOS': 'documentos', 'URL IMAGEN': 'foto principal',
  fotos_galeria: 'galería de fotos', operador_no_empleado: 'operador asignado',
  // entregas_turno
  turno_saliente: 'turno saliente', turno_entrante: 'turno entrante', entrega_nombre: 'entrega',
  recibe_nombre: 'recibe', recibido_en: 'hora de recepción', abiertas: 'incidencias abiertas',
  criticas: 'incidencias críticas', pendientes_por_area: 'pendientes por área', observaciones: 'observaciones',
  // PERFILES y catálogos
  nombre: 'nombre', usuario: 'usuario', email: 'correo', rol: 'rol', activo: 'activo',
  puede_editar: 'puede registrar y editar', puede_administrar: 'puede administrar', puede_respaldar: 'puede respaldar',
  secciones: 'paneles', contrasena_cambiada: 'contraseña', descripcion: 'descripción', critica: 'crítica',
  severidad: 'severidad', tiempo_seguimiento_minutos: 'regla de tiempo', valor: 'estado', tipo_codigo: 'tipo',
  situacion: 'situación', tipos_codigos: 'tipos de incidencia',
  orden: 'orden', codigo: 'código'
};

/** Columnas cuyo valor no se muestra (datos personales o rutas internas). */
const SIN_VALOR = new Set(['NSS', 'EXP. MED', 'URL DOCUMENTOS', 'URL IMAGEN', 'fotos_galeria', 'POLIZA', 'T.P', 'COORDENADAS', 'pendientes_por_area', 'secciones']);

export function etiquetaColumna(columna: string): string | null {
  if (OCULTAS.has(columna)) return null;
  if (ETIQUETAS[columna]) return ETIQUETAS[columna];
  // Columna nueva sin etiqueta: se humaniza (sin guiones bajos ni mayúsculas técnicas).
  const t = columna.replace(/[_.]+/g, ' ').trim().toLowerCase();
  return t || null;
}

const ISO = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}/;

/** Valor legible y corto para el detalle. */
export function valorLegible(v: unknown): string {
  if (v === null || v === undefined || v === '') return '—';
  if (typeof v === 'boolean') return v ? 'Sí' : 'No';
  if (Array.isArray(v)) return v.length ? v.map(valorLegible).join(', ') : '—';
  if (typeof v === 'object') return '…';
  const s = String(v).trim();
  if (ISO.test(s)) {
    const d = new Date(s);
    if (!Number.isNaN(d.getTime())) return fechaCorta(d);
  }
  return s.length > 80 ? `${s.slice(0, 77)}…` : s;
}

function fechaCorta(d: Date): string {
  const p = Object.fromEntries(new Intl.DateTimeFormat('en-CA', {
    timeZone: 'America/Mexico_City', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23'
  }).formatToParts(d).map((x) => [x.type, x.value]));
  return `${p.day}/${p.month}/${p.year} ${p.hour}:${p.minute}`;
}

/**
 * "prioridad: Media → Alta; área de escalamiento: — → Seguridad".
 * Solo incluye columnas que realmente cambiaron y que tienen etiqueta.
 */
export function resumenCambios(
  antes: Record<string, unknown> | null | undefined,
  despues: Record<string, unknown> | null | undefined,
  maximo = 6
): string {
  const a = antes ?? {};
  const d = despues ?? {};
  const partes: string[] = [];
  for (const k of Object.keys(d)) {
    if (JSON.stringify(a[k] ?? null) === JSON.stringify(d[k] ?? null)) continue;
    const etiqueta = etiquetaColumna(k);
    if (!etiqueta) continue;
    if (SIN_VALOR.has(k)) { partes.push(`${etiqueta} actualizado`); continue; }
    partes.push(k in a ? `${etiqueta}: ${valorLegible(a[k])} → ${valorLegible(d[k])}` : `${etiqueta}: ${valorLegible(d[k])}`);
  }
  if (partes.length > maximo) return `${partes.slice(0, maximo).join('; ')} y ${partes.length - maximo} cambio(s) más`;
  return partes.join('; ');
}

/** Lista de campos modificados sin valores ("teléfono, contacto de emergencia"). */
export function camposCambiados(
  antes: Record<string, unknown> | null | undefined,
  despues: Record<string, unknown> | null | undefined
): string[] {
  const a = antes ?? {};
  const d = despues ?? {};
  return Object.keys(d)
    .filter((k) => JSON.stringify(a[k] ?? null) !== JSON.stringify(d[k] ?? null))
    .map(etiquetaColumna)
    .filter((e): e is string => !!e);
}

/** Módulo de un registro sin evento explícito (generado por los triggers de la base). */
export function moduloDeTabla(tabla: string): ModuloAuditoria {
  switch (tabla) {
    case 'INCIDENCIAS': return 'Incidencias';
    case 'SEGUIMIENTOS': return 'Seguimientos';
    case 'entregas_turno': return 'Entrega de turno';
    case 'OPERADORES': return 'Operadores';
    case 'MATERIAL': return 'Material';
    case 'UNIDADES': case 'REMOLQUES': return 'Unidades';
    case 'PERFILES': case 'cat_tipos_incidencia': case 'cat_opciones': case 'plantillas_reporte': return 'Administrar';
    case 'viajes': return 'Viajes';
    default: return 'Sistema';
  }
}
