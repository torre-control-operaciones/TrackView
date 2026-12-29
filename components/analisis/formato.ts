/** Colores y formatos compartidos por las gráficas (cliente) y las páginas del servidor. */

export const COLORES = {
  marca: '#0048f0',
  marcaSuave: 'rgba(0, 72, 240, 0.12)',
  gris: '#94a3b8',
  critico: '#c81e1e',
  alerta: '#d97706',
  exito: '#15803d',
  tinta: '#061224',
  tintaSuave: '#5c6478',
  rejilla: '#e4e8ec'
};

/** Estrella de la parada más larga en el mapa de Estadías (no aparece en el gradiente de calor). */
export const COLOR_MAYOR_DURACION = '#7c3aed';

export type Formato = 'numero' | 'kmh' | 'pct' | 'hmm' | 'min';

export const nf = new Intl.NumberFormat('es-MX', { maximumFractionDigits: 1 });
export function formatear(v: number | null | undefined, f: Formato = 'numero'): string {
  if (v === null || v === undefined || Number.isNaN(v)) return '—';
  switch (f) {
    case 'kmh': return `${Math.round(v)} km/h`;
    case 'pct': return `${nf.format(v)}%`;
    case 'hmm': {
      const m = Math.round(v);
      return `${Math.floor(m / 60)}:${String(m % 60).padStart(2, '0')} h`;
    }
    case 'min': return v < 60 ? `${Math.round(v)} min` : v < 2880 ? `${nf.format(v / 60)} h` : `${nf.format(v / 1440)} días`;
    default: return new Intl.NumberFormat('es-MX').format(v);
  }
}

