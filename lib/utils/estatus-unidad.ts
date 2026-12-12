/** Clasificación del texto libre de UNIDADES."Estatus" (sin dependencias de servidor). */
export type CategoriaEstatus = 'activa' | 'mantenimiento' | 'fuera' | 'otro';

export function normalEstatus(v: string | null | undefined): string {
  return (v ?? '').trim().toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '');
}

/** Agrupa el texto libre de "Estatus" en las categorías de los KPIs. */
export function categoriaEstatus(estatus: string | null | undefined): CategoriaEstatus {
  const v = normalEstatus(estatus);
  if (!v) return 'otro';
  if (/mant|taller|repar|servicio prev|correctiv/.test(v)) return 'mantenimiento';
  if (/fuera|baja|inactiv|siniestr|detenid|no disponible|vendid/.test(v)) return 'fuera';
  if (/activ|operando|operativ|disponible|en ruta|en servicio/.test(v)) return 'activa';
  return 'otro';
}
