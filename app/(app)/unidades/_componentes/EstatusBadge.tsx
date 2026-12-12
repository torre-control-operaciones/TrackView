import { categoriaEstatus } from '@/lib/utils/estatus-unidad';

const ESTILOS = {
  activa: 'bg-emerald-100 text-emerald-800 ring-emerald-200',
  mantenimiento: 'bg-amber-100 text-amber-800 ring-amber-200',
  fuera: 'bg-rose-100 text-rose-800 ring-rose-200',
  otro: 'bg-slate-100 text-slate-700 ring-slate-200'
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
