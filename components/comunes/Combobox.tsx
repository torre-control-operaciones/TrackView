'use client';

import { useEffect, useId, useMemo, useRef, useState } from 'react';
import { ChevronDown, X } from 'lucide-react';

/**
 * Selector con buscador integrado (combobox) ligero.
 * - Las opciones se normalizan una sola vez (useMemo) y el filtrado es en memoria.
 * - Solo se pintan los primeros `limite` resultados: abrir y escribir es instantáneo
 *   aunque el catálogo tenga miles de registros.
 */
export interface OpcionCombobox {
  valor: string;
  /** Texto principal (lo que queda escrito al elegir). */
  texto: string;
  /** Texto secundario (placas, marca, tipo…); también se busca. */
  detalle?: string | null;
}

const normalizar = (v: string) =>
  v.normalize('NFD').replace(/[̀-ͯ]/g, '').toUpperCase().replace(/[\s\-_.\/·,;]/g, '');

export function Combobox({
  id, valor, alCambiar, opciones, placeholder = 'Escribe para buscar…', textoVacio, limite = 50,
  className = '', claseEntrada = '', invalido = false, permitirLibre = false, deshabilitado = false, etiquetaAria,
  describedBy
}: {
  id?: string;
  valor: string;
  alCambiar: (valor: string) => void;
  opciones: OpcionCombobox[];
  placeholder?: string;
  /** Si se indica, se ofrece una opción para dejar el campo vacío con este texto. */
  textoVacio?: string;
  limite?: number;
  className?: string;
  claseEntrada?: string;
  invalido?: boolean;
  /** Enter con un texto que no coincide con ninguna opción lo aplica tal cual. */
  permitirLibre?: boolean;
  deshabilitado?: boolean;
  etiquetaAria?: string;
  describedBy?: string;
}) {
  const idBase = useId();
  const idLista = `${idBase}-lista`;
  const [abierto, setAbierto] = useState(false);
  const [texto, setTexto] = useState('');
  const [activo, setActivo] = useState(0);
  const contenedor = useRef<HTMLDivElement>(null);
  const lista = useRef<HTMLUListElement>(null);

  // Índice de búsqueda precalculado una sola vez por catálogo.
  const indice = useMemo(
    () => opciones.map((o) => ({ o, clave: normalizar(`${o.valor} ${o.texto} ${o.detalle ?? ''}`) })),
    [opciones]
  );
  const seleccionada = useMemo(() => opciones.find((o) => o.valor === valor) ?? null, [opciones, valor]);

  const resultados = useMemo(() => {
    if (!abierto) return [];
    const q = normalizar(texto);
    const salida: OpcionCombobox[] = [];
    for (const x of indice) {
      if (!q || x.clave.includes(q)) {
        salida.push(x.o);
        if (salida.length >= limite) break;
      }
    }
    return salida;
  }, [abierto, texto, indice, limite]);

  const conVacio = textoVacio !== undefined && !texto.trim();
  const total = resultados.length + (conVacio ? 1 : 0);

  useEffect(() => {
    if (!abierto) return;
    const fuera = (e: PointerEvent) => {
      if (!contenedor.current?.contains(e.target as Node)) cerrar();
    };
    document.addEventListener('pointerdown', fuera);
    return () => document.removeEventListener('pointerdown', fuera);
  }, [abierto]);

  useEffect(() => {
    lista.current?.querySelector<HTMLElement>(`[data-indice="${activo}"]`)?.scrollIntoView({ block: 'nearest' });
  }, [activo]);

  function abrir() {
    if (deshabilitado) return;
    setTexto('');
    setActivo(0);
    setAbierto(true);
  }

  function cerrar() {
    setAbierto(false);
    setTexto('');
  }

  function elegir(v: string) {
    alCambiar(v);
    cerrar();
  }

  function elegirIndice(n: number) {
    if (conVacio) {
      if (n === 0) return elegir('');
      n -= 1;
    }
    const o = resultados[n];
    if (o) elegir(o.valor);
  }

  function teclear(e: React.KeyboardEvent<HTMLInputElement>) {
    if (e.key === 'ArrowDown') {
      e.preventDefault();
      if (!abierto) return abrir();
      setActivo((a) => Math.min(total - 1, a + 1));
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      setActivo((a) => Math.max(0, a - 1));
    } else if (e.key === 'Enter') {
      if (!abierto) return;
      e.preventDefault();
      if (permitirLibre && texto.trim() && !resultados.some((o) => normalizar(o.texto) === normalizar(texto))) {
        return elegir(texto.trim());
      }
      if (total) elegirIndice(activo);
    } else if (e.key === 'Escape') {
      if (abierto) { e.preventDefault(); e.stopPropagation(); cerrar(); }
    } else if (e.key === 'Tab') {
      cerrar();
    }
  }

  const mostrado = abierto ? texto : seleccionada ? seleccionada.texto : valor;

  return (
    <div ref={contenedor} className={`relative ${className}`}>
      <input
        id={id}
        role="combobox"
        aria-expanded={abierto}
        aria-controls={idLista}
        aria-autocomplete="list"
        aria-invalid={invalido || undefined}
        aria-label={etiquetaAria}
        aria-describedby={describedBy}
        aria-activedescendant={abierto && total ? `${idBase}-op-${activo}` : undefined}
        autoComplete="off"
        disabled={deshabilitado}
        value={mostrado}
        placeholder={abierto && seleccionada ? seleccionada.texto : placeholder}
        onFocus={abrir}
        onClick={() => !abierto && abrir()}
        onChange={(e) => { setTexto(e.target.value); setActivo(0); if (!abierto) setAbierto(true); }}
        onKeyDown={teclear}
        className={`${claseEntrada} truncate pr-9 ${invalido ? '!border-critico-texto' : ''}`}
      />
      {valor && !abierto && !deshabilitado && textoVacio !== undefined ? (
        <button
          type="button"
          tabIndex={-1}
          aria-label="Limpiar selección"
          onClick={() => alCambiar('')}
          className="absolute right-2 top-1/2 grid size-6 -translate-y-1/2 place-items-center rounded-full text-tinta-suave hover:bg-fondo"
        >
          <X className="size-4" aria-hidden />
        </button>
      ) : (
        <ChevronDown className="pointer-events-none absolute right-3 top-1/2 size-5 -translate-y-1/2 text-tinta-suave" aria-hidden />
      )}
      {abierto && (
        <ul
          ref={lista}
          id={idLista}
          role="listbox"
          className="absolute left-0 z-30 mt-1 max-h-64 w-full min-w-[220px] overflow-y-auto rounded-lg border border-borde bg-superficie py-1 shadow-lg"
        >
          {conVacio && (
            <li
              id={`${idBase}-op-0`}
              data-indice={0}
              role="option"
              aria-selected={!valor}
              onPointerDown={(e) => { e.preventDefault(); elegir(''); }}
              onMouseEnter={() => setActivo(0)}
              className={`cursor-pointer px-3 py-2 text-sm italic text-tinta-suave ${activo === 0 ? 'bg-marca-50' : ''}`}
            >
              {textoVacio}
            </li>
          )}
          {resultados.map((o, n) => {
            const i = n + (conVacio ? 1 : 0);
            return (
              <li
                key={o.valor}
                id={`${idBase}-op-${i}`}
                data-indice={i}
                role="option"
                aria-selected={o.valor === valor}
                onPointerDown={(e) => { e.preventDefault(); elegir(o.valor); }}
                onMouseEnter={() => setActivo(i)}
                className={`flex cursor-pointer items-baseline gap-2 px-3 py-2 text-sm ${activo === i ? 'bg-marca-50' : ''} ${
                  o.valor === valor ? 'font-semibold text-marca-600' : 'text-tinta'
                }`}
              >
                <span className="shrink-0">{o.texto}</span>
                {o.detalle && <span className="min-w-0 truncate text-xs text-tinta-suave">{o.detalle}</span>}
              </li>
            );
          })}
          {!resultados.length && (
            <li className="px-3 py-2 text-sm text-tinta-suave">
              {permitirLibre && texto.trim() ? `Enter para buscar “${texto.trim()}”` : 'Sin coincidencias.'}
            </li>
          )}
          {resultados.length >= limite && (
            <li className="px-3 py-1.5 text-xs text-tinta-suave">Mostrando los primeros {limite}; escribe para afinar.</li>
          )}
        </ul>
      )}
    </div>
  );
}
