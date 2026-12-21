import { categoriaEstatus } from '@/lib/utils/estatus-unidad';

const ESTILOS = {
  activa: 'bg-exito-pildora text-exito-texto ring-exito-borde',
  mantenimiento: 'bg-alerta-pildora text-alerta-texto ring-alerta-borde',
  fuera: 'bg-critico-fondo text-critico-texto ring-critico-borde',
  otro: 'bg-neutro-pildora text-neutro-texto ring-borde'
} as const;

export function EstatusBadge({ estatus }: { estatus: string | null }) {
  return (
    <span
      className={`inline-flex items-center rounded-full px-2.5 py-0.5 text-xs font-semibold ring-1 ring-inset ${ESTILOS[categoriaEstatus(estatus)]}`}
    >
      {estatus ?? 'Sin estatus'}
    </span>
  );
}
