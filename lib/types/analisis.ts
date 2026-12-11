/**
 * Modelo del módulo Análisis: indicadores operativos de toda la flota
 * calculados en el servidor con INCIDENCIAS + SEGUIMIENTOS (Operación) y
 * ESTADIAS + VELOCIDADES (Flota). Es serializable (viaja al cliente tal cual).
 */

export const PERIODOS_ANALISIS = [
  { clave: '30d', nombre: 'Últimos 30 días' },
  { clave: '90d', nombre: 'Últimos 90 días' },
  { clave: '6m', nombre: 'Últimos 6 meses' },
  { clave: '12m', nombre: 'Últimos 12 meses' },
  { clave: 'anio', nombre: 'Año en curso' },
  { clave: 'todo', nombre: 'Todo el historial' }
] as const;

export type PeriodoAnalisis = (typeof PERIODOS_ANALISIS)[number]['clave'];
export const PERIODO_PREDETERMINADO: PeriodoAnalisis = '12m';

/** 'todas', 'sin_asignar' o el nombre de un área de escalamiento. */
export type AreaAnalisis = string;
export const AREA_TODAS = 'todas';
export const AREA_SIN_ASIGNAR = 'sin_asignar';

export interface Segmento {
  etiqueta: string;
  valor: number;
}

export interface PuntoTendencia {
  /** "AAAA-MM" */
  mes: string;
  total: number;
  criticas: number;
}

export interface TelemetriaEstadias {
  disponible: boolean;
  total: number;
  noAutorizadas: number;
  /** Duración promedio en minutos (null si la tabla no trae duración). */
  duracionPromedioMin: number | null;
}

export interface TelemetriaVelocidades {
  disponible: boolean;
  total: number;
  maximaKmh: number | null;
  /** Eventos a UMBRAL_VELOCIDAD_CRITICA km/h o más. */
  criticos: number;
}

export interface AnalisisOperativo {
  periodo: PeriodoAnalisis;
  area: AreaAnalisis;
  /** Áreas del catálogo areas_escalamiento (para el selector). */
  areas: string[];
  /** Rango efectivo (ISO). */
  desde: string;
  hasta: string;
  kpis: {
    total: number;
    criticas: number;
    abiertas: number;
    generaronCosto: number;
    /** NO. DE SINIESTRO distintos (sin vacíos ni "ND"/"N/A"). */
    siniestros: number;
    incidenciasConSiniestro: number;
    atencion: {
      /** Incidencias del período con al menos un seguimiento. */
      atendidas: number;
      /** Minutos del registro al primer seguimiento. */
      promedioMin: number | null;
      medianaMin: number | null;
    };
  };
  tendencia: PuntoTendencia[];
  porTipo: Segmento[];
  porArea: Segmento[];
  siniestralidad: {
    responsabilidad: Segmento[];
    costo: Segmento[];
    conSiniestro: number;
    sinSiniestro: number;
  };
  estadias: TelemetriaEstadias;
  velocidades: TelemetriaVelocidades;
  /** Registros que no se pudieron ubicar en el tiempo (sin FECHA ni creado_en válidos). */
  sinFecha: number;
}

export const UMBRAL_VELOCIDAD_CRITICA = 120;
