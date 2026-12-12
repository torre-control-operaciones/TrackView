'use client';

import { useId } from 'react';
import { nombreMes } from '@/components/ficha-360/comunes';

export interface PuntoTendencia {
  /** "AAAA-MM" */
  mes: string;
  valor: number;
}

/**
 * Línea con área sombreada (Ficha 360 › Evaluación y módulo Análisis).
 * Con muchos meses solo se rotula uno de cada N para que no se encimen.
 */
export function GraficaTendencia({ puntos, unidad = 'incidencias' }: { puntos: PuntoTendencia[]; unidad?: string }) {
  const id = useId();
  const W = 560, H = 220, izq = 44, der = 36, arr = 12, abj = 30;
  const max = Math.max(4, ...puntos.map((p) => p.valor));
  const paso = Math.ceil(max / 6);
  const marcas = Array.from({ length: max + 1 }, (_, i) => i).filter((v) => max <= 8 || v % paso === 0);
  const x = (i: number) => izq + (puntos.length <= 1 ? (W - izq - der) / 2 : (i * (W - izq - der)) / (puntos.length - 1));
  const y = (v: number) => arr + (H - arr - abj) * (1 - v / max);
  const linea = puntos.map((p, i) => `${i ? 'L' : 'M'}${x(i)},${y(p.valor)}`).join(' ');
  const area = `${linea} L${x(puntos.length - 1)},${y(0)} L${x(0)},${y(0)} Z`;
  const cadaN = Math.max(1, Math.ceil(puntos.length / 7));
  const rotular = (i: number) => (puntos.length - 1 - i) % cadaN === 0;

  if (!puntos.length) return null;

  return (
    <figure className="mt-2">
      <svg viewBox={`0 0 ${W} ${H}`} className="h-auto w-full" role="img" aria-labelledby={`${id}-desc`}>
        <desc id={`${id}-desc`}>
          {`${unidad[0].toUpperCase()}${unidad.slice(1)} por mes: ${puntos.map((p) => `${nombreMes(p.mes)} ${p.valor}`).join(', ')}.`}
        </desc>
        {marcas.map((v) => (
          <g key={v}>
            <line x1={izq} x2={W - der} y1={y(v)} y2={y(v)} className="stroke-borde" strokeWidth={1} />
            <text x={izq - 10} y={y(v)} dy="0.35em" textAnchor="end" className="fill-tinta-suave text-[12px]">{v}</text>
          </g>
        ))}
        <path d={area} className="fill-marca-500/10" />
        <path d={linea} className="fill-none stroke-marca-500" strokeWidth={2.5} strokeLinejoin="round" />
        {puntos.map((p, i) => (
          <g key={p.mes}>
            <circle cx={x(i)} cy={y(p.valor)} r={puntos.length > 14 ? 3.5 : 5} className="fill-superficie stroke-marca-500" strokeWidth={2.5}>
              <title>{`${nombreMes(p.mes)}: ${p.valor} ${unidad}`}</title>
            </circle>
            {rotular(i) && (
              <text x={x(i)} y={H - 8} textAnchor="middle" className="fill-tinta-suave text-[12px]">{nombreMes(p.mes)}</text>
            )}
          </g>
        ))}
      </svg>
    </figure>
  );
}
