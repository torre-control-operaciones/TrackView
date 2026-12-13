/**
 * Reglas puras de transferencia al área (se pueden usar en el cliente).
 *
 * INCIDENCIAS.transferida_en inicia el cronómetro de atención del área
 * (area_escalamiento) y INCIDENCIAS.atendida_area_en lo detiene.
 */

/** Áreas sugeridas además de las configuradas en cat_opciones (areas_escalamiento). */
export const AREAS_TRANSFERENCIA_BASE = ['SIS', 'SODISA', 'Tráfico', 'Mantenimiento', 'Operaciones', 'Aseguradora'] as const;

const clave = (v: string) => v.normalize('NFD').replace(/[̀-ͯ]/g, '').trim().toLowerCase();

/** Une listas de áreas sin duplicados (sin importar acentos ni mayúsculas); conserva el primer nombre visto. */
export function unirAreas(...listas: (readonly (string | null | undefined)[])[]): string[] {
  const vistas = new Map<string, string>();
  for (const lista of listas) {
    for (const a of lista) {
      const t = a?.trim();
      if (t && !vistas.has(clave(t))) vistas.set(clave(t), t);
    }
  }
  return [...vistas.values()];
}

export function mismaArea(a: string | null | undefined, b: string | null | undefined): boolean {
  return !!a && !!b && clave(a) === clave(b);
}

/** 42 -> "42 min" · 135 -> "2 h 15 min" · 1500 -> "1 d 1 h". */
export function textoDuracion(minutos: number): string {
  const m = Math.max(0, Math.floor(minutos));
  if (m < 60) return `${m} min`;
  if (m < 1440) {
    const h = Math.floor(m / 60);
    const r = m % 60;
    return r ? `${h} h ${r} min` : `${h} h`;
  }
  const d = Math.floor(m / 1440);
  const h = Math.floor((m % 1440) / 60);
  return h ? `${d} d ${h} h` : `${d} d`;
}

export interface DatosTransferencia {
  areaEscalamiento: string | null;
  transferidaEn?: string | null;
  atendidaAreaEn?: string | null;
  /** Meta de respuesta del área (cat_tipos_incidencia.meta_respuesta_area_minutos). */
  metaRespuestaAreaMin?: number | null;
}

export type EstadoTransferencia =
  | { estado: 'esperando'; area: string; minutos: number; meta: number | null; excedida: boolean; texto: string }
  | { estado: 'atendida'; area: string; minutos: number; meta: number | null; excedida: boolean; texto: string };

/**
 * Cronómetro del área:
 * - esperando: "En área SIS · 42 min esperando atención"
 * - atendida:  "Área SIS respondió en 38 min"
 * null si la incidencia no se transfirió (sin transferida_en o sin área).
 */
export function estadoTransferencia(i: DatosTransferencia, ahora: Date = new Date()): EstadoTransferencia | null {
  const area = i.areaEscalamiento?.trim();
  const inicio = i.transferidaEn ? Date.parse(i.transferidaEn) : NaN;
  if (!area || Number.isNaN(inicio)) return null;
  const meta = i.metaRespuestaAreaMin && i.metaRespuestaAreaMin > 0 ? i.metaRespuestaAreaMin : null;
  const fin = i.atendidaAreaEn ? Date.parse(i.atendidaAreaEn) : NaN;
  if (!Number.isNaN(fin)) {
    const minutos = Math.max(0, (fin - inicio) / 60_000);
    return {
      estado: 'atendida', area, minutos, meta, excedida: meta !== null && minutos > meta,
      texto: `Área ${area} respondió en ${textoDuracion(minutos)}`
    };
  }
  const minutos = Math.max(0, (ahora.getTime() - inicio) / 60_000);
  return {
    estado: 'esperando', area, minutos, meta, excedida: meta !== null && minutos > meta,
    texto: `En área ${area} · ${textoDuracion(minutos)} esperando atención`
  };
}
