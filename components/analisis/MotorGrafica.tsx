'use client';

/**
 * Motor de ECharts (≈ 300 kB). Se importa solo desde Graficas.tsx con
 * next/dynamic y ssr: false, para que el JS de las gráficas se descargue
 * después del primer pintado y no bloquee la navegación entre módulos.
 */
import ReactEChartsCore from 'echarts-for-react/lib/core';
import * as echarts from 'echarts/core';
import { BarChart, HeatmapChart, LineChart, PieChart } from 'echarts/charts';
import {
  GraphicComponent, GridComponent, LegendComponent, MarkLineComponent, TooltipComponent, VisualMapComponent
} from 'echarts/components';
import { CanvasRenderer } from 'echarts/renderers';
import type { EChartsOption } from 'echarts';

echarts.use([
  LineChart, BarChart, PieChart, HeatmapChart, GraphicComponent, GridComponent, TooltipComponent, LegendComponent,
  MarkLineComponent, VisualMapComponent, CanvasRenderer
]);

export interface PropsMotor {
  opcion: EChartsOption;
  alto: number;
  onEvents?: Record<string, (e: { componentType?: string; dataIndex?: number; value?: unknown }) => void>;
}

export default function MotorGrafica({ opcion, alto, onEvents }: PropsMotor) {
  return (
    <ReactEChartsCore
      echarts={echarts}
      option={opcion}
      notMerge
      lazyUpdate
      style={{ height: alto, width: '100%' }}
      opts={{ renderer: 'canvas' }}
      onEvents={onEvents}
    />
  );
}
