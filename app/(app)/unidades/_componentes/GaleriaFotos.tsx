'use client';

import { useState } from 'react';

export interface FotoVista {
  url: string;
  descripcion: string | null;
}

/** Foto principal + miniaturas. Las URLs son firmadas (bucket privado). */
export function GaleriaFotos({ eco, fotos }: { eco: string; fotos: FotoVista[] }) {
  const [actual, setActual] = useState(0);
  const foto = fotos[Math.min(actual, fotos.length - 1)];

  if (!foto) {
    return (
      <div className="flex aspect-[16/10] w-full flex-col items-center justify-center rounded-xl border border-dashed border-slate-300 bg-slate-50 text-slate-500">
        <svg aria-hidden viewBox="0 0 24 24" className="mb-2 h-10 w-10" fill="none" stroke="currentColor" strokeWidth="1.5">
          <path d="M3 16V7a1 1 0 0 1 1-1h10v10M14 9h4l3 3v4h-7M6 19a2 2 0 1 0 0-4 2 2 0 0 0 0 4Zm11 0a2 2 0 1 0 0-4 2 2 0 0 0 0 4Z" />
        </svg>
        <p className="text-sm">Sin fotos registradas para {eco}</p>
      </div>
    );
  }

  return (
    <div className="space-y-3">
      {/* eslint-disable-next-line @next/next/no-img-element -- URL firmada temporal de Storage */}
      <img
        src={foto.url}
        alt={foto.descripcion ?? `Unidad ${eco}`}
        className="aspect-[16/10] w-full rounded-xl bg-slate-100 object-cover"
      />
      {fotos.length > 1 && (
        <div className="grid grid-cols-3 gap-3 sm:grid-cols-4">
          {fotos.map((f, i) => (
            <button
              key={f.url}
              type="button"
              onClick={() => setActual(i)}
              aria-label={`Ver foto ${i + 1}`}
              aria-pressed={i === actual}
              className={`overflow-hidden rounded-lg ring-2 transition ${i === actual ? 'ring-blue-600' : 'ring-transparent hover:ring-slate-300'}`}
            >
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={f.url} alt={f.descripcion ?? `Foto ${i + 1} de ${eco}`} className="aspect-[4/3] w-full object-cover" />
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
