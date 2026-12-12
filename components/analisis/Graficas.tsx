'use client';

/**
 * Gráficas del módulo Análisis con Apache ECharts (registro modular: solo se
 * empaquetan líneas, barras, dona y matriz de calor).
 *
 * Los formatos se reciben como texto ("numero", "kmh", "pct", "hmm") y no
 * como funciones, porque las páginas del servidor no pueden enviar funciones
 * a componentes de cliente.
 */
import ReactEChartsCore from 'echarts-for-react/lib/core';
import * as echarts from 'echarts/core';
import { BarChart, HeatmapChart, LineChart, PieChart } from 'echarts/charts';
import {
  GraphicComponent, GridComponent, LegendComponent, MarkLineComponent, TooltipComponent, VisualMapComponent
} from 'echarts/components';
import { CanvasRenderer } from 'echarts/renderers';
import type { EChartsOption } from 'echarts';
import { COLORES, formatear, nf, type Formato } from './formato';

echarts.use([
  LineChart, BarChart, PieChart, HeatmapChart, GraphicComponent, GridComponent, TooltipComponent, LegendComponent,
  MarkLineComponent, VisualMapComponent, CanvasRenderer
]);

/** Paleta de la dona de visibilidad (imagen de referencia). */
const PALETA_DONA = ['#4285f4', '#f6a05a', '#b07fe8', '#b5c46a', '#26b5c8', '#f2c531', '#ef6b73', '#5bc47b', '#8c9bb5', '#d97ad1'];

const BASE: EChartsOption = {
  textStyle: { fontFamily: 'Inter, ui-sans-serif, system-ui, sans-serif', color: COLORES.tinta },
  animationDuration: 500
};
const TOOLTIP = {
  backgroundColor: '#ffffff',
  borderColor: COLORES.rejilla,
  textStyle: { color: COLORES.tinta, fontSize: 13 },
  extraCssText: 'box-shadow: 0 6px 20px rgba(6,18,36,.12); border-radius: 10px;'
};

type Evento = { componentType?: string; dataIndex?: number; value?: unknown };

function Grafica({ opcion, alto = 300, vacio, hayDatos = true, onEvents }: {
  opcion: EChartsOption; alto?: number; vacio?: string; hayDatos?: boolean;
  onEvents?: Record<string, (e: Evento) => void>;
}) {
  if (!hayDatos) {
    return <p className="flex items-center justify-center text-center text-sm text-tinta-suave" style={{ height: alto }}>{vacio ?? 'Sin datos en el período.'}</p>;
  }
  return (
    <ReactEChartsCore
      echarts={echarts}
      option={{ ...BASE, ...opcion }}
      notMerge
      lazyUpdate
      style={{ height: alto, width: '100%' }}
      opts={{ renderer: 'canvas' }}
      onEvents={onEvents}
    />
  );
}

/* ───────── Barras horizontales ordenadas (rankings, tipos, estados) ───────── */

export interface DatoBarra {
  etiqueta: string;
  valor: number;
  /** Parte del valor que se resalta (críticas, > 120 km/h…). */
  extra?: number;
  detalle?: string;
}

