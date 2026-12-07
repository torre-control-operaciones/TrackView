'use client';

import { useMemo, useRef, useState } from 'react';
import type { Unidad } from '@/lib/types';

/**
 * Campo de unidad con búsqueda y texto libre.
 * Al escribir filtra las unidades existentes; si el usuario captura un ECO que
 * no existe (por ejemplo T-15), ese texto se conserva como valor.
 */
export default function UnidadCombobox({
  id, value, onChange, unidades, placeholder = 'Buscar o capturar unidad', required = false
}: {
  id?: string;
  value: string;
  onChange: (valor: string) => void;
  unidades: Unidad[];
  placeholder?: string;
  required?: boolean;
}) {
  const [abierto, setAbierto] = useState(false);
  const [resaltado, setResaltado] = useState(0);
  const cerrando = useRef<ReturnType<typeof setTimeout> | null>(null);

  const opciones = useMemo(() => {
    const texto = value.trim().toLowerCase();
    const ecos = unidades
      .map((u) => u.id_eco)
      .filter((x): x is string => Boolean(x));
    if (!texto) return ecos.slice(0, 40);
    return ecos.filter((x) => x.toLowerCase().includes(texto)).slice(0, 40);
  }, [unidades, value]);

  function elegir(eco: string) {
    onChange(eco);
    setAbierto(false);
  }

  function alTeclear(e: React.KeyboardEvent<HTMLInputElement>) {
    if (e.key === 'ArrowDown') {
      e.preventDefault();
      setAbierto(true);
      setResaltado((i) => Math.min(i + 1, opciones.length - 1));
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      setResaltado((i) => Math.max(i - 1, 0));
    } else if (e.key === 'Enter' && abierto && opciones[resaltado]) {
      e.preventDefault();
      elegir(opciones[resaltado]);
    } else if (e.key === 'Escape') {
      setAbierto(false);
    }
  }

  return (
    <div style={{ position: 'relative' }}>
      <input
        id={id}
        value={value}
        required={required}
        autoComplete="off"
        placeholder={placeholder}
        onChange={(e) => { onChange(e.target.value); setAbierto(true); setResaltado(0); }}
        onFocus={() => setAbierto(true)}
        onKeyDown={alTeclear}
        onBlur={() => { cerrando.current = setTimeout(() => setAbierto(false), 120); }}
      />
      {abierto && opciones.length > 0 && (
        <ul
          role="listbox"
          style={{
            position: 'absolute', zIndex: 60, left: 0, right: 0, top: 'calc(100% + 4px)',
            margin: 0, padding: 4, listStyle: 'none', maxHeight: 220, overflowY: 'auto',
            background: 'var(--panel)', border: '1px solid var(--line)',
            borderRadius: 10, boxShadow: '0 12px 30px rgba(0,0,0,.18)'
          }}
        >
          {opciones.map((eco, i) => (
            <li
              key={eco}
              role="option"
              aria-selected={i === resaltado}
              onMouseDown={(e) => { e.preventDefault(); if (cerrando.current) clearTimeout(cerrando.current); elegir(eco); }}
              onMouseEnter={() => setResaltado(i)}
              style={{
                padding: '8px 10px', borderRadius: 8, cursor: 'pointer', fontSize: 13,
                background: i === resaltado ? 'var(--navy)' : 'transparent',
                color: i === resaltado ? '#fff' : 'inherit'
              }}
            >
              {eco}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
