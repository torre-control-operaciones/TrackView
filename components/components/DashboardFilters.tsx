'use client';

import { Icon } from './Icons';

export type FiltrosDash = {
  periodo: '30' | '90' | '365';
  region: string;
  comparativo: boolean;
};

export default function DashboardFilters({
  value,
  onChange,
  regiones = ['Todas', 'Centro', 'Bajío', 'Norte', 'Pacífico', 'Sur'],
  ocultarRegion = false,
  ocultarComparativo = false
}: {
  value: FiltrosDash;
  onChange: (v: FiltrosDash) => void;
  regiones?: string[];
  ocultarRegion?: boolean;
  ocultarComparativo?: boolean;
}) {
  return (
    <div style={{ display: 'flex', gap: 10, marginBottom: 14, flexWrap: 'wrap', alignItems: 'center' }}>
      {(['30', '90', '365'] as const).map((p) => (
        <span key={p} className={'chip' + (value.periodo === p ? ' on' : '')}
          style={{ cursor: 'pointer' }} onClick={() => onChange({ ...value, periodo: p })}>
          {p === '365' ? '12 meses' : p + ' días'}
        </span>
      ))}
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
