'use client';

import Link, { useLinkStatus } from 'next/link';
import { useRouter } from 'next/navigation';
import { LoaderCircle } from 'lucide-react';

function Indicador() {
  const { pending } = useLinkStatus();
  return pending ? <LoaderCircle className="ml-1.5 inline size-3.5 animate-spin align-[-2px]" aria-hidden /> : null;
}

/**
 * Pestaña de Análisis: se precarga completa al pasar el cursor (queda 3 min
 * en la caché del router) y muestra un indicador mientras llega la primera vez.
 */
export function PestanaEnlace({ href, activa, children }: { href: string; activa: boolean; children: React.ReactNode }) {
  const router = useRouter();
  const precargar = () => { if (!activa) router.prefetch(href, { kind: 'full' }); };
  return (
    <Link
      href={href}
      aria-current={activa ? 'page' : undefined}
      scroll={false}
      onMouseEnter={precargar}
      onFocus={precargar}
      onTouchStart={precargar}
      className={`rounded-xl border px-5 py-2 text-sm font-semibold shadow-sm transition-colors ${
        activa ? 'border-marca-500 bg-marca-500 text-white' : 'border-borde bg-superficie text-tinta hover:bg-marca-50'
      }`}
    >
      {children}
      <Indicador />
    </Link>
  );
}
