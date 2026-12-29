/**
 * Traducción fila <-> modelo de dominio. Aquí (y solo aquí) se usan los
 * nombres heredados de columnas como "NO. EMPLEADO" o "¿OP CONTESTO?".
 */
import type { FilaRemolque, FilaUnidad, FotoGaleria } from '@/lib/types/flota';
import type {
  FilaIncidencia, FilaMaterial, FilaOperador, FilaSeguimiento, FilaViaje, Prioridad
} from '@/lib/types/operacion';
import { PRIORIDADES } from '@/lib/types/operacion';
import type {
  EstatusIncidencia, Incidencia, Operador, PrestamoMaterial, Remolque, Seguimiento, Unidad, Viaje
} from '@/lib/types/dominio';
import { claveEco, claveEmpleado, normalizarNumeroEmpleado } from '@/lib/utils/claves';
import { texto } from './base';
import { esCerrada, estadoMaterial } from './reglas';

/**
 * estatus (sin importar mayúsculas) -> EstatusIncidencia. Si en el panel
 * SEGUIMIENTO se eligió el estado "Cerrada" (estado_operativo), la incidencia
 * también se considera cerrada aunque estatus no se haya actualizado.
 */
function estatusIncidencia(valor: unknown, estadoOperativo?: unknown): EstatusIncidencia {
  const v = String(valor ?? '').trim().toLowerCase();
  if (esCerrada(v) || v === 'atendida' || v === 'atendido' || esCerrada(estadoOperativo)) return 'cerrada';
  if (v.startsWith('cancelad')) return 'cancelada';
  return 'abierta';
}

function prioridad(valor: unknown): Prioridad {
  const v = String(valor ?? '').trim().toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '');
  return PRIORIDADES.find((p) => p.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '') === v) ?? 'Media';
}

export function aIncidencia(f: FilaIncidencia): Incidencia {
  const noEmp = normalizarNumeroEmpleado(f['NO. EMPLEADO']);
  return {
    id: String(f.id),
    folio: texto(f.folio),
    operador: texto(f['OPERADOR']),
    noEmpleado: noEmp || null,
    fecha: texto(f['FECHA']),
    hora: texto(f['HORA']),
    tipo: texto(f['INCIDENCIA']),
    unidad: texto(f['UNIDAD']),
    remolque1: texto(f['REMOLQUE 1']),
    remolque2: texto(f['REMOLQUE 2']),
    ubicacion: texto(f['UBICACION']),
    coordenadas: texto(f['COORDENADAS']),
    contesto: texto(f['¿OP CONTESTO?']),
    reporta: texto(f['REPORTA']),
    comentarios: texto(f['COMENTARIOS']),
    noSiniestro: texto(f['NO. DE SINIESTRO']),
    ajustador: texto(f['AJUSTADOR']),
    responsabilidad: texto(f['RESPONSABILIDAD']),
    generoCosto: texto(f['GENERO COSTO']),
    estatus: estatusIncidencia(f.estatus, f.estado_operativo),
    areaEscalamiento: texto(f.area_escalamiento),
    prioridad: prioridad(f.prioridad),
    viajeCodigo: texto(f.viaje_codigo),
    // Cerrada: el reloj se detiene (sin hora límite activa).
    proximoSeguimiento: estatusIncidencia(f.estatus, f.estado_operativo) === 'abierta' ? texto(f.proximo_seguimiento) : null,
    ultimoSeguimientoFecha: texto(f.ultimo_seguimiento_fecha),
    ultimoSeguimientoTexto: texto(f.ultimo_seguimiento_texto),
    creadoEn: texto(f.creado_en),
    creadoPor: texto(f.creado_por),
    estadoOperativo: texto(f.estado_operativo),
    situacion: texto(f.situacion),
    transferidaEn: texto(f.transferida_en),
    atendidaAreaEn: texto(f.atendida_area_en),
    resueltaAreaEn: texto(f.resuelta_area_en),
    reportaNombre: texto(f.reporta_nombre),
    cerradaEn: texto(f.cerrada_en),
    metaRespuestaAreaMin: f.meta_respuesta_aplicada_min,
    metaResolucionAreaMin: f.meta_resolucion_aplicada_min
  };
}

