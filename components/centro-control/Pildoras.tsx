import type { AlertaSeguimiento, EstadoVisualIncidencia, EstatusIncidencia, TipoAlerta } from '@/lib/types/dominio';
import { textoSinPendiente } from '@/lib/services/reglas';
import { TEXTO_SOLO_REGISTRO } from '@/lib/services/catalogos-reglas';
import type { NivelMeta } from '@/lib/services/transferencia-reglas';
import type { Prioridad } from '@/lib/types/operacion';

const BASE = 'inline-flex items-center justify-center whitespace-nowrap rounded-md px-1.5 py-[3px] text-[12px] font-medium leading-tight';

const TONO = {
  critico: 'bg-critico-fondo text-critico-texto',
  alerta: 'bg-alerta-pildora text-alerta-texto',
  exito: 'bg-exito-pildora text-exito-texto',
  neutro: 'bg-neutro-pildora text-neutro-texto',
  marca: 'bg-marca-100 text-marca-700'
} as const;

export type Tono = keyof typeof TONO;

export function Pildora({ tono, children, className = '' }: { tono: Tono; children: React.ReactNode; className?: string }) {
  return <span className={`${BASE} ${TONO[tono]} ${className}`}>{children}</span>;
}

export const tonoPrioridad: Record<Prioridad, Tono> = {
  'Crítica': 'critico', Alta: 'alerta', Media: 'alerta', Baja: 'neutro'
};

export const tonoEstado: Record<EstadoVisualIncidencia, Tono> = {
  'Por atender': 'critico', 'En seguimiento': 'alerta', 'En proceso': 'marca', Resuelta: 'exito', 'Solo registro': 'neutro', Cerrada: 'neutro', Cancelada: 'neutro'
};

export const tonoAlerta: Record<TipoAlerta, Tono> = {
  vencido: 'critico', por_vencer: 'alerta', critica_sin_area: 'critico', en_plazo: 'neutro', solo_registro: 'neutro'
};

/**
 * Celda "Alerta de seguimiento". Una incidencia cerrada (o cancelada) ya no
 * tiene reloj: se muestra "Cerrada / Sin pendiente" en gris, nunca tiempo vencido.
 */
export function PildoraAlerta({ estatus, alerta, soloRegistro, className = 'rounded-full px-2.5' }: {
  estatus: EstatusIncidencia;
  alerta: AlertaSeguimiento | null;
  soloRegistro?: boolean;
  className?: string;
}) {
  if (soloRegistro && estatus !== 'cancelada') return <Pildora tono="neutro" className={className}>{TEXTO_SOLO_REGISTRO}</Pildora>;
  if (estatus !== 'abierta') return <Pildora tono="neutro" className={className}>{textoSinPendiente(estatus)}</Pildora>;
  if (!alerta) return <>—</>;
  return <Pildora tono={tonoAlerta[alerta.tipo]} className={className}>{alerta.texto}</Pildora>;
}

/** Color de cumplimiento de la meta (independiente de la prioridad). */
export const TONO_META: Record<NivelMeta, { punto: string; texto: string }> = {
  dentro: { punto: 'bg-green-600', texto: 'text-exito-texto' },
  por_vencer: { punto: 'bg-amber-400', texto: 'text-alerta-texto' },
  excedida: { punto: 'bg-red-600', texto: 'text-critico-texto' },
  sin_meta: { punto: 'bg-slate-400', texto: 'text-tinta-suave' }
};