export function BarrasHorizontales({
  datos, formato = 'numero', color = COLORES.marca, desglose, nombreValor = 'Total', vacio, altoFila = 30,
  onSeleccion, seleccionado, compacta = false, alto, grosorBarra, maxEtiqueta, etiquetaArriba = false
}: {
  datos: DatoBarra[];
  formato?: Formato;
  color?: string;
  /** Si se da, la barra se divide en "valor - extra" y "extra" (apiladas). */
  desglose?: { nombre: string; color: string; resto: string };
  nombreValor?: string;
  vacio?: string;
  altoFila?: number;
  /** Si se da, las barras (y sus etiquetas) son clicables y devuelven la etiqueta. */
  onSeleccion?: (etiqueta: string) => void;
  /** Etiqueta resaltada: el resto de las barras se atenúa. */
  seleccionado?: string | null;
  /** Tipografía y barras más pequeñas, para filas de varias gráficas. */
  compacta?: boolean;
  /** Alto fijo en px (las filas se reparten en él) en lugar de calcularlo por fila. */
  alto?: number;
  /** Grosor máximo de cada barra en px (con alto fijo, el resto queda como espacio entre barras). */
  grosorBarra?: number;
  /** Caracteres visibles de la etiqueta antes de recortar con «…» (el tooltip muestra el nombre completo). */
  maxEtiqueta?: number;
  /** Nombre encima de cada barra (en vez de a la izquierda): la barra usa todo el ancho. */
  etiquetaArriba?: boolean;
}) {
  const fuente = compacta ? 11 : 12;
  const grosor = grosorBarra ?? (compacta ? 12 : 18);
  const minimo = compacta ? 120 : 160;
  const etiquetas = datos.map((d) => d.etiqueta);
  const hayActivo = !!seleccionado && etiquetas.includes(seleccionado);
  const atenuar = (i: number) => (hayActivo && etiquetas[i] !== seleccionado ? 0.3 : 1);
  const clic = onSeleccion
    ? {
        click: (e: Evento) => {
          const etiqueta = e.componentType === 'yAxis' ? String(e.value ?? '') : etiquetas[e.dataIndex ?? -1];
          if (etiqueta) onSeleccion(etiqueta);
        }
      }
    : undefined;
  const largo = maxEtiqueta ?? (compacta ? 22 : 28);
  const corta = (s: string) => (s.length > largo ? `${s.slice(0, largo - 1)}…` : s);
  const series: EChartsOption['series'] = desglose
    ? [
        {
          name: desglose.resto, type: 'bar', stack: 't', barMaxWidth: grosor, itemStyle: { color, borderRadius: [0, 0, 0, 0] },
          data: datos.map((d, i) => ({ value: d.valor - (d.extra ?? 0), itemStyle: { opacity: atenuar(i) } }))
        },
        {
          name: desglose.nombre, type: 'bar', stack: 't', barMaxWidth: grosor, itemStyle: { color: desglose.color, borderRadius: [0, 6, 6, 0] },
          data: datos.map((d, i) => ({ value: d.extra ?? 0, itemStyle: { opacity: atenuar(i) } })),
          label: {
            show: true, position: 'right', color: COLORES.tinta, fontWeight: 600,
            formatter: (p) => formatear(datos[p.dataIndex]?.valor, formato)
          }
        }
      ]
    : [
        {
          name: nombreValor, type: 'bar', barMaxWidth: grosor, itemStyle: { color, borderRadius: [0, 6, 6, 0] },
          showBackground: true, backgroundStyle: { color: '#f1f4f9', borderRadius: [0, 6, 6, 0] },
          data: datos.map((d, i) => ({ value: d.valor, itemStyle: { opacity: atenuar(i) } })),
          cursor: onSeleccion ? 'pointer' : 'default',
          label: { show: true, position: 'right', color: COLORES.tinta, fontWeight: 600, fontSize: fuente, formatter: (p) => formatear(Number(p.value), formato) }
        }
      ];
  return (
    <Grafica
      hayDatos={datos.length > 0}
      vacio={vacio}
      alto={alto ?? Math.max(minimo, datos.length * altoFila + (desglose ? 60 : compacta ? 12 : 30))}
      onEvents={clic}
      opcion={{
        grid: etiquetaArriba
          ? { left: 0, right: 64, top: 18, bottom: 4, containLabel: false }
          : { left: compacta ? 2 : 8, right: compacta ? 58 : 64, top: desglose ? 30 : compacta ? 2 : 6, bottom: compacta ? 2 : 6, containLabel: true },
        legend: desglose ? { top: 0, right: 0, itemWidth: 12, itemHeight: 12, textStyle: { color: COLORES.tintaSuave } } : undefined,
        tooltip: {
          ...TOOLTIP, trigger: 'axis', axisPointer: { type: 'shadow' }, confine: true,
          formatter: (ps) => {
            const lista = Array.isArray(ps) ? ps : [ps];
            const d = datos[lista[0]?.dataIndex ?? 0];
            if (!d) return '';
            const filas = [`<b>${d.etiqueta}</b>`, `${nombreValor}: <b>${formatear(d.valor, formato)}</b>`];
            if (desglose) filas.push(`${desglose.nombre}: <b>${formatear(d.extra ?? 0)}</b>`);
            if (d.detalle) filas.push(`<span style="color:${COLORES.tintaSuave}">${d.detalle}</span>`);
            return filas.join('<br/>');
          }
        },
        xAxis: { type: 'value', show: false, max: (v) => v.max * 1.08 },
        yAxis: {
          type: 'category', inverse: true, data: etiquetas, triggerEvent: !!onSeleccion,
          axisLine: { show: false }, axisTick: { show: false },
          axisLabel: {
            ...(etiquetaArriba ? { inside: true, margin: 0, align: 'left' as const, verticalAlign: 'bottom' as const, padding: [0, 0, grosor / 2 + 5, 0] } : {}),
            fontSize: fuente, formatter: (v: string) => (hayActivo && v === seleccionado ? `{activo|${corta(v)}}` : corta(v)),
            color: (v?: string | number) => (hayActivo && v !== seleccionado ? COLORES.tintaSuave : COLORES.tinta),
            rich: { activo: { fontSize: fuente, fontWeight: 700, color: COLORES.tinta } }
          }
        },
        series
      }}
    />
  );
}

/* ───────── Línea con área (tendencias) ───────── */

