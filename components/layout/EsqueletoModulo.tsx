/**
 * Esqueleto que se muestra al instante (loading.tsx) mientras llega la
 * primera carga de un módulo. Las visitas siguientes salen de la caché del
 * router y no lo muestran.
 */
export function EsqueletoModulo({ titulo, subtitulo, variante = 'tabla' }: {
  titulo: string;
  subtitulo?: string;
  variante?: 'tabla' | 'tablero';
}) {
  return (
    <main className="px-4 py-5 lg:px-5" aria-busy="true" aria-live="polite">
      <h1 className="text-[30px] font-bold leading-tight tracking-tight">{titulo}</h1>
      {subtitulo && <p className="mt-0.5 text-[15px] text-tinta-suave">{subtitulo}</p>}
      <span className="sr-only">Cargando…</span>
      <div className="mt-5 grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
        {Array.from({ length: 4 }, (_, i) => (
          <div key={i} className="h-[104px] animate-pulse rounded-tarjeta border border-borde bg-superficie-suave" />
        ))}
      </div>
      {variante === 'tablero' ? (
        <div className="mt-4 grid grid-cols-1 gap-4 xl:grid-cols-2">
          <div className="h-[340px] animate-pulse rounded-tarjeta border border-borde bg-superficie-suave" />
          <div className="h-[340px] animate-pulse rounded-tarjeta border border-borde bg-superficie-suave" />
        </div>
      ) : (
        <div className="mt-4 space-y-2 rounded-tarjeta border border-borde bg-superficie p-4">
          {Array.from({ length: 8 }, (_, i) => (
            <div key={i} className="h-9 animate-pulse rounded-md bg-superficie-suave" />
          ))}
        </div>
      )}
    </main>
  );
}