/** Datos capturables de una incidencia (alta o edición). */
export interface DatosIncidencia {
  operador?: string | null;
  noEmpleado?: string | null;
  fecha?: string | null;
  hora?: string | null;
  tipo?: string | null;
  situacion?: string | null;
  unidad?: string | null;
  remolque1?: string | null;
  remolque2?: string | null;
  ubicacion?: string | null;
  coordenadas?: string | null;
  contesto?: string | null;
  reporta?: string | null;
  reportaNombre?: string | null;
  comentarios?: string | null;
  noSiniestro?: string | null;
  ajustador?: string | null;
  responsabilidad?: string | null;
  generoCosto?: string | null;
  estatus?: EstatusIncidencia;
  areaEscalamiento?: string | null;
  prioridad?: Prioridad;
  viajeCodigo?: string | null;
  proximoSeguimiento?: string | null;
  transferidaEn?: string | null;
  atendidaAreaEn?: string | null;
}

/** Modelo -> columnas reales. Solo incluye las llaves presentes en `d`. */
export function aFilaIncidencia(d: DatosIncidencia): Partial<FilaIncidencia> {
  const m: [keyof DatosIncidencia, keyof FilaIncidencia][] = [
    ['operador', 'OPERADOR'], ['noEmpleado', 'NO. EMPLEADO'], ['fecha', 'FECHA'], ['hora', 'HORA'],
    ['tipo', 'INCIDENCIA'], ['situacion', 'situacion'], ['unidad', 'UNIDAD'], ['remolque1', 'REMOLQUE 1'], ['remolque2', 'REMOLQUE 2'],
    ['ubicacion', 'UBICACION'], ['coordenadas', 'COORDENADAS'], ['contesto', '¿OP CONTESTO?'],
    ['reporta', 'REPORTA'], ['reportaNombre', 'reporta_nombre'], ['comentarios', 'COMENTARIOS'], ['noSiniestro', 'NO. DE SINIESTRO'],
    ['ajustador', 'AJUSTADOR'], ['responsabilidad', 'RESPONSABILIDAD'], ['generoCosto', 'GENERO COSTO'],
    ['estatus', 'estatus'], ['areaEscalamiento', 'area_escalamiento'], ['prioridad', 'prioridad'],
    ['viajeCodigo', 'viaje_codigo'], ['proximoSeguimiento', 'proximo_seguimiento'],
    ['transferidaEn', 'transferida_en'], ['atendidaAreaEn', 'atendida_area_en']
  ];
  const fila: Record<string, unknown> = {};
  for (const [k, columna] of m) {
    if (d[k] === undefined) continue;
    const v = d[k];
    fila[columna] = typeof v === 'string' ? (v.trim() || null) : v;
  }
  return fila as Partial<FilaIncidencia>;
}

export function aSeguimiento(f: FilaSeguimiento): Seguimiento {
  return {
    id: String(f.id),
    idIncidencia: String(f.id_incidencia),
    fechaHora: f.fecha_hora,
    coordinador: texto(f.coordinador),
    siguientePaso: texto(f.siguiente_paso),
    fechaLimite: texto(f.fecha_limite),
    creadoPor: texto(f.creado_por)
  };
}

export function aOperador(f: FilaOperador): Operador {
  const noEmp = normalizarNumeroEmpleado(f['NO. EMPLEADO']);
  return {
    noEmpleado: noEmp,
    clave: claveEmpleado(noEmp),
    nombre: texto(f['OPERADOR']) ?? `Empleado ${noEmp}`,
    telefono: texto(f['TEL']),
    // En la base la columna se llama "FECHA DE INGRESO SODISA".
    fechaIngreso: texto(f['FECHA DE INGRESO'] ?? (f as unknown as Record<string, unknown>)['FECHA DE INGRESO SODISA']),
    fechaNacimiento: texto(f['FECHA DE NACIMIENTO']),
    edad: texto(f['EDAD']),
    licenciaFederal: texto(f['LICENCIA FEDERAL']),
    vigenciaLicencia: texto(f['VIGENCIA DE LA LICENCIA']),
    nss: texto(f['NSS']),
    expedienteMedico: texto(f['EXP. MED']),
    antiguedad: texto(f['ANTIGÜEDAD']),
    contactoEmergencia: texto(f['CONTACTO DE EMERGENCIA']),
    parentesco: texto(f['PARENTESCO']),
    telefonoEmergencia: texto(f['TELEFONO']),
    contacto: texto(f['CONTACTO']),
    contactoVerificado: f.contacto_verificado === true,
    estatus: texto(f.estatus) ?? 'Activo'
  };
}

