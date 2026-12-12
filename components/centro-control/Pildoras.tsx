import type { EstadoVisualIncidencia, TipoAlerta } from '@/lib/types/dominio';
import type { Prioridad } from '@/lib/types/operacion';

const BASE = 'inline-flex items-center justify-center whitespace-nowrap rounded-md px-1.5 py-[3px] text-[12px] font-medium leading-tight';

const TONO = {
  critico: 'bg-critico-fondo text-critico-texto',
  alerta: 'bg-alerta-pildora text-alerta-texto',
  exito: 'bg-exito-pildora text-exito-texto',
  neutro: 'bg-neutro-pildora text-neutro-texto'
} as const;

export type Tono = keyof typeof TONO;

export function Pildora({ tono, children, className = '' }: { tono: Tono; children: React.ReactNode; className?: string }) {
  return <span className={`${BASE} ${TONO[tono]} ${className}`}>{children}</span>;
}

export const tonoPrioridad: Record<Prioridad, Tono> = {
  'Crítica': 'critico', Alta: 'alerta', Media: 'alerta', Baja: 'neutro'
};

export const tonoEstado: Record<EstadoVisualIncidencia, Tono> = {
  'Por atender': 'critico', 'En seguimiento': 'alerta', Cerrada: 'exito', Cancelada: 'neutro'
};

export const tonoAlerta: Record<TipoAlerta, Tono> = {
  vencido: 'critico', por_vencer: 'alerta', critica_sin_area: 'critico', en_plazo: 'neutro', solo_registro: 'neutro'
};
