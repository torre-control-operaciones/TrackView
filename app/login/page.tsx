'use client';

import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { clienteOperacionNavegador } from '@/lib/supabase/navegador';

/** Inicio de sesión mínimo (supabaseOperacion · Auth con correo y contraseña). */
export default function Login() {
  const router = useRouter();
  const [error, setError] = useState<string | null>(null);
  const [enviando, setEnviando] = useState(false);

  async function entrar(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const f = new FormData(e.currentTarget);
    setEnviando(true);
    setError(null);
    try {
      const { error: err } = await clienteOperacionNavegador().auth.signInWithPassword({
        email: String(f.get('email') ?? '').trim(),
        password: String(f.get('password') ?? '')
      });
      if (err) throw err;
      router.replace('/');
      router.refresh();
    } catch {
      setError('Correo o contraseña incorrectos.');
      setEnviando(false);
    }
  }

  return (
    <main className="grid min-h-screen place-items-center bg-gradient-to-b from-lateral-950 to-lateral-900 p-4">
      <form onSubmit={entrar} className="w-full max-w-sm rounded-tarjeta bg-superficie p-7 shadow-xl">
        <div className="mb-6 flex items-center gap-3">
          <span className="grid size-11 place-items-center rounded-xl bg-marca-500 text-[15px] font-bold text-white">SP</span>
          <span className="text-[17px] font-semibold leading-tight">Seguridad<br />Patrimonial</span>
        </div>
        <label className="block text-sm font-medium">
          Correo
          <input name="email" type="email" required autoComplete="username"
            className="mt-1 h-11 w-full rounded-lg border border-borde px-3 outline-none focus:border-marca-500" />
        </label>
        <label className="mt-4 block text-sm font-medium">
          Contraseña
          <input name="password" type="password" required autoComplete="current-password"
            className="mt-1 h-11 w-full rounded-lg border border-borde px-3 outline-none focus:border-marca-500" />
        </label>
        {error && <p role="alert" className="mt-3 text-sm text-critico-texto">{error}</p>}
        <button type="submit" disabled={enviando}
          className="mt-6 h-11 w-full rounded-lg bg-marca-500 font-semibold text-white hover:bg-marca-600 disabled:opacity-60">
          {enviando ? 'Entrando…' : 'Iniciar sesión'}
        </button>
      </form>
    </main>
  );
}
