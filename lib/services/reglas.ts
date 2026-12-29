/**
 * Reglas de negocio puras (sin acceso a datos): estado visual de incidencias,
 * alertas de seguimiento y estado del material. Se pueden probar de forma
 * aislada y reutilizar en el cliente.
 */
import { TEXTO_SOLO_REGISTRO } from './catalogos-reglas';
import type {
  AlertaSeguimiento, EstadoMaterial, EstadoVisualIncidencia, EstatusIncidencia, Incidencia, IncidenciaCruzada,
  Operador, PrestamoMaterial
} from '@/lib/types/dominio';

/** Máximo de minutos antes del vencimiento a partir de los cuales se marca "por vencer". */
export const UMBRAL_POR_VENCER_MIN = 60;
/** Mínimo del umbral "por vencer" (reglas muy cortas, p. ej. 15 min). */
export const UMBRAL_POR_VENCER_MIN_MINIMO = 5;

/**
 * Umbral "por vencer" proporcional a la regla de tiempo del tipo de incidencia:
 * la última cuarta parte del plazo (entre 5 y 60 min). El plazo se mide desde
 * el último seguimiento (o el alta) hasta proximo_seguimiento.
 * Ej.: regla de 15 min -> por vencer a 5 min · 60 min -> 15 min · 4 h -> 60 min.
 */
export function umbralPorVencer(limiteMs: number, inicio: string | null | undefined): number {
  const desde = inicio ? new Date(inicio).getTime() : Number.NaN;
  if (Number.isNaN(desde) || desde >= limiteMs) return UMBRAL_POR_VENCER_MIN;
  const plazo = (limiteMs - desde) / 60_000;
  return Math.min(UMBRAL_POR_VENCER_MIN, Math.max(UMBRAL_POR_VENCER_MIN_MINIMO, Math.round(plazo / 4)));
}

const sinAcentos = (v: unknown) =>
  String(v ?? '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').trim().toLowerCase();

/** "Cerrada" / "CERRADA" / "cerrado"… (estatus o estado operativo), sin importar mayúsculas. */
export function esCerrada(valor: unknown): boolean {
  return sinAcentos(valor).startsWith('cerrad');
}

export const TEXTO_SEGUIMIENTO_FINALIZADO = 'Seguimiento finalizado (Cerrada)';

/** Texto de la columna "Alerta de seguimiento" cuando la incidencia ya no tiene reloj. */
export function textoSinPendiente(estatus: EstatusIncidencia): string {
  return estatus === 'cancelada' ? 'Cancelada / Sin pendiente' : 'Cerrada / Sin pendiente';
}

/**
 * Asignada a un área: avance del área (Por atender -> En proceso -> Resuelta), sin importar
 * los seguimientos. Sin área: "En seguimiento" en cuanto tiene un seguimiento.
 */
export function estadoVisual(
  i: Pick<Incidencia, 'estatus' | 'ultimoSeguimientoFecha'>
    & Partial<Pick<Incidencia, 'soloRegistro' | 'transferidaEn' | 'atendidaAreaEn' | 'resueltaAreaEn'>>
): EstadoVisualIncidencia {
  if (i.soloRegistro && i.estatus !== 'cancelada') return 'Solo registro';
  if (i.estatus === 'cerrada') return 'Cerrada';
  if (i.estatus === 'cancelada') return 'Cancelada';
  if (i.transferidaEn) return i.resueltaAreaEn ? 'Resuelta' : i.atendidaAreaEn ? 'En proceso' : 'Por atender';
  return i.ultimoSeguimientoFecha ? 'En seguimiento' : 'Por atender';
}

export function duracion(min: number): string {
  const m = Math.abs(Math.round(min));
  if (m < 60) return `${m} min`;
  const h = Math.floor(m / 60);
  const r = m % 60;
  if (h < 24) return r ? `${h} h ${r} min` : `${h} h`;
  const d = Math.floor(h / 24);
  return `${d} d ${h % 24} h`;
}

export function alertaSeguimiento(
  i: Pick<Incidencia, 'estatus' | 'prioridad' | 'areaEscalamiento' | 'proximoSeguimiento'>
    & Partial<Pick<Incidencia, 'ultimoSeguimientoFecha' | 'creadoEn' | 'soloRegistro'>>,
  ahora = new Date()
): AlertaSeguimiento | null {
  if (i.estatus !== 'abierta') return null;
  // Tipo sin tiempo de seguimiento: nunca "Por vencer" ni "Vencida" (aunque quede una hora límite anterior).
  if (i.soloRegistro) return { tipo: 'solo_registro', texto: TEXTO_SOLO_REGISTRO, minutos: null };

  if (i.proximoSeguimiento) {
    const limite = new Date(i.proximoSeguimiento).getTime();
    if (!Number.isNaN(limite)) {
      const minutos = Math.round((limite - ahora.getTime()) / 60_000);
      if (minutos < 0) return { tipo: 'vencido', texto: `Vencido hace ${duracion(minutos)}`, minutos };
      if (minutos <= umbralPorVencer(limite, i.ultimoSeguimientoFecha ?? i.creadoEn)) return { tipo: 'por_vencer', texto: `Vence en ${duracion(minutos)}`, minutos };
      if (i.prioridad === 'Crítica' && !i.areaEscalamiento) {
        return { tipo: 'critica_sin_area', texto: 'Crítica sin área', minutos };
      }
      return { tipo: 'en_plazo', texto: 'En plazo', minutos };
    }
  }

  if (i.prioridad === 'Crítica' && !i.areaEscalamiento) {
    return { tipo: 'critica_sin_area', texto: 'Crítica sin área', minutos: null };
  }
  return { tipo: 'en_plazo', texto: 'En plazo', minutos: null };
}

