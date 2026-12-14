'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { ArrowRight, Eye, EyeOff, Fingerprint, LoaderCircle, LockKeyhole, UserRound } from 'lucide-react';

type Estado = 'inicial' | 'verificando' | 'concedido' | 'error';

const ESTADO_TEXTO: Record<Estado, string> = {
  inicial: 'Acceso seguro',
  verificando: 'Verificando credenciales…',
  concedido: 'Acceso concedido',
  error: 'Acceso denegado'
};

/** Esquinas de escaneo alrededor del lector. */
function Esquinas() {
  const base = 'absolute size-7 border-white/75';
  return (
    <>
      <span className={`${base} left-0 top-0 rounded-tl-xl border-l-2 border-t-2`} />
      <span className={`${base} right-0 top-0 rounded-tr-xl border-r-2 border-t-2`} />
      <span className={`${base} bottom-0 left-0 rounded-bl-xl border-b-2 border-l-2`} />
      <span className={`${base} bottom-0 right-0 rounded-br-xl border-b-2 border-r-2`} />
    </>
  );
}

const claseCampo =
  'h-[52px] w-full rounded-2xl border border-white/20 bg-white/[0.09] pl-12 text-[15px] text-white placeholder:text-white/55 outline-none transition focus:border-white/50 focus:bg-white/[0.14] focus:ring-2 focus:ring-[#8b7bff]/40 disabled:opacity-60';

