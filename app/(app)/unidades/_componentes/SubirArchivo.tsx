'use client';

import { useRef, useState, useTransition } from 'react';
import { useRouter } from 'next/navigation';

interface Props {
  eco: string;
  clase: 'foto' | 'documento';
  tipo?: 'poliza' | 'tp' | 'documentos';
  etiqueta: string;
  accept: string;
  limiteMb: number;
  className?: string;
  /** Sustituye el estilo del botón (p. ej. el "+ Foto" sobre la imagen del panel). */
  claseBoton?: string;
  /** Avisa al panel para recargar su vista previa. */
  onSubido?: () => void;
}

/** Sube un archivo al bucket privado de Flota mediante /api/unidades/{eco}/archivos. */
export function SubirArchivo({ eco, clase, tipo, etiqueta, accept, limiteMb, className, claseBoton, onSubido }: Props) {
  const input = useRef<HTMLInputElement>(null);
  const router = useRouter();
  const [error, setError] = useState<string | null>(null);
  const [subiendo, setSubiendo] = useState(false);
  const [, startTransition] = useTransition();

  async function enviar(archivo: File) {
    setError(null);
    if (archivo.size > limiteMb * 1024 * 1024) {
      setError(`El archivo supera ${limiteMb} MB.`);
      return;
    }
    const datos = new FormData();
    datos.set('clase', clase);
    if (tipo) datos.set('tipo', tipo);
    datos.set('archivo', archivo);
    setSubiendo(true);
    try {
      const r = await fetch(`/api/unidades/${encodeURIComponent(eco)}/archivos`, { method: 'POST', body: datos });
      if (!r.ok) {
        const j = (await r.json().catch(() => null)) as { error?: string } | null;
        setError(j?.error ?? `No se pudo subir el archivo (HTTP ${r.status}).`);
        return;
      }
      onSubido?.();
      startTransition(() => router.refresh());
    } catch {
      setError('Sin conexión. Intenta de nuevo.');
    } finally {
      setSubiendo(false);
      if (input.current) input.current.value = '';
    }
  }

  return (
    <div className={className}>
      <input
        ref={input}
        type="file"
        accept={accept}
        className="hidden"
        onChange={(e) => {
          const f = e.target.files?.[0];
          if (f) void enviar(f);
        }}
      />
      <button
        type="button"
        disabled={subiendo}
        onClick={() => input.current?.click()}
        className={claseBoton ?? 'inline-flex items-center gap-1.5 rounded-lg border border-borde bg-white px-3 py-1.5 text-sm font-medium text-neutro-texto hover:bg-superficie-suave disabled:opacity-60'}
      >
        {!claseBoton && <svg aria-hidden viewBox="0 0 20 20" className="h-4 w-4" fill="none" stroke="currentColor" strokeWidth="1.8">
          <path d="M10 13V3m0 0L6 7m4-4 4 4M3 13v3a1 1 0 0 0 1 1h12a1 1 0 0 0 1-1v-3" strokeLinecap="round" strokeLinejoin="round" />
        </svg>}
        {subiendo ? 'Subiendo…' : etiqueta}
      </button>
      {error && <p role="alert" className="mt-1 rounded bg-white/95 px-1.5 py-0.5 text-xs text-critico-texto">{error}</p>}
    </div>
  );
}
