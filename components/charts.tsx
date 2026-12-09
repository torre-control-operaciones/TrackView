'use client';

import { GEO_VIEW, MEXICO_PATH, geoXY, type GeoPoint } from '@/lib/geo';

export type { GeoPoint } from '@/lib/geo';

export type BarItem = { label: string; value: number };

const PALETA = [
  '#3F73D6', '#639922', '#F5C04A', '#E24B4A', '#F4A261',
  '#F26B9B', '#47C79B', '#8B5CF6', '#0EA5E9', '#14B8A6'
];

function coordCirculo(cx: number, cy: number, r: number, angulo: number) {
  const rad = angulo * 2 * Math.PI - Math.PI / 2;
  return [cx + r * Math.cos(rad), cy + r * Math.sin(rad)] as const;
}

function sector(cx: number, cy: number, r: number, desde: number, hasta: number) {
  if (hasta - desde >= 0.9999) {
    return `M ${cx} ${cy} L ${cx} ${cy - r} A ${r} ${r} 0 1 1 ${cx - 0.01} ${cy - r} Z`;
  }
  const [x0, y0] = coordCirculo(cx, cy, r, desde);
  const [x1, y1] = coordCirculo(cx, cy, r, hasta);
  const grande = hasta - desde > 0.5 ? 1 : 0;
  return `M ${cx} ${cy} L ${x0} ${y0} A ${r} ${r} 0 ${grande} 1 ${x1} ${y1} Z`;
}

/** Gráfica circular (pastel) con leyenda, sin librerías externas. */
export function PieChart({ items, titulo }: { items: BarItem[]; titulo?: string }) {
  const total = items.reduce((s, i) => s + Math.max(0, i.value), 0);
  if (items.length === 0 || total === 0) return <div className="empty">Sin datos en el periodo.</div>;
  let acumulado = 0;
  const segmentos = items.map((i, idx) => {
    const inicio = acumulado / total;
    acumulado += Math.max(0, i.value);
    const fin = acumulado / total;
    return { ...i, inicio, fin, color: PALETA[idx % PALETA.length] };
  });
  return (
    <div style={{ display: 'flex', flexWrap: 'wrap', gap: 18, alignItems: 'center' }}>
      <svg viewBox="0 0 180 180" width={190} height={190} role="img" aria-label={titulo || 'Gráfica circular'}>
        {segmentos.map((s) => (
          <path key={s.label} d={sector(90, 90, 86, s.inicio, s.fin)} fill={s.color} stroke="var(--panel)" strokeWidth={1.5}>
            <title>{`${s.label}: ${s.value} (${Math.round((s.value / total) * 100)}%)`}</title>
          </path>
        ))}
      </svg>
      <div style={{ display: 'grid', gap: 6, flex: '1 1 200px', minWidth: 180 }}>
        {segmentos.map((s) => (
          <div key={s.label} style={{ display: 'grid', gridTemplateColumns: '12px 1fr auto auto', gap: 8, alignItems: 'center', fontSize: 12 }}>
            <span style={{ width: 10, height: 10, borderRadius: 3, background: s.color }} />
            <span style={{ color: 'var(--muted)' }}>{s.label}</span>
            <b>{s.value}</b>
            <small style={{ color: 'var(--muted)', minWidth: 34, textAlign: 'right' }}>{Math.round((s.value / total) * 100)}%</small>
          </div>
        ))}
      </div>
    </div>
  );
}

