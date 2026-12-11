/** Filas de supabaseFlotaStorage con los nombres EXACTOS de las columnas. */

/** Tractocamión. Toda la flota son tráileres: no existe columna "tipo". */
export interface FilaUnidad {
  id: number | string;
  'ECO': string | null;
  'PROVEEDOR': string | null;
  'MARCA': string | null;
  'MODELO': string | null;
  'No. DE SERIE': string | null;
  'No. MOTOR': string | null;
  'PLACAS': string | null;
  'POLIZA': string | null;
  'T.P': string | null;
  'URL DOCUMENTOS': string | null;
  'URL IMAGEN': string | null;
  'Estatus': string | null;
  capacidad: string | null;
  operador_no_empleado: string | null;
  fotos_galeria: FotoGaleria[] | null;
  updated_at: string | null;
}

export interface FotoGaleria {
  /** Ruta dentro del bucket fotos-unidades o URL absoluta. */
  ruta: string;
  descripcion?: string;
  principal?: boolean;
  subida_en?: string;
}

export interface FilaRemolque {
  'ECO': string | null;
  'PROVEEDOR': string | null;
  'MARCA': string | null;
  'MODELO': string | null;
  'No. DE SERIE': string | null;
  'TIPO': string | null;
  'PLACAS': string | null;
  'POLIZAS': string | null;
  'T.P': string | null;
  'URL DOCUMENTOS': string | null;
}

/** ESTADIAS, VELOCIDADES y CAMARAS se leen tal cual para Análisis e IA. */
export type FilaAnalisis = Record<string, unknown>;
