'use client';

import { useRef, useState, type ChangeEvent } from 'react';
import { Icon } from './Icons';
import { dataService, type TablaCarga } from '@/lib/dataService';

const AYUDA: Record<TablaCarga, string> = {
  Incidencias: 'CSV de incidencias',
  Estadias: 'CSV de estadías',
  Unidades: 'CSV de unidades',
  Remolques: 'CSV de remolques',
  Camaras: 'CSV de cámaras',
  Velocidades: 'CSV de velocidades'
};

/**
 * Botón reutilizable para subir un CSV a una tabla concreta.
 * No cambia el diseño: usa las mismas clases .btn y .field del resto de la app.
 */
export default function BotonCargaCSV({
  tabla,
  etiqueta,
  puedeEditar = true
}: {
  tabla: TablaCarga;
  etiqueta?: string;
  puedeEditar?: boolean;
}) {
  const inputRef = useRef<HTMLInputElement>(null);
  const [ocupado, setOcupado] = useState(false);
  const [mensaje, setMensaje] = useState('');

  async function cargar(e: ChangeEvent<HTMLInputElement>) {
    const archivo = e.target.files?.[0];
    if (!archivo) return;
    setOcupado(true);
    setMensaje('Leyendo ' + archivo.name + '…');
    try {
      const texto = await archivo.text();
      const r = await dataService.importarCarga(tabla, texto);
      setMensaje(
        r.insertados + ' fila(s) nueva(s)' +
        ((r.actualizados ?? 0) > 0 ? ' · ' + (r.actualizados ?? 0) + ' actualizada(s)' : '') +
        (r.ignorados > 0 ? ' · ' + r.ignorados + ' sin cambios/omitida(s)' : '')
      );
    } catch (err) {
      const texto = err instanceof Error ? err.message : String(err);
      setMensaje('No se pudo cargar: ' + texto);
    } finally {
      setOcupado(false);
      if (inputRef.current) inputRef.current.value = '';
    }
  }

  if (!puedeEditar) return null;

  return (
    <div style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap', marginBottom: 12 }}>
      <button
        type="button"
        className="btn ghost"
        disabled={ocupado}
        title={AYUDA[tabla]}
        onClick={() => inputRef.current?.click()}
      >
        <Icon name="i-plus" />
        {ocupado ? 'Subiendo…' : (etiqueta || 'Subir CSV')}
      </button>
      <input
        ref={inputRef}
        type="file"
        accept=".csv,text/csv"
        hidden
        onChange={cargar}
      />
      {mensaje && <small style={{ color: 'var(--muted)' }}>{mensaje}</small>}
    </div>
  );
}
