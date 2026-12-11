'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import {
  ArrowLeftRight, ChartLine, ClipboardList, House, ShieldCheck, TriangleAlert, Truck
} from 'lucide-react';

const MODULOS = [
  { nombre: 'Centro de control', ruta: '/', icono: House },
  { nombre: 'Entrega de turno', ruta: '/entrega-turno', icono: ArrowLeftRight },
  { nombre: 'Bitácoras', ruta: '/bitacoras', icono: ClipboardList },
  { nombre: 'Incidencias', ruta: '/incidencias', icono: TriangleAlert },
  { nombre: 'Unidades', ruta: '/unidades', icono: Truck },
  { nombre: 'Análisis', ruta: '/analisis', icono: ChartLine }
];

function iniciales(nombre: string) {
  return nombre.split(/\s+/).filter(Boolean).slice(0, 2).map((p) => p[0]!.toUpperCase()).join('') || '?';
}

export function BarraLateral({ usuario }: { usuario: { nombre: string; rol: string | null } | null }) {
  const ruta = usePathname();
  const activo = (r: string) => (r === '/' ? ruta === '/' : ruta === r || ruta.startsWith(`${r}/`));

  return (
    <aside className="sticky top-0 flex h-screen w-60 shrink-0 flex-col bg-gradient-to-b from-lateral-950 to-lateral-900 px-3 py-5 text-white">
      <div className="mb-8 flex items-center gap-3 px-2">
        <span className="grid size-10 place-items-center rounded-xl bg-marca-500">
          <ShieldCheck className="size-5" aria-hidden />
        </span>
        <span className="text-[15px] font-semibold leading-tight">Seguridad<br />Patrimonial</span>
      </div>

      <nav className="space-y-1" aria-label="Módulos">
        {MODULOS.map(({ nombre, ruta: destino, icono: Icono }) => {
          const actual = activo(destino);
          return (
            <Link
              key={nombre}
              href={destino}
              aria-current={actual ? 'page' : undefined}
              className={`flex items-center gap-3 rounded-lg border px-3 py-2.5 text-sm transition-colors ${
                actual
                  ? 'border-lateral-borde bg-lateral-activo font-semibold'
                  : 'border-transparent text-white/85 hover:bg-white/5'
              }`}
            >
              <Icono className="size-[18px]" aria-hidden />
              {nombre}
            </Link>
          );
        })}
      </nav>

      {usuario && (
        <div className="mt-auto flex items-center gap-3 border-t border-white/10 px-2 pt-4">
          <span className="grid size-9 place-items-center rounded-full bg-marca-500 text-sm font-semibold">
            {iniciales(usuario.nombre)}
          </span>
          <span className="min-w-0 leading-tight">
            <span className="block truncate text-sm font-semibold">{usuario.nombre}</span>
            {usuario.rol && <span className="block truncate text-xs text-white/70">{usuario.rol}</span>}
          </span>
        </div>
      )}
    </aside>
  );
}