export interface ResumenIncidencias {
  total: number;
  abiertas: number;
  criticasAbiertas: number;
  porAtender: number;
  enSeguimiento: number;
  sinAsignar: number;
  criticasSinArea: number;
  porVencer: number;
  vencidas: number;
  cerradas: number;
}

export function resumirIncidencias(lista: IncidenciaCruzada[]): ResumenIncidencias {
  const r: ResumenIncidencias = {
    total: lista.length, abiertas: 0, criticasAbiertas: 0, porAtender: 0, enSeguimiento: 0,
    sinAsignar: 0, criticasSinArea: 0, porVencer: 0, vencidas: 0, cerradas: 0
  };
  for (const i of lista) {
    if (i.estatus === 'cerrada') r.cerradas++;
    if (i.estatus !== 'abierta') continue;
    r.abiertas++;
    if (i.prioridad === 'Crítica') r.criticasAbiertas++;
    if (i.estadoVisual === 'Por atender') r.porAtender++;
    if (i.ultimoSeguimientoFecha) r.enSeguimiento++;
    if (!i.areaEscalamiento) r.sinAsignar++;
    if (i.prioridad === 'Crítica' && !i.areaEscalamiento) r.criticasSinArea++;
    if (i.alerta?.tipo === 'por_vencer') r.porVencer++;
    if (i.alerta?.tipo === 'vencido') r.vencidas++;
  }
  return r;
}

/**
 * ESTATUS de MATERIAL: 'Por devolver' (antes 'Prestamo') | 'Entregado' | 'Reposicion'.
 * Una entrega registrada (FECHA DE ENTREGA) también cuenta como devuelto.
 */
export function estadoMaterial(
  m: Pick<PrestamoMaterial, 'estatus' | 'fechaEntrega' | 'fechaPrevistaDevolucion'>,
  hoy = new Date()
): EstadoMaterial {
  const e = (m.estatus ?? '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '');
  if (e.startsWith('reposicion')) return 'Reposición';
  if (e.startsWith('entregado') || e.startsWith('devuelto') || m.fechaEntrega) return 'Devuelto';
  if (m.fechaPrevistaDevolucion) {
    const limite = new Date(`${m.fechaPrevistaDevolucion.slice(0, 10)}T23:59:59`);
    if (!Number.isNaN(limite.getTime()) && limite < hoy) return 'Vencido';
  }
  return 'Por devolver';
}

export type EstadoDatoOperador = 'No registrado' | 'Pendiente de verificar';

export interface HallazgoCalidad {
  /** Llave del modelo Operador (sirve para enfocar el campo en la pestaña "Datos"). */
  campo: keyof Operador;
  /** Nombre de la columna en OPERADORES. */
  columna: string;
  etiqueta: string;
  estado: EstadoDatoOperador;
}

/** Campos de OPERADORES que revisa el panel "Calidad de la información". */
export const CAMPOS_CALIDAD_OPERADOR: { campo: keyof Operador; columna: string; etiqueta: string }[] = [
  { campo: 'telefono', columna: 'TEL', etiqueta: 'Teléfono' },
  { campo: 'fechaNacimiento', columna: 'FECHA DE NACIMIENTO', etiqueta: 'Fecha de nacimiento' },
  { campo: 'edad', columna: 'EDAD', etiqueta: 'Edad' },
  { campo: 'licenciaFederal', columna: 'LICENCIA FEDERAL', etiqueta: 'Licencia federal' },
  { campo: 'vigenciaLicencia', columna: 'VIGENCIA DE LA LICENCIA', etiqueta: 'Vigencia de la licencia' },
  { campo: 'nss', columna: 'NSS', etiqueta: 'NSS' },
  { campo: 'expedienteMedico', columna: 'EXP. MED', etiqueta: 'Exp. Med.' },
  { campo: 'contactoEmergencia', columna: 'CONTACTO DE EMERGENCIA', etiqueta: 'Contacto de emergencia' },
  { campo: 'parentesco', columna: 'PARENTESCO', etiqueta: 'Parentesco' },
  { campo: 'telefonoEmergencia', columna: 'TELEFONO', etiqueta: 'Teléfono de emergencia' }
];

/**
 * Datos faltantes o sin verificar de un operador. Es informativo: no
 * afecta indicadores ni genera calificaciones del operador.
 */
export function calidadDatosOperador(o: Operador): HallazgoCalidad[] {
  const salida: HallazgoCalidad[] = CAMPOS_CALIDAD_OPERADOR
    .filter(({ campo }) => {
      const v = o[campo];
      return v === null || v === undefined || String(v).trim() === '';
    })
    .map((c) => ({ ...c, estado: 'No registrado' as const }));
  // El contacto de emergencia capturado pero no confirmado queda "Pendiente de verificar".
  if (o.contactoEmergencia && !o.contactoVerificado) {
    salida.unshift({
      campo: 'contactoVerificado', columna: 'contacto_verificado',
      etiqueta: 'Contacto de emergencia', estado: 'Pendiente de verificar'
    });
  }
  return salida;
}