export function BarList({ items, tono = 'accent', formatear }: {
  items: BarItem[];
  tono?: 'accent' | 'gold' | 'red';
  formatear?: (valor: number) => string;
}) {
  const max = Math.max(1, ...items.map((i) => i.value));
  const color = tono === 'gold' ? 'var(--gold)' : tono === 'red' ? 'var(--red)' : 'var(--accent)';
  return (
    <div style={{ display: 'grid', gap: 8 }}>
      {items.map((i) => (
        <div key={i.label} style={{ display: 'grid', gridTemplateColumns: 'minmax(120px,1fr) 3fr auto', gap: 10, alignItems: 'center' }}>
          <span style={{ fontSize: 12, color: 'var(--muted)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{i.label}</span>
          <span style={{ height: 10, borderRadius: 'var(--r-sm)', background: 'var(--soft)', overflow: 'hidden' }}>
            <span style={{ display: 'block', height: '100%', width: (i.value / max) * 100 + '%', background: color, borderRadius: 'var(--r-sm)' }} />
          </span>
          <b style={{ fontSize: 12, minWidth: 28, textAlign: 'right' }}>{formatear ? formatear(i.value) : i.value}</b>
        </div>
      ))}
      {items.length === 0 && <div className="empty">Sin datos en el periodo.</div>}
    </div>
  );
}

export function MonthlyCompare({ data }: { data: { mes: string; a: number; b: number }[] }) {
  const max = Math.max(1, ...data.flatMap((d) => [d.a, d.b]));
  return (
    <div style={{ display: 'flex', alignItems: 'flex-end', gap: 6, height: 150, overflowX: 'auto' }}>
      {data.map((d) => (
        <div key={d.mes} style={{ minWidth: 34, textAlign: 'center' }} title={`${d.mes}: ${d.a} / ${d.b}`}>
          <div style={{ display: 'flex', alignItems: 'flex-end', justifyContent: 'center', gap: 2, height: 120 }}>
            {[{ v: d.a, color: 'var(--accent)' }, { v: d.b, color: 'var(--gold)' }].map((s, idx) => (
              <div key={idx} style={{
                display: 'flex', flexDirection: 'column', alignItems: 'center',
                justifyContent: 'flex-end', height: '100%'
              }}>
                <span style={{ fontSize: 9, lineHeight: 1, marginBottom: 2, color: 'var(--muted)' }}>{s.v}</span>
                <span style={{
                  width: 12, height: Math.max(2, (s.v / max) * 104), background: s.color,
                  borderRadius: 'var(--r-sm) var(--r-sm) 0 0'
                }} />
              </div>
            ))}
          </div>
          <small style={{ fontSize: 10, color: 'var(--muted)' }}>{d.mes}</small>
        </div>
      ))}
    </div>
  );
}

/**
 * Tendencia de visibilidad por semana (0–100 %). Línea con área, objetivo
 * punteado y etiquetas de valor. Sin librerías externas.
 */
export function VisibilityTrend({
  data,
  meta = 90,
  alto = 170
}: {
  data: { label: string; value: number }[];
  meta?: number;
  alto?: number;
}) {
  if (data.length === 0) return <div className="empty">Sin semanas de cámara.</div>;
  const ancho = 340;
  const pad = { top: 18, right: 8, bottom: 24, left: 8 };
  const w = ancho - pad.left - pad.right;
  const h = alto - pad.top - pad.bottom;
  const x = (i: number) => pad.left + (data.length === 1 ? w / 2 : (i / (data.length - 1)) * w);
  const y = (v: number) => pad.top + (1 - Math.min(100, Math.max(0, v)) / 100) * h;
  const puntos = data.map((d, i) => `${x(i)},${y(d.value)}`).join(' ');
  const area = `${pad.left},${pad.top + h} ${puntos} ${pad.left + w},${pad.top + h}`;
  const color = (v: number) => v >= 90 ? '#47C79B' : v >= 70 ? '#F5C04A' : '#E24B4A';
  return (
    <div style={{ width: '100%' }}>
      <svg viewBox={`0 0 ${ancho} ${alto}`} width="100%" role="img" aria-label="Visibilidad por semana">
        <defs>
          <linearGradient id="vis-area" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="#3F73D6" stopOpacity="0.28" />
            <stop offset="100%" stopColor="#3F73D6" stopOpacity="0.02" />
          </linearGradient>
        </defs>
        {[0, 25, 50, 75, 100].map((g) => (
          <g key={g}>
            <line x1={pad.left} x2={pad.left + w} y1={y(g)} y2={y(g)}
              stroke="#E4E8F2" strokeWidth={1} />
            <text x={pad.left - 2} y={y(g) + 3} textAnchor="end" fontSize="7" fill="#6B7497">{g}</text>
          </g>
        ))}
        <line x1={pad.left} x2={pad.left + w} y1={y(meta)} y2={y(meta)}
          stroke="#F5C04A" strokeWidth={1.4} strokeDasharray="5 4" />
        <polygon points={area} fill="url(#vis-area)" />
        <polyline points={puntos} fill="none" stroke="#3F73D6" strokeWidth={2.6}
          strokeLinejoin="round" strokeLinecap="round" />
        {data.map((d, i) => (
          <g key={d.label}>
            <circle cx={x(i)} cy={y(d.value)} r={3.4} fill={color(d.value)} stroke="#FFFFFF" strokeWidth={1.5}>
              <title>{`${d.label}: ${d.value}% de visibilidad`}</title>
            </circle>
            {(data.length <= 10 || i % 2 === 0 || i === data.length - 1) && (
              <>
                <text x={x(i)} y={y(d.value) - 8} textAnchor="middle" fontSize="7.5" fontWeight="700" fill="#16204A">
                  {d.value}%
                </text>
                <text x={x(i)} y={alto - 6} textAnchor="middle" fontSize="5.5" fill="#6B7497">
                  {d.label}
                </text>
              </>
            )}
          </g>
        ))}
      </svg>
      <small style={{ color: 'var(--muted)' }}>
        Verde ≥ 90 % · ámbar ≥ 70 % · rojo por debajo · línea punteada = meta {meta} %
      </small>
    </div>
  );
}

function mezclaColor(a: number[], b: number[], t: number) {
  const k = Math.min(1, Math.max(0, t));
  const c = a.map((v, i) => Math.round(v + (b[i] - v) * k));
  return `rgb(${c[0]},${c[1]},${c[2]})`;
}

/** Azul claro -> medio -> fuerte, siempre opaco. */
function colorBurbuja(t: number) {
  if (t <= 0.5) return mezclaColor([169, 196, 244], [63, 115, 214], t / 0.5);
  return mezclaColor([63, 115, 214], [30, 63, 143], (t - 0.5) / 0.5);
}

/**
 * Mapa de México con burbujas de calor.
 * Las coordenadas reales se dibujan con borde sólido; las que se deducen de
 * UBICACION llevan borde punteado. Los puntos del mismo lugar se agrupan.
 */
export function GeoBubbles({ puntos }: { puntos: GeoPoint[] }) {
  const grupos = new Map<string, { x: number; y: number; label: string; valor: number; aprox: boolean }>();
  puntos.forEach((p) => {
    if (!Number.isFinite(p.lat) || !Number.isFinite(p.lng)) return;
    const valor = p.valor && p.valor > 0 ? p.valor : 1;
    const clave = p.lat.toFixed(2) + ',' + p.lng.toFixed(2);
    const actual = grupos.get(clave);
    if (actual) {
      actual.valor += valor;
      if (!p.aprox) actual.aprox = false;
    } else {
      const { x, y } = geoXY(p.lat, p.lng);
      grupos.set(clave, { x, y, label: p.label, valor, aprox: !!p.aprox });
    }
  });
  const lista = Array.from(grupos.values()).sort((a, b) => a.valor - b.valor);
  const max = Math.max(1, ...lista.map((g) => g.valor));
  const aproximadas = lista.filter((g) => g.aprox).length;

  return (
    <div style={{
      position: 'relative',
      borderRadius: 'var(--r-lg)',
      border: '1px solid var(--line)',
      background: 'linear-gradient(180deg,#F4F8FE,#E8F0FB)',
      overflow: 'hidden'
    }}>
      <svg viewBox={`0 0 ${GEO_VIEW.w} ${GEO_VIEW.h}`}
        style={{ display: 'block', width: '100%', height: 'auto' }}
        role="img" aria-label="Mapa de calor geográfico de incidencias">
        <path d={MEXICO_PATH} fill="#DFE8F7" stroke="#A9B8D6" strokeWidth={1}
          strokeLinejoin="round" />
        {lista.map((g, i) => {
          const t = Math.sqrt(g.valor / max);
          return (
            <circle key={i} cx={g.x} cy={g.y} r={2.6 + t * 9.4}
              fill={colorBurbuja(t)} fillOpacity={0.85}
              stroke={g.aprox ? '#FFFFFF' : '#16204A'}
              strokeWidth={g.aprox ? 1.2 : 0.8}
              strokeDasharray={g.aprox ? '2 1.5' : undefined}>
              <title>{`${g.label} · ${g.valor} incidencia(s)${g.aprox ? ' · ubicación aproximada' : ''}`}</title>
            </circle>
          );
        })}
      </svg>
      {lista.length === 0 && (
        <div className="empty" style={{
          position: 'absolute', inset: 0, display: 'grid', placeItems: 'center',
          border: 'none', background: 'rgba(244,248,254,.82)'
        }}>Sin coordenadas ni ubicaciones reconocidas en el periodo.</div>
      )}
      <small style={{
        position: 'absolute', left: 10, bottom: 8, right: 10, fontSize: 10,
        color: 'var(--muted)', display: 'flex', flexWrap: 'wrap', gap: 10
      }}>
        <span>Burbuja = incidencias</span>
        <span>● coordenada real</span>
        <span>○ ubicación aproximada{aproximadas ? ` (${aproximadas})` : ''}</span>
      </small>
    </div>
  );
}

const DIAS = ['Lun', 'Mar', 'Mié', 'Jue', 'Vie', 'Sáb', 'Dom'];
const BLOQUES = ['0-3', '3-6', '6-9', '9-12', '12-15', '15-18', '18-21', '21-24'];

/** Minutos desde las 00:00 según HORA (fracción de Excel, HHMM o HH:MM). */
function minutosDeHora(hora?: string | null): number | null {
  const s = (hora ?? '').trim().replace(',', '.');
  if (!s) return null;
  if (/^\d+(\.\d+)?$/.test(s)) {
    const n = Number(s);
    if (n > 0 && n < 1) return Math.round(n * 1440) % 1440;
    if (n >= 1 && n < 2400 && Math.floor(n / 100) < 24 && n % 100 < 60) {
      return Math.floor(n / 100) * 60 + Math.round(n % 100);
    }
    return null;
  }
  const m = s.match(/^(\d{1,2}):(\d{2})/);
  if (m && Number(m[1]) < 24 && Number(m[2]) < 60) return Number(m[1]) * 60 + Number(m[2]);
  return null;
}

function colorCalor(t: number) {
  if (t <= 0.5) return mezclaColor([214, 226, 247], [122, 158, 226], t / 0.5);
  return mezclaColor([122, 158, 226], [30, 63, 143], (t - 0.5) / 0.5);
}

/**
 * Día de la semana por bloque horario.
 * - Sin HORA (o con HORA inválida) la incidencia no se pinta.
 * - Las celdas vacías quedan totalmente transparentes, sin recuadro.
 * - Escala opaca: fuerte, medio y claro; el número siempre es legible.
 */
export function WeekHourHeat({ datos }: { datos: { fecha: string; hora?: string | null }[] }) {
  const m = Array.from({ length: DIAS.length }, () => Array(BLOQUES.length).fill(0));
  datos.forEach(({ fecha, hora }) => {
    const d = new Date(fecha);
    if (Number.isNaN(d.getTime())) return;
    const minutosFecha = d.getUTCHours() * 60 + d.getUTCMinutes();
    let minutos: number | null;
    if (hora === undefined) {
      // Sin campo HORA (velocidad): se usa la hora completa de fecha.
      minutos = minutosFecha;
    } else {
      // Incidencias: manda HORA; si falta o es inválida y la fecha no trae
      // hora real, la fila no se pinta.
      minutos = minutosDeHora(hora) ?? (minutosFecha > 0 ? minutosFecha : null);
    }
    if (minutos === null) return;
    const bloque = Math.min(7, Math.floor(minutos / 180));
    const dia = (d.getUTCDay() + 6) % 7;
    m[dia][bloque] += 1;
  });
  const max = Math.max(1, ...m.flat());
  const conDatos = m.flat().filter((v) => v > 0).length;

  return (
    <div style={{ overflowX: 'auto' }}>
      <div style={{ display: 'grid', gridTemplateColumns: '42px repeat(8, minmax(44px,1fr))', gap: 3, minWidth: 430 }}>
        <span />
        {BLOQUES.map((b) => <small key={b} style={{ fontSize: 10, color: 'var(--muted)', textAlign: 'center' }}>{b}</small>)}
        {DIAS.map((dia, r) => (
          <div key={dia} style={{ display: 'contents' }}>
            <small style={{ fontSize: 11, color: 'var(--muted)', alignSelf: 'center' }}>{dia}</small>
            {m[r].map((v, c) => {
              if (v === 0) return <span key={c} style={{ height: 26 }} aria-hidden="true" />;
              const s = 0.18 + 0.82 * Math.sqrt(v / max);
              return (
                <span key={c} title={`${dia} ${BLOQUES[c]}: ${v}`}
                  style={{
                    height: 26, borderRadius: 'var(--r-sm)', background: colorCalor(s),
                    display: 'flex', alignItems: 'center', justifyContent: 'center',
                    fontSize: 11, fontWeight: 600,
                    color: s > 0.55 ? '#FFFFFF' : 'var(--navy)'
                  }}>
                  {v}
                </span>
              );
            })}
          </div>
        ))}
      </div>
      <small style={{ fontSize: 10, color: 'var(--muted)' }}>
        Más fuerte = más incidencias · las celdas sin horario no se muestran
        {conDatos === 0 ? ' · sin datos con hora en el periodo' : ''}
      </small>
    </div>
  );
}
