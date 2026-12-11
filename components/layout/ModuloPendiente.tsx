import { Construction } from 'lucide-react';

/** Contenedor temporal de los módulos que se construyen en fases posteriores. */
export function ModuloPendiente({ titulo, descripcion }: { titulo: string; descripcion: string }) {
  return (
    <main className="px-4 py-5 lg:px-5">
      <h1 className="text-[30px] font-bold leading-tight tracking-tight">{titulo}</h1>
      <p className="mt-0.5 text-[16px] text-tinta-suave">{descripcion}</p>
      <div className="mt-6 grid place-items-center rounded-tarjeta border border-borde bg-superficie px-6 py-16 text-center">
        <Construction className="size-8 text-tinta-suave" aria-hidden />
        <p className="mt-3 font-medium">Módulo en construcción</p>
        <p className="text-sm text-tinta-suave">Se habilitará en la siguiente fase.</p>
      </div>
    </main>
  );
}