export function LineaTendencia({
  etiquetas, valores, formato = 'numero', nombre = 'Incidencias', meta, color = COLORES.marca, alto = 300, vacio, min, max
}: {
  etiquetas: string[];
  valores: (number | null)[];
  formato?: Formato;
  nombre?: string;
  /** Línea punteada horizontal (p. ej. Meta 80 %). */
  meta?: { valor: number; etiqueta: string };
  color?: string;
  alto?: number;
  vacio?: string;
  min?: number;
  max?: number;
}) {
  const hay = valores.some((v) => v !== null && v !== 0) || (meta !== undefined && valores.length > 0);
  return (
    <Grafica
      hayDatos={hay}
      vacio={vacio}
      alto={alto}
      opcion={{
        grid: { left: 8, right: 24, top: 24, bottom: 8, containLabel: true },
        tooltip: { ...TOOLTIP, trigger: 'axis', valueFormatter: (v) => formatear(Number(v), formato) },
        xAxis: {
          type: 'category', data: etiquetas, boundaryGap: false,
          axisLine: { lineStyle: { color: COLORES.rejilla } }, axisTick: { show: false },
          axisLabel: { color: COLORES.tintaSuave, hideOverlap: true }
        },
        yAxis: {
          type: 'value', min, max,
          splitLine: { lineStyle: { color: COLORES.rejilla } },
          axisLabel: { color: COLORES.tintaSuave, formatter: (v: number) => (formato === 'pct' ? `${v}%` : formatear(v)) }
        },
        series: [{
          name: nombre, type: 'line', smooth: 0.35, data: valores, connectNulls: false,
          symbol: 'circle', symbolSize: 9, showSymbol: valores.length <= 24,
          lineStyle: { width: 3, color }, itemStyle: { color, borderColor: '#fff', borderWidth: 2 },
          areaStyle: {
            color: new echarts.graphic.LinearGradient(0, 0, 0, 1, [
              { offset: 0, color: 'rgba(0, 72, 240, 0.28)' }, { offset: 1, color: 'rgba(0, 72, 240, 0.02)' }
            ])
          },
          markLine: meta ? {
            symbol: 'none', silent: true,
            lineStyle: { type: 'dashed', color: COLORES.critico, width: 2 },
            label: { formatter: meta.etiqueta, position: 'insideEndTop', color: COLORES.critico, fontWeight: 600 },
            data: [{ yAxis: meta.valor }]
          } : undefined
        }]
      }}
    />
  );
}

/* ───────── Barras agrupadas / apiladas ───────── */

export interface SerieBarras {
  nombre: string;
  valores: (number | null)[];
  color: string;
  /** Se dibuja como línea sobre las barras. */
  linea?: boolean;
}

export function BarrasAgrupadas({
  etiquetas, series, apiladas = false, horizontal = false, alto = 300, vacio, formato = 'numero'
}: {
  etiquetas: string[];
  series: SerieBarras[];
  apiladas?: boolean;
  horizontal?: boolean;
  alto?: number;
  vacio?: string;
  formato?: Formato;
}) {
  const hay = series.some((s) => s.valores.some((v) => (v ?? 0) > 0));
  const categoria = {
    type: 'category' as const, data: etiquetas, inverse: horizontal,
    axisLine: { lineStyle: { color: COLORES.rejilla } }, axisTick: { show: false },
    axisLabel: { color: horizontal ? COLORES.tinta : COLORES.tintaSuave, hideOverlap: true, fontSize: 12 }
  };
  const valor = {
    type: 'value' as const, splitLine: { lineStyle: { color: COLORES.rejilla } },
    axisLabel: { color: COLORES.tintaSuave }
  };
  return (
    <Grafica
      hayDatos={hay}
      vacio={vacio}
      alto={alto}
      opcion={{
        grid: { left: 8, right: 24, top: 40, bottom: 8, containLabel: true },
        legend: { top: 0, left: 0, itemWidth: 12, itemHeight: 12, icon: 'roundRect', textStyle: { color: COLORES.tintaSuave } },
        tooltip: { ...TOOLTIP, trigger: 'axis', axisPointer: { type: 'shadow' }, valueFormatter: (v) => formatear(v === null ? null : Number(v), formato) },
        xAxis: horizontal ? valor : categoria,
        yAxis: horizontal ? categoria : valor,
        series: series.map((s, i) => s.linea
          ? {
              name: s.nombre, type: 'line', data: s.valores, smooth: 0.3, symbol: 'circle', symbolSize: 7,
              lineStyle: { width: 2.5, color: s.color }, itemStyle: { color: s.color }
            }
          : {
              name: s.nombre, type: 'bar', data: s.valores, stack: apiladas ? 't' : undefined, barMaxWidth: apiladas ? 34 : 22,
              itemStyle: {
                color: s.color,
                borderRadius: apiladas
                  ? (i === series.filter((x) => !x.linea).length - 1 ? (horizontal ? [0, 6, 6, 0] : [6, 6, 0, 0]) : 0)
                  : (horizontal ? [0, 6, 6, 0] : [6, 6, 0, 0])
              },
              emphasis: { focus: 'series' }
            })
      }}
    />
  );
}