export function FormularioLogin({ aviso, siguiente }: { aviso: string | null; siguiente: string | null }) {
  const router = useRouter();
  const [usuario, setUsuario] = useState('');
  const [password, setPassword] = useState('');
  const [verPassword, setVerPassword] = useState(false);
  const [estado, setEstado] = useState<Estado>('inicial');
  const [error, setError] = useState<string | null>(null);
  const ocupado = estado === 'verificando' || estado === 'concedido';

  async function ingresar(e: React.FormEvent) {
    e.preventDefault();
    if (ocupado) return;
    if (!usuario.trim() || !password) {
      setEstado('error');
      setError('Escribe tu usuario y tu contraseña.');
      return;
    }
    setEstado('verificando');
    setError(null);
    try {
      const r = await fetch('/api/auth/login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ usuario: usuario.trim(), password, siguiente }),
        cache: 'no-store'
      });
      const datos = (await r.json().catch(() => ({}))) as { ok?: boolean; destino?: string; error?: string };
      if (!r.ok || !datos.ok) {
        setEstado('error');
        setError(datos.error ?? 'No fue posible iniciar sesión. Intenta de nuevo.');
        setPassword('');
        return;
      }
      setEstado('concedido');
      router.replace(datos.destino ?? '/centro-control');
      router.refresh();
    } catch {
      setEstado('error');
      setError('No hay conexión con el servidor. Revisa tu red e intenta de nuevo.');
    }
  }

  const mensaje = error ?? (estado === 'inicial' ? aviso : null);

  return (
    <section className="relative w-full max-w-[400px] overflow-hidden rounded-[30px] border border-white/25 bg-white/[0.07] px-6 pb-7 pt-7 text-white sm:pb-9 sm:pt-8 shadow-[0_30px_90px_rgba(0,0,0,0.5),inset_0_1px_0_rgba(255,255,255,0.25)] backdrop-blur-2xl backdrop-saturate-150 sm:px-10">
      {/* Reflejo del cristal */}
      <div className="pointer-events-none absolute inset-0 bg-gradient-to-b from-white/[0.14] via-transparent to-white/[0.04]" aria-hidden />

      <div className="relative">
        {/* Logotipo + título */}
        <header className="flex flex-col items-center gap-2.5 text-center">
          <span className="grid size-12 place-items-center rounded-2xl bg-marca-500 text-[17px] font-bold tracking-tight shadow-[0_4px_18px_rgba(0,72,240,0.6)]" aria-hidden>
            A
          </span>
          <h1 className="text-[19px] font-semibold tracking-tight">Seguridad Patrimonial</h1>
        </header>

        {/* Lector de huella */}
        <div className="relative mx-auto mt-5 size-[150px] sm:mt-7 sm:size-[188px]" aria-hidden>
          <Esquinas />
          <div className="absolute inset-[18px] grid sm:inset-[22px] place-items-center overflow-hidden rounded-full border border-white/50 bg-[radial-gradient(circle_at_50%_40%,#8d7dff_0%,#4b3fd0_38%,#1b1d63_75%,#12133f_100%)] animate-halo">
            <div className="absolute inset-2 rounded-full border border-white/15" />
            <Fingerprint
              className={`size-[54px] transition-colors sm:size-[66px] duration-500 ${
                estado === 'concedido' ? 'text-[#a6f4c5]' : estado === 'error' ? 'text-[#ffb4b4]' : 'text-white'
              }`}
              strokeWidth={1.35}
            />
            {estado === 'verificando' && (
              <span className="absolute inset-x-5 h-[2px] rounded-full bg-[#c9c2ff] shadow-[0_0_12px_3px_rgba(170,160,255,0.9)] animate-escaneo" />
            )}
          </div>
        </div>

        {/* Estado */}
        <p
          className={`mx-auto mt-5 w-fit rounded-full sm:mt-6 border px-4 py-1 text-[13px] font-medium ${
            estado === 'error'
              ? 'border-red-300/40 bg-red-500/15 text-red-100'
              : estado === 'concedido'
                ? 'border-emerald-300/40 bg-emerald-500/15 text-emerald-100'
                : 'border-white/20 bg-white/10 text-white/85'
          }`}
          aria-live="polite"
        >
          {ESTADO_TEXTO[estado]}
        </p>
        <div className="mt-4 flex items-center gap-3 sm:mt-5" aria-hidden>
          <span className="h-px flex-1 bg-gradient-to-r from-transparent to-white/35" />
          <span className="size-2.5 rounded-full border border-white/60" />
          <span className="h-px flex-1 bg-gradient-to-l from-transparent to-white/35" />
        </div>

        {/* Formulario */}
        <form onSubmit={ingresar} className="mt-4 space-y-3 sm:mt-5 sm:space-y-3.5" noValidate>
          <div className="relative">
            <UserRound className="pointer-events-none absolute left-4 top-1/2 size-[19px] -translate-y-1/2 text-white/75" aria-hidden />
            <input
              name="usuario"
              aria-label="Usuario"
              placeholder="Usuario"
              autoComplete="username"
              autoCapitalize="none"
              autoCorrect="off"
              spellCheck={false}
              maxLength={64}
              autoFocus
              value={usuario}
              onChange={(e) => setUsuario(e.target.value)}
              disabled={ocupado}
              className={`${claseCampo} pr-4`}
            />
          </div>
          <div className="relative">
            <LockKeyhole className="pointer-events-none absolute left-4 top-1/2 size-[19px] -translate-y-1/2 text-white/75" aria-hidden />
            <input
              name="password"
              type={verPassword ? 'text' : 'password'}
              aria-label="Contraseña"
              placeholder="Contraseña"
              autoComplete="current-password"
              maxLength={200}
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              disabled={ocupado}
              className={`${claseCampo} pr-12`}
            />
            <button
              type="button"
              onClick={() => setVerPassword((v) => !v)}
              aria-label={verPassword ? 'Ocultar contraseña' : 'Mostrar contraseña'}
              aria-pressed={verPassword}
              className="absolute right-2.5 top-1/2 grid size-9 -translate-y-1/2 place-items-center rounded-xl text-white/75 hover:bg-white/10 hover:text-white"
            >
              {verPassword ? <EyeOff className="size-[19px]" aria-hidden /> : <Eye className="size-[19px]" aria-hidden />}
            </button>
          </div>

          {mensaje && (
            <p role="alert" className="rounded-xl border border-red-300/35 bg-red-500/15 px-3.5 py-2.5 text-[13.5px] leading-snug text-red-50">
              {mensaje}
            </p>
          )}

          <button
            type="submit"
            disabled={ocupado}
            className="mt-2 flex h-[52px] w-full items-center justify-center gap-2.5 rounded-full border border-white/30 bg-white/[0.16] text-[16px] font-semibold shadow-[inset_0_1px_0_rgba(255,255,255,0.25)] transition hover:bg-white/[0.24] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/60 disabled:cursor-wait disabled:opacity-80"
          >
            {ocupado ? <LoaderCircle className="size-5 animate-spin" aria-hidden /> : <ArrowRight className="size-5" aria-hidden />}
            {estado === 'concedido' ? 'Entrando…' : 'Ingresar'}
          </button>
        </form>

        <p className="mt-5 text-center text-[12px] text-white/55 sm:mt-6">Acceso exclusivo para personal autorizado</p>
      </div>
    </section>
  );
}
