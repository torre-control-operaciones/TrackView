import type { Metadata } from 'next';
import { FormularioLogin } from '@/components/login/FormularioLogin';
import { rutaInternaSegura } from '@/lib/auth/modulos';

export const metadata: Metadata = { title: 'Iniciar sesión · Seguridad Patrimonial' };

const AVISOS: Record<string, string> = {
  inactivo: 'Tu sesión se cerró porque el usuario está inactivo o no tiene perfil. Contacta al administrador del sistema.',
  'sin-acceso': 'Tu perfil no tiene módulos asignados. Contacta al administrador del sistema.',
  inactividad: 'Tu sesión se cerró automáticamente tras 20 minutos sin actividad. Vuelve a iniciar sesión.'
};

export default async function Login({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const p = await searchParams;
  const motivo = typeof p.motivo === 'string' ? p.motivo : '';
  const siguiente = rutaInternaSegura(typeof p.siguiente === 'string' ? p.siguiente : null);

  return (
    <main className="relative grid min-h-dvh place-items-center overflow-hidden bg-[#0d0d1c] px-4 py-6 sm:py-10">
      {/* Fondo: paisaje + velos para legibilidad */}
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src="/login/paisaje.svg" alt="" aria-hidden className="absolute inset-0 size-full object-cover" />
      <div className="absolute inset-0 bg-[#0b0a1a]/20" aria-hidden />
      <div className="absolute inset-0 bg-[radial-gradient(ellipse_at_center,transparent_30%,rgba(5,5,15,0.45)_100%)]" aria-hidden />

      <FormularioLogin aviso={AVISOS[motivo] ?? null} siguiente={siguiente} />
    </main>
  );
}
