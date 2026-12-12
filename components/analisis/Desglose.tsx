/**
 * Piezas visuales del módulo Análisis (sin hooks: se renderizan en el servidor).
 * Siguen la estética de Ficha 360 › Evaluación: tarjetas con borde suave,
 * títulos en negrita y la marca azul como color de datos.
 */
import type { Rebanada } from '@/lib/services';

const numero = new Intl.NumberFormat('es-MX');
export const fmt = (n: number) => numero.format(n);
export const pct = (parte: number, total: number) =>
  total ? `${new Intl.NumberFormat('es-MX', { maximumFractionDigits: 1 }).format((parte / total) * 100)}%` : '0%';

/** 45 min · 3.5 h · 2.1 días */
export function duracion(min: number | null): string {
  if (min === null) return '—';
  const f = new Intl.NumberFormat('es-MX', { maximumFractionDigits: 1 });
  if (min < 60) return `${Math.round(min)} min`;
  if (min < 48 * 60) return `${f.format(min / 60)} h`;
  return `${f.format(min / 1440)} días`;
}

export function Panel({ titulo, detalle, children, className = '', compacto = false, holgado = false }: {
  titulo: string; detalle?: React.ReactNode; children: React.ReactNode; className?: string; compacto?: boolean;
  /** Título mediano con más margen interno (paneles en columnas angostas). */
  holgado?: boolean;
}) {
  const caja = holgado ? 'p-5' : compacto ? 'px-3 py-2.5' : 'p-4';
  const cabeza = holgado ? 'text-base font-bold leading-snug' : compacto ? 'text-[15px] font-bold leading-snug' : 'text-lg font-bold';
  const nota = holgado ? 'mt-1 text-[13px] text-tinta-suave' : compacto ? 'truncate text-xs text-tinta-suave' : 'mt-0.5 text-sm text-tinta-suave';
  return (
    <section className={`rounded-tarjeta border border-borde bg-superficie ${caja} ${className}`}>
      <h3 className={cabeza}>{titulo}</h3>
      {detalle && <p className={nota}>{detalle}</p>}
      {children}
    </section>
  );
}

export function Kpi({ titulo, valor, detalle, clase, compacto = false, valorLargo = false }: {
  titulo: string; valor: string; detalle?: React.ReactNode; clase: string; compacto?: boolean;
  /** Valor con texto (p. ej. "Duración: 103:27 h"): un punto menor para que quepa en una línea. */
  valorLargo?: boolean;
}) {
  if (compacto) {
    return (
      <div className={`min-w-0 rounded-tarjeta border px-3.5 py-2 ${clase}`}>
        <p className="text-[15px] font-medium leading-snug">{titulo}</p>
        <p className="truncate text-[26px] font-bold leading-tight tabular-nums" title={valor}>{valor}</p>
        {detalle && <p className="truncate text-xs opacity-80">{detalle}</p>}
      </div>
    );
  }
  return (
    <div className={`rounded-tarjeta border p-4 ${clase}`}>
      <p className="text-[17px] font-medium leading-snug">{titulo}</p>
      <p className={`mt-1 ${valorLargo ? 'text-[32px] leading-[40px]' : 'text-4xl'} whitespace-nowrap font-bold tabular-nums`}>{valor}</p>
      {detalle && <p className="mt-1 text-sm opacity-80">{detalle}</p>}
    </div>
  );
}

/** Barras horizontales con valor y porcentaje. */
export function Barras({ datos, vacio, tono }: {
  datos: Rebanada[]; vacio: string; tono?: (etiqueta: string) => string;
}) {
  const total = datos.reduce((s, d) => s + d.valor, 0);
  const max = Math.max(1, ...datos.map((d) => d.valor));
  if (!total) return <p className="py-8 text-center text-sm text-tinta-suave">{vacio}</p>;
  return (
    <ul className="mt-3 space-y-2.5">
      {datos.map((d) => (
        <li key={d.etiqueta}>
          <div className="flex items-baseline justify-between gap-3 text-[15px]">
            <span className="truncate font-medium" title={d.etiqueta}>{d.etiqueta}</span>
            <span className="shrink-0 tabular-nums">
              <b>{fmt(d.valor)}</b> <span className="text-sm text-tinta-suave">· {pct(d.valor, total)}</span>
            </span>
          </div>
          <div className="mt-1 h-2.5 overflow-hidden rounded-full bg-fondo" aria-hidden>
            <div
              className={`h-full rounded-full ${tono?.(d.etiqueta) ?? 'bg-marca-500'}`}
              style={{ width: `${Math.max(2, (d.valor / max) * 100)}%` }}
            />
          </div>
        </li>
      ))}
    </ul>
  );
}

/** Barra apilada al 100 % con leyenda (siniestralidad / responsabilidad). */
export function BarraApilada({ datos, tono, vacio }: {
  datos: Rebanada[]; tono: (etiqueta: string) => string; vacio: string;
}) {
  const total = datos.reduce((s, d) => s + d.valor, 0);
  if (!total) return <p className="py-4 text-sm text-tinta-suave">{vacio}</p>;
  return (
    <div className="mt-3">
      <div className="flex h-3.5 gap-0.5 overflow-hidden rounded-full bg-fondo" role="img"
        aria-label={datos.map((d) => `${d.etiqueta}: ${d.valor} (${pct(d.valor, total)})`).join(', ')}>
        {datos.map((d) => (
          <div key={d.etiqueta} className={tono(d.etiqueta)} style={{ width: `${(d.valor / total) * 100}%` }}
            title={`${d.etiqueta}: ${fmt(d.valor)}`} />
        ))}
      </div>
      <ul className="mt-3 space-y-1.5 text-[15px]">
        {datos.map((d) => (
          <li key={d.etiqueta} className="flex items-center gap-2">
            <span className={`size-3 shrink-0 rounded-sm ${tono(d.etiqueta)}`} aria-hidden />
            <span className="flex-1 truncate">{d.etiqueta}</span>
            <b className="tabular-nums">{fmt(d.valor)}</b>
            <span className="w-14 text-right text-sm tabular-nums text-tinta-suave">{pct(d.valor, total)}</span>
          </li>
        ))}
      </ul>
    </div>
  );
}

const TONO_RESPONSABILIDAD: Record<string, string> = {
  Responsable: 'bg-critico-texto',
  Afectado: 'bg-alerta-texto',
  'No responsable': 'bg-exito-texto',
  Compartida: 'bg-marca-500',
  'Sin dictamen': 'bg-tinta-suave/35'
};
export const tonoResponsabilidad = (e: string) => TONO_RESPONSABILIDAD[e] ?? 'bg-marca-100';

const TONO_COSTO: Record<string, string> = {
  'Con costo': 'bg-alerta-texto',
  'Sin costo': 'bg-exito-texto',
  'Sin dato': 'bg-tinta-suave/35',
  Improcedente: 'bg-critico-texto',
  Cancelado: 'bg-tinta-suave/35'
};
export const tonoCosto = (e: string) => TONO_COSTO[e] ?? 'bg-marca-500';
