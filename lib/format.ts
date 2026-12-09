/** Formats database timestamps without applying a browser-local timezone shift. */
export function fechaHoraRegistrada(valor?: string): string {
  const texto = (valor || '').trim();
  if (!texto) return '—';
  const iso = texto.match(/^(\d{4}-\d{2}-\d{2})[T ](\d{2}:\d{2})(?::\d{2}(?:\.\d+)?)?(?:Z|[+-]\d{2}:?\d{2})?$/i);
  if (iso) return `${iso[1]} ${iso[2]}`;
  return texto;
}