export function aMaterial(f: FilaMaterial, hoy = new Date()): PrestamoMaterial {
  const base = {
    id: String(f.id),
    operador: texto(f['OPERADOR']),
    noEmpleado: normalizarNumeroEmpleado(f['NO. EMPLEADO']) || null,
    material: texto(f.material),
    fechaPrestamo: texto(f['FECHA DE PRESTAMO']),
    condicionesPrestamo: texto(f['CONDICIONES DEL PRESTAMO']),
    fechaEntrega: texto(f['FECHA DE ENTREGA']),
    condicionesEntrega: texto(f['CONDICIONES DE LA ENTREGA']),
    fechaPrevistaDevolucion: texto(f.fecha_prevista_devolucion),
    estatus: texto(f['ESTATUS']),
    comentarios: texto(f['COMENTARIOS']),
    usuarioRegistra: texto(f.usuario_registra)
  };
  return { ...base, estado: estadoMaterial(base, hoy) };
}

export function aViaje(f: FilaViaje): Viaje {
  return {
    id: f.id,
    codigo: f.codigo,
    noEmpleado: texto(f.no_empleado),
    unidadEco: texto(f.unidad_eco),
    remolque1: texto(f.remolque_1),
    remolque2: texto(f.remolque_2),
    origen: texto(f.origen),
    destino: texto(f.destino),
    cliente: texto(f.cliente),
    ruta: texto(f.ruta),
    fechaSalida: texto(f.fecha_salida),
    eta: texto(f.eta),
    fechaLlegada: texto(f.fecha_llegada),
    avancePct: Number(f.avance_pct ?? 0),
    estatus: f.estatus,
    comentarios: texto(f.comentarios)
  };
}

export function aUnidad(f: FilaUnidad): Unidad {
  const eco = texto(f['ECO']) ?? '';
  const galeria = Array.isArray(f.fotos_galeria) ? (f.fotos_galeria as FotoGaleria[]) : [];
  return {
    id: f.id,
    eco,
    clave: claveEco(eco),
    proveedor: texto(f['PROVEEDOR']),
    marca: texto(f['MARCA']),
    modelo: texto(f['MODELO']),
    noSerie: texto(f['No. DE SERIE']),
    noMotor: texto(f['No. MOTOR']),
    placas: texto(f['PLACAS']),
    poliza: texto(f['POLIZA']),
    tarjetaCirculacion: texto(f['T.P']),
    urlDocumentos: texto(f['URL DOCUMENTOS']),
    estatus: texto(f['Estatus']),
    capacidad: texto(f.capacidad),
    operadorNoEmpleado: normalizarNumeroEmpleado(f.operador_no_empleado) || null,
    fotosGaleria: galeria
      .filter((g) => g && typeof g.ruta === 'string' && g.ruta.trim())
      .map((g) => ({ ruta: g.ruta, url: null, descripcion: g.descripcion, principal: g.principal })),
    actualizadoEn: texto(f.updated_at)
  };
}

/** REMOLQUES no siempre trae "Estatus": se acepta con cualquier mayúscula/acento. */
function estatusRemolque(f: FilaRemolque): string | null {
  for (const [k, v] of Object.entries(f as unknown as Record<string, unknown>)) {
    if (/^estatus$|^status$|^estado$/i.test(k.normalize('NFD').replace(/[\u0300-\u036f]/g, '').trim())) return texto(v);
  }
  return null;
}

export function aRemolque(f: FilaRemolque): Remolque {
  const eco = texto(f['ECO']) ?? '';
  return {
    eco,
    clave: claveEco(eco),
    proveedor: texto(f['PROVEEDOR']),
    marca: texto(f['MARCA']),
    modelo: texto(f['MODELO']),
    noSerie: texto(f['No. DE SERIE']),
    tipo: texto(f['TIPO']),
    estatus: estatusRemolque(f),
    placas: texto(f['PLACAS']),
    polizas: texto(f['POLIZAS']),
    tarjetaCirculacion: texto(f['T.P']),
    urlDocumentos: texto(f['URL DOCUMENTOS'])
  };
}
