'use client';

import { Icon } from './Icons';

export type FiltrosDash = {
  periodo: '30' | '90' | '365' | 'personalizado';
  region: string;
  comparativo: boolean;
  /** Solo para periodo "personalizado". */
  desde?: string;
  hasta?: string;
};

export default function DashboardFilters({
  value,
  onChange,
  regiones = ['Todas', 'Centro', 'Bajío', 'Norte', 'Pacífico', 'Sur'],
  ocultarRegion = false,
  ocultarComparativo = false,
  conFechas = false
}: {
  value: FiltrosDash;
  onChange: (v: FiltrosDash) => void;
  regiones?: string[];
  ocultarRegion?: boolean;
  ocultarComparativo?: boolean;
  conFechas?: boolean;
}) {
  return (
    <div style={{ display: 'flex', gap: 10, marginBottom: 14, flexWrap: 'wrap', alignItems: 'center' }}>
      {(['30', '90', '365'] as const).map((p) => (
        <span key={p} className={'chip' + (value.periodo === p ? ' on' : '')}
          style={{ cursor: 'pointer' }} onClick={() => onChange({ ...value, periodo: p })}>
          {p === '365' ? '12 meses' : p + ' días'}
        </span>
      ))}
      {conFechas && (
        <span className={'chip' + (value.periodo === 'personalizado' ? ' on' : '')}
          style={{ cursor: 'pointer' }} onClick={() => onChange({ ...value, periodo: 'personalizado' })}>
          Personalizado
        </span>
      )}
      {conFechas && value.periodo === 'personalizado' && (
        <>
          <label className="field" style={{ minWidth: 150 }}>
            <span style={{ color: 'var(--muted)', fontSize: 12 }}>Desde</span>
            <input type="date" value={value.desde || ''} aria-label="Desde"
              onChange={(e) => onChange({ ...value, desde: e.target.value })}
              style={{ border: 'none', background: 'none', outline: 'none', flex: 1, color: 'inherit' }} />
          </label>
          <label className="field" style={{ minWidth: 150 }}>
            <span style={{ color: 'var(--muted)', fontSize: 12 }}>Hasta</span>
            <input type="date" value={value.hasta || ''} aria-label="Hasta"
              onChange={(e) => onChange({ ...value, hasta: e.target.value })}
              style={{ border: 'none', background: 'none', outline: 'none', flex: 1, color: 'inherit' }} />
          </label>
        </>
      )}
      {!ocultarRegion && (
        <label className="field" style={{ minWidth: 170 }}>
          <Icon name="i-target" />
          <select value={value.region} onChange={(e) => onChange({ ...value, region: e.target.value })}
            style={{ border: 'none', background: 'none', outline: 'none', flex: 1 }}>
            {regiones.map((r) => <option key={r} value={r}>Región: {r}</option>)}
          </select>
        </label>
      )}
      {!ocultarComparativo && (
        <span className={'chip' + (value.comparativo ? ' on' : '')}
          style={{ cursor: 'pointer' }} onClick={() => onChange({ ...value, comparativo: !value.comparativo })}>
          Comparativo anual
        </span>
      )}
    </div>
  );
}
