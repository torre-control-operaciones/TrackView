/**
 * Limpieza visual de nombres de operadores. Los registros de Supabase NO se
 * modifican: se aplica únicamente al mostrarlos (o al enviarlos al asistente IA).
 *
 *   "ESPINOZA,RODRIGUEZ,DAYRON FELIX"  →  "ESPINOZA RODRIGUEZ DAYRON FELIX"
 *
 * Conserva letras (con acentos y Ñ), números, apóstrofos y guiones internos
 * (O'BRIEN, MARIA-JOSE); cualquier otro símbolo se cambia por un espacio y se
 * eliminan los espacios dobles. Devuelve null si no queda texto.
 */
export function formatearNombreOperador(nombre: string | null | undefined): string | null {
  if (nombre == null) return null;
  const limpio = nombre
    .normalize('NFC')
    .replace(/[^\p{L}\p{M}\p{N}'’\-\s]/gu, ' ')
    .replace(/(^|\s)['’-]+|['’-]+(?=\s|$)/g, '$1')
    .replace(/\s+/g, ' ')
    .trim();
  return limpio || null;
}
