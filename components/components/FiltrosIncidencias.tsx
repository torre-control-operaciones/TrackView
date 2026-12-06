'use client';

/** Filtros propios de Dashboard · Incidencias (corredores, tipos y fechas). */
export type FiltrosIncidencias = {
  periodo: '30' | '90' | '365' | 'personalizado';
  corredor: string;
  tipo: string;
  desde: string;
  hasta: string;
};

const PERIODOS = [
  { key: '30', label: '30 días' },
  { key: '90', label: '90 días' },
  { key: '365', label: '12 meses' },
  { key: 'personalizado', label: 'Personalizado' }
] as const;

export default function FiltrosIncidencias({
  value,
  onChange,
  corredores,
  tipos
}: {
  value: FiltrosIncidencias;
  onChange: (v: FiltrosIncidencias) => void;
  corredores: string[];
  tipos: string[];
}) {
  return (
    <div style={{ display: 'flex', gap: 10, marginBottom: 14, flexWrap: 'wrap', alignItems: 'center' }}>
      {PERIODOS.map((p) => (
        <span key={p.key} className={'chip' + (value.periodo === p.key ? ' on' : '')}
          style={{ cursor: 'pointer' }} onClick={() => onChange({ ...value, periodo: p.key })}>
          {p.label}
        </span>
      ))}

      <label className="field" style={{ minWidth: 190 }}>
        <select value={value.corredor}
          onChange={(e) => onChange({ ...value, corredor: e.target.value })}
          style={{ border: 'none', background: 'none', outline: 'none', flex: 1 }}>
          <option value="Todos">Corredor: Todos</option>
          {corredores.map((c) => <option key={c} value={c}>Corredor: {c}</option>)}
        </select>
      </label>

      <label className="field" style={{ minWidth: 190 }}>
        <select value={value.tipo}
          onChange={(e) => onChange({ ...value, tipo: e.target.value })}
          style={{ border: 'none', background: 'none', outline: 'none', flex: 1 }}>
          <option value="Todas">Tipo: Todas</option>
          {tipos.map((t) => <option key={t} value={t}>Tipo: {t}</option>)}
        </select>
      </label>

      {value.periodo === 'personalizado' && (
        <>
          <label className="field" style={{ minWidth: 150 }}>
            <span style={{ color: 'var(--muted)', fontSize: 12 }}>Desde</span>
            <input type="date" value={value.desde} aria-label="Desde"
              onChange={(e) => onChange({ ...value, desde: e.target.value })}
              style={{ border: 'none', background: 'none', outline: 'none', flex: 1, color: 'inherit' }} />
          </label>
          <label className="field" style={{ minWidth: 150 }}>
            <span style={{ color: 'var(--muted)', fontSize: 12 }}>Hasta</span>
            <input type="date" value={value.hasta} aria-label="Hasta"
              onChange={(e) => onChange({ ...value, hasta: e.target.value })}
              style={{ border: 'none', background: 'none', outline: 'none', flex: 1, color: 'inherit' }} />
          </label>
        </>
      )}
    </div>
  );
}
