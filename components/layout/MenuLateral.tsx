'use client';

import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import { useEffect, useState, useTransition } from 'react';
import {
  ArrowLeftRight, ChartLine, ClipboardList, House, LogOut, Menu, RefreshCw, ShieldCheck, TriangleAlert, Truck, X, type LucideIcon
} from 'lucide-react';
import { MODULOS_APP } from '@/lib/auth/modulos';
import { actualizarDatos, cerrarSesion } from '@/app/(app)/acciones';

/** Módulos de la aplicación (navegación del lado del cliente, sin recarga). */
const ICONOS: Record<string, LucideIcon> = {
  'centro-control': House,
  'entrega-turno': ArrowLeftRight,
  bitacoras: ClipboardList,
  incidencias: TriangleAlert,
  unidades: Truck,
  analisis: ChartLine,
  administrar: ShieldCheck
};

export const MODULOS = MODULOS_APP.map((m) => ({ ...m, icono: ICONOS[m.clave] ?? House }));

export interface PerfilMenu {
  nombre: string;
  rol: string;
  /** Clave de acceso ("PERFILES".usuario). */
  usuario?: string | null;
}

function iniciales(nombre: string): string {
  const partes = nombre.trim().split(/\s+/).filter(Boolean);
  const letras = partes.length > 1 ? partes[0][0] + partes[1][0] : (partes[0] ?? '?').slice(0, 2);
  return letras.toUpperCase();
}

function esActivo(ruta: string, actual: string) {
  return actual === ruta || actual.startsWith(`${ruta}/`);
}

function Logotipo() {
  return (
    <div className="flex items-center gap-3 px-2.5">
      <span className="grid size-11 shrink-0 place-items-center rounded-xl bg-marca-500 text-[15px] font-bold tracking-tight text-white shadow-[0_2px_10px_rgba(0,72,240,0.45)]">
        SP
      </span>
      <span className="text-[17px] font-semibold leading-[1.2] text-white">
        Seguridad<br />Patrimonial
      </span>
    </div>
  );
}

/** Botón discreto para descartar la caché y traer datos nuevos de la vista actual. */
function BotonActualizar() {
  const [actualizando, iniciar] = useTransition();
  return (
    <button
      type="button"
      title="Actualizar datos"
      aria-label="Actualizar datos"
      disabled={actualizando}
      onClick={() => iniciar(async () => {
        console.time('⏱ actualizar datos');
        await actualizarDatos();
        console.timeEnd('⏱ actualizar datos');
      })}
      className="grid size-7 shrink-0 place-items-center rounded-md text-white/80 hover:bg-white/10 hover:text-white disabled:opacity-60"
    >
      <RefreshCw className={`size-[17px] ${actualizando ? 'animate-spin' : ''}`} strokeWidth={1.75} aria-hidden />
    </button>
  );
}

function Contenido({ perfil, modulos, actual, alNavegar }: {
  perfil: PerfilMenu; modulos: typeof MODULOS; actual: string; alNavegar?: () => void;
}) {
  const router = useRouter();
  // Al mostrar intención (cursor, foco o toque) se precarga la vista completa
  // (datos incluidos); queda en la caché del router 3 min (staleTimes.static).
  const precargar = (ruta: string) => router.prefetch(ruta, { kind: 'full' });
  return (
    <div className="flex h-full flex-col bg-gradient-to-b from-lateral-950 to-lateral-900 px-1.5 pb-4 pt-3 text-white">
      <Logotipo />

      <nav aria-label="Módulos" className="mt-6 space-y-[7px]">
        {modulos.map(({ nombre, ruta, icono: Icono }) => {
          const activo = esActivo(ruta, actual);
          return (
            <Link
              key={ruta}
              href={ruta}
              onMouseEnter={() => precargar(ruta)}
              onFocus={() => precargar(ruta)}
              onTouchStart={() => precargar(ruta)}
              onClick={alNavegar}
              aria-current={activo ? 'page' : undefined}
              className={`flex h-[42px] items-center gap-3.5 whitespace-nowrap rounded-lg border px-3.5 text-[15px] transition-colors ${
                activo
                  ? 'border-lateral-borde bg-lateral-activo font-medium text-white shadow-[inset_0_1px_0_rgba(255,255,255,0.04)]'
                  : 'border-transparent text-white/90 hover:bg-white/5'
              }`}
            >
              <Icono className="size-[21px] shrink-0" strokeWidth={1.75} aria-hidden />
              {nombre}
            </Link>
          );
        })}
      </nav>

      <div className="mt-auto border-t border-white/10 px-1 pt-3.5">
        <div className="flex items-center gap-2.5">
          <span className="grid size-9 shrink-0 place-items-center rounded-full bg-marca-500 text-[13px] font-semibold">
            {iniciales(perfil.nombre)}
          </span>
          <div className="min-w-0 flex-1" title={perfil.usuario ? `${perfil.nombre} · ${perfil.usuario}` : perfil.nombre}>
            <p className="truncate text-[13px] font-medium leading-tight">{perfil.nombre}</p>
            <p className="truncate text-[11px] leading-tight text-white/60">{perfil.rol}</p>
          </div>
          <BotonActualizar />
          <form action={cerrarSesion}>
            <button
              type="submit"
              title="Cerrar sesión"
              aria-label="Cerrar sesión"
              className="grid size-7 shrink-0 place-items-center rounded-md text-white/80 hover:bg-white/10 hover:text-white"
            >
              <LogOut className="size-[18px]" strokeWidth={1.75} aria-hidden />
            </button>
          </form>
        </div>
      </div>
    </div>
  );
}