/* ───────── Dona (distribución de visibilidad, contestó, etc.) ───────── */

export function Dona({
  datos, alto = 360, vacio, colores = PALETA_DONA, centro
}: {
  datos: { etiqueta: string; valor: number }[];
  alto?: number;
  vacio?: string;
  colores?: string[];
  /** Texto grande al centro (p. ej. "92 %"). */
  centro?: { valor: string; texto: string };
}) {
  const total = datos.reduce((s, d) => s + d.valor, 0);
  return (
    <Grafica
      hayDatos={total > 0}
      vacio={vacio}
      alto={alto}
      opcion={{
        color: colores,
        tooltip: {
          ...TOOLTIP, trigger: 'item',
          formatter: (p) => {
            const x = Array.isArray(p) ? p[0] : p;
            return `<b>${x.name}</b><br/>${formatear(Number(x.value))} · ${nf.format(Number(x.percent))}%`;
          }
        },
        legend: {
          bottom: 4, left: 'center', icon: 'circle', itemWidth: 10, itemHeight: 10, itemGap: 16,
          textStyle: { color: '#3c4456', fontSize: 12 }
        },
        graphic: centro ? [{
          type: 'group', left: 'center', top: '40%',
          children: [
            { type: 'text', style: { text: centro.valor, fontSize: 26, fontWeight: 700, fill: COLORES.tinta, align: 'center' }, left: 'center' },
            { type: 'text', top: 32, style: { text: centro.texto, fontSize: 12, fill: COLORES.tintaSuave, align: 'center' }, left: 'center' }
          ]
        }] : undefined,
        series: [{
          type: 'pie',
          radius: ['44%', '76%'],
          center: ['50%', '45%'],
          padAngle: 3,
          minAngle: 2,
          itemStyle: { borderRadius: 7, borderColor: '#fff', borderWidth: 1 },
          label: {
            show: true, position: 'inside', color: COLORES.tinta, fontSize: 12,
            formatter: (p) => (Number(p.percent) >= 4 ? `${nf.format(Number(p.percent))}%` : '')
          },
          labelLine: { show: false },
          emphasis: { scale: true, scaleSize: 8 },
          data: datos.map((d) => ({ name: d.etiqueta, value: d.valor }))
        }]
      }}
    />
  );
}

/* ───────── Matriz día × hora ───────── */

const DIAS = ['Lunes', 'Martes', 'Miércoles', 'Jueves', 'Viernes', 'Sábado', 'Domingo'];
const HORAS = Array.from({ length: 24 }, (_, h) => `${String(h).padStart(2, '0')}:00`);

export function MatrizDiaHora({ celdas, max, alto = 330 }: { celdas: [number, number, number][]; max: number; alto?: number }) {
  return (
    <Grafica
      hayDatos={celdas.length > 0}
      vacio="Sin incidencias con hora registrada en el período."
      alto={alto}
      opcion={{
        grid: { left: 8, right: 16, top: 8, bottom: 56, containLabel: true },
        tooltip: {
          ...TOOLTIP, position: 'top',
          formatter: (p) => {
            const x = Array.isArray(p) ? p[0] : p;
            const [h, d, v] = x.value as [number, number, number];
            return `<b>${DIAS[d]}</b> · ${HORAS[h]} – ${String(h).padStart(2, '0')}:59<br/>${formatear(v)} incidencias`;
          }
        },
        xAxis: {
          type: 'category', data: HORAS, splitArea: { show: true },
          axisLabel: { color: COLORES.tintaSuave, interval: 1, fontSize: 11 }, axisTick: { show: false },
          axisLine: { show: false }
        },
        yAxis: {
          type: 'category', data: DIAS, inverse: true, splitArea: { show: true },
          axisLabel: { color: COLORES.tinta }, axisTick: { show: false }, axisLine: { show: false }
        },
        visualMap: {
          min: 0, max, calculable: true, orient: 'horizontal', left: 'center', bottom: 0, itemHeight: 220,
          inRange: { color: ['#eef3ff', '#9db8fb', '#3b6ef5', '#0034b0', '#7a0d0d'] },
          textStyle: { color: COLORES.tintaSuave }
        },
        series: [{
          type: 'heatmap', data: celdas,
          itemStyle: { borderColor: '#fff', borderWidth: 2, borderRadius: 4 },
          emphasis: { itemStyle: { shadowBlur: 8, shadowColor: 'rgba(0,0,0,.25)' } }
        }]
      }}
    />
  );
}
