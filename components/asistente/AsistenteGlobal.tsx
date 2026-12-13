'use client';

import { useEffect, useRef, useState } from 'react';
import { LoaderCircle, RotateCcw, SendHorizontal, Sparkles, X } from 'lucide-react';
import { TextoIA } from './TextoIA';

interface Mensaje {
  rol: 'usuario' | 'asistente';
  texto: string;
  error?: boolean;
}

const SUGERENCIAS = [
  '¿Qué seguimientos están por vencer?',
  'Resumen de unidades en mantenimiento',
  '¿Qué focos rojos o patrones hay este mes?'
];

/**
 * Botón flotante (esquina inferior derecha) con el chat del Asistente IA.
 * Se monta una sola vez en el layout principal y queda disponible en todos
 * los módulos sin alterar sus pantallas.
 */
export function AsistenteGlobal({ nombre }: { nombre: string }) {
  const [abierto, setAbierto] = useState(false);
  const [mensajes, setMensajes] = useState<Mensaje[]>([]);
  const [texto, setTexto] = useState('');
  const [cargando, setCargando] = useState(false);
  /** Estado de la conexión con el motor de IA (se verifica al abrir el panel por primera vez). */
  const [conexion, setConexion] = useState<{ ok: boolean; mensaje: string } | null>(null);
  const lista = useRef<HTMLDivElement>(null);
  const entrada = useRef<HTMLTextAreaElement>(null);
  const boton = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    lista.current?.scrollTo({ top: lista.current.scrollHeight, behavior: 'smooth' });
  }, [mensajes, cargando]);

  useEffect(() => {
    if (!abierto || conexion) return;
    let vigente = true;
    fetch('/api/asistente-global', { cache: 'no-store' })
      .then((r) => r.json())
      .then((d: { ok?: boolean; mensaje?: string; error?: string }) => {
        if (vigente) setConexion({ ok: Boolean(d.ok), mensaje: d.mensaje ?? d.error ?? '' });
      })
      .catch(() => vigente && setConexion({ ok: false, mensaje: 'No se pudo verificar la conexión con el servidor.' }));
    return () => { vigente = false; };
  }, [abierto, conexion]);

  useEffect(() => {
    if (!abierto) return;
    entrada.current?.focus();
    const alTeclear = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setAbierto(false);
        boton.current?.focus();
      }
    };
    window.addEventListener('keydown', alTeclear);
    return () => window.removeEventListener('keydown', alTeclear);
  }, [abierto]);

  async function enviar(pregunta: string) {
    const q = pregunta.trim();
    if (!q || cargando) return;
    const historial = [...mensajes.filter((m) => !m.error), { rol: 'usuario' as const, texto: q }];
    setMensajes((m) => [...m, { rol: 'usuario', texto: q }]);
    setTexto('');
    setCargando(true);
    try {
      const r = await fetch('/api/asistente-global', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ mensajes: historial.slice(-12).map(({ rol, texto }) => ({ rol, texto })) })
      });
      const datos = (await r.json().catch(() => ({}))) as { respuesta?: string; error?: string };
      if (!r.ok || !datos.respuesta) throw new Error(datos.error || `No se pudo obtener una respuesta (HTTP ${r.status}).`);
      setMensajes((m) => [...m, { rol: 'asistente', texto: datos.respuesta as string }]);
      setConexion({ ok: true, mensaje: '' });
    } catch (e) {
      setMensajes((m) => [...m, { rol: 'asistente', texto: e instanceof Error ? e.message : 'Error de conexión.', error: true }]);
    } finally {
      setCargando(false);
      entrada.current?.focus();
    }
  }

  const primerNombre = nombre.split(/\s+/)[0] || nombre;

  return (
    <>
      {abierto && (
        <section
          role="dialog"
          aria-label="Asistente IA"
          className="fixed bottom-[5.5rem] right-4 z-50 flex h-[min(620px,calc(100dvh-7.5rem))] w-[min(400px,calc(100vw-2rem))] flex-col overflow-hidden rounded-tarjeta border border-borde bg-superficie shadow-[0_18px_48px_rgba(4,16,32,0.28)] sm:right-5"
        >
          <header className="flex items-center gap-3 bg-gradient-to-r from-lateral-950 to-lateral-activo px-4 py-3 text-white">
            <span className="grid size-9 shrink-0 place-items-center rounded-lg bg-marca-500 shadow-[0_2px_10px_rgba(0,72,240,0.45)]">
              <Sparkles className="size-[18px]" aria-hidden />
            </span>
            <div className="min-w-0 flex-1">
              <h2 className="text-[15px] font-semibold leading-tight">Asistente IA</h2>
              <p className="truncate text-xs text-white/65">Datos operativos en tiempo real</p>
            </div>
            {mensajes.length > 0 && (
              <button
                type="button"
                onClick={() => setMensajes([])}
                disabled={cargando}
                title="Nueva conversación"
                aria-label="Nueva conversación"
                className="grid size-8 place-items-center rounded-md text-white/80 hover:bg-white/10 hover:text-white disabled:opacity-40"
              >
                <RotateCcw className="size-4" aria-hidden />
              </button>
            )}
            <button
              type="button"
              onClick={() => setAbierto(false)}
              aria-label="Cerrar asistente"
              className="grid size-8 place-items-center rounded-md text-white/80 hover:bg-white/10 hover:text-white"
            >
              <X className="size-[18px]" aria-hidden />
            </button>
          </header>

          <div ref={lista} className="flex-1 space-y-3 overflow-y-auto bg-fondo/60 px-4 py-4 text-[14px] leading-relaxed" aria-live="polite">
            {conexion && !conexion.ok && (
              <p role="alert" className="rounded-xl border border-critico-borde bg-critico-fondo p-3 text-[13px] text-critico-texto">
                <b className="font-semibold">Sin conexión con la IA.</b> {conexion.mensaje}
              </p>
            )}
            {mensajes.length === 0 && (
              <div className="rounded-xl border border-marca-100 bg-marca-50 p-3.5 text-tinta">
                <p className="font-semibold">Hola, {primerNombre}.</p>
                <p className="mt-1 text-tinta-suave">
                  Pregúntame por folios abiertos o vencidos, siniestros, operadores, material por devolver,
                  unidades en taller, entregas de turno o patrones del mes.
                </p>
              </div>
            )}
            {mensajes.map((m, i) =>
              m.rol === 'usuario' ? (
                <div key={i} className="flex justify-end">
                  <p className="max-w-[85%] whitespace-pre-wrap break-words rounded-2xl rounded-br-md bg-marca-500 px-3.5 py-2 text-white">{m.texto}</p>
                </div>
              ) : (
                <div key={i} className="flex">
                  <div className={`max-w-[92%] rounded-2xl rounded-bl-md border px-3.5 py-2.5 ${
                    m.error ? 'border-critico-borde bg-critico-fondo text-critico-texto' : 'border-borde bg-superficie text-tinta'
                  }`}>
                    {m.error ? <p>{m.texto}</p> : <TextoIA texto={m.texto} />}
                  </div>
                </div>
              )
            )}
            {cargando && (
              <div className="flex items-center gap-2 text-sm text-tinta-suave">
                <LoaderCircle className="size-4 animate-spin text-marca-500" aria-hidden />
                Consultando datos en tiempo real…
              </div>
            )}
          </div>

          {mensajes.length === 0 && (
            <div className="flex flex-wrap gap-2 border-t border-borde-suave bg-superficie px-4 pt-3">
              {SUGERENCIAS.map((s) => (
                <button
                  key={s}
                  type="button"
                  onClick={() => enviar(s)}
                  disabled={cargando}
                  className="rounded-full border border-marca-100 bg-marca-50 px-3 py-1.5 text-left text-[13px] font-medium text-marca-700 transition-colors hover:border-marca-500 hover:bg-white disabled:opacity-50"
                >
                  {s}
                </button>
              ))}
            </div>
          )}

          <form
            onSubmit={(e) => { e.preventDefault(); void enviar(texto); }}
            className="flex items-end gap-2 bg-superficie p-3"
          >
            <label htmlFor="pregunta-asistente" className="sr-only">Escribe tu pregunta</label>
            <textarea
              id="pregunta-asistente"
              ref={entrada}
              rows={1}
              value={texto}
              maxLength={2000}
              onChange={(e) => setTexto(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter' && !e.shiftKey) {
                  e.preventDefault();
                  void enviar(texto);
                }
              }}
              placeholder="Pregunta sobre la operación…"
              className="max-h-28 min-h-[42px] flex-1 resize-none rounded-lg border border-borde bg-superficie px-3 py-2.5 text-[14px] outline-none placeholder:text-tinta-suave/70 focus:border-marca-500 focus:ring-2 focus:ring-marca-100"
            />
            <button
              type="submit"
              disabled={cargando || !texto.trim()}
              aria-label="Enviar pregunta"
              className="grid size-[42px] shrink-0 place-items-center rounded-lg bg-marca-500 text-white transition-colors hover:bg-marca-600 disabled:opacity-40"
            >
              <SendHorizontal className="size-[18px]" aria-hidden />
            </button>
          </form>
        </section>
      )}

      <button
        ref={boton}
        type="button"
        onClick={() => setAbierto((a) => !a)}
        aria-expanded={abierto}
        aria-label={abierto ? 'Cerrar asistente IA' : 'Abrir asistente IA'}
        title="Asistente IA"
        className="fixed bottom-4 right-4 z-50 grid size-14 place-items-center rounded-full border border-lateral-borde bg-gradient-to-br from-lateral-950 to-lateral-activo text-white shadow-[0_8px_24px_rgba(4,16,32,0.35)] ring-2 ring-marca-500/60 transition-transform hover:scale-105 focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-marca-500 sm:right-5"
      >
        {abierto ? <X className="size-6" aria-hidden /> : <Sparkles className="size-6 text-white" aria-hidden />}
        {!abierto && <span className="absolute right-0.5 top-0.5 size-3 rounded-full border-2 border-lateral-950 bg-marca-500" aria-hidden />}
      </button>
    </>
  );
}