/**
 * Menú lateral fijo en escritorio (lg+) y cajón deslizable en móviles.
 * Muestra solo los módulos permitidos por "PERFILES".secciones.
 */
export function MenuLateral({ perfil, permitidos }: { perfil: PerfilMenu; permitidos?: string[] }) {
  const actual = usePathname();
  // Sin lista explícita no se muestra Administrar (requiere permiso).
  const modulos = permitidos ? MODULOS.filter((m) => permitidos.includes(m.clave)) : MODULOS.filter((m) => m.clave !== 'administrar');
  const [abierto, setAbierto] = useState(false);

  // Cierra el cajón al cambiar de ruta y con Escape.
  useEffect(() => setAbierto(false), [actual]);
  useEffect(() => {
    if (!abierto) return;
    const tecla = (e: KeyboardEvent) => e.key === 'Escape' && setAbierto(false);
    window.addEventListener('keydown', tecla);
    return () => window.removeEventListener('keydown', tecla);
  }, [abierto]);

  const modulo = MODULOS.find((m) => esActivo(m.ruta, actual));

  return (
    <>
      {/* Escritorio */}
      <aside className="fixed inset-y-0 left-0 z-30 hidden w-[210px] lg:block">
        <Contenido perfil={perfil} modulos={modulos} actual={actual} />
      </aside>

      {/* Móvil: barra superior */}
      <header className="sticky top-0 z-30 flex h-14 items-center gap-3 bg-lateral-950 px-3 text-white lg:hidden">
        <button
          type="button"
          onClick={() => setAbierto(true)}
          aria-label="Abrir menú"
          aria-expanded={abierto}
          className="grid size-10 place-items-center rounded-lg hover:bg-white/10"
        >
          <Menu className="size-6" aria-hidden />
        </button>
        <span className="grid size-8 place-items-center rounded-lg bg-marca-500 text-xs font-bold">SP</span>
        <span className="truncate text-[15px] font-semibold">{modulo?.nombre ?? 'Seguridad Patrimonial'}</span>
      </header>

      {/* Móvil: cajón */}
      <div className={`fixed inset-0 z-40 lg:hidden ${abierto ? '' : 'pointer-events-none'}`} aria-hidden={!abierto}>
        <div
          className={`absolute inset-0 bg-black/50 transition-opacity ${abierto ? 'opacity-100' : 'opacity-0'}`}
          onClick={() => setAbierto(false)}
        />
        <div
          className={`absolute inset-y-0 left-0 w-[260px] max-w-[85vw] transition-transform duration-200 ${
            abierto ? 'translate-x-0' : '-translate-x-full'
          }`}
        >
          <button
            type="button"
            onClick={() => setAbierto(false)}
            aria-label="Cerrar menú"
            className="absolute right-2 top-3 z-10 grid size-9 place-items-center rounded-lg text-white/80 hover:bg-white/10"
          >
            <X className="size-5" aria-hidden />
          </button>
          <Contenido perfil={perfil} modulos={modulos} actual={actual} alNavegar={() => setAbierto(false)} />
        </div>
      </div>
    </>
  );
}
