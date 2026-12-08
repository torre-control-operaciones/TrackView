'use client';

import { useEffect, useState, type ChangeEvent } from 'react';
import { Icon } from './Icons';
import { aCSV, dataService, type TablaCSV, type TablaImportable } from '@/lib/dataService';
import type { Rol } from '@/lib/types';

const IMPORTABLES: { value: TablaImportable; label: string }[] = [
  { value: 'Incidencias', label: 'Incidencias (reportes de la casa de seguridad)' },
  { value: 'Estadias', label: 'Estadías' },
  { value: 'Unidades', label: 'Unidades' },
  { value: 'Camaras', label: 'Cámaras' },
  { value: 'Velocidades', label: 'Velocidades' }
];

function diasDesde(iso: string | null): number | null {
  if (!iso) return null;
  const ms = Date.now() - new Date(iso).getTime();
  if (!Number.isFinite(ms)) return null;
  return Math.max(0, Math.floor(ms / 86400000));
}

/** Busca el primer campo con fecha en una fila. */
function valorFecha(fila: Record<string, unknown>): number | null {
  for (const clave of Object.keys(fila)) {
    if (!/fecha/i.test(clave)) continue;
    const v = fila[clave];
    if (v === null || v === undefined || v === '') continue;
    const d = new Date(String(v));
    if (!Number.isNaN(d.getTime())) return d.getTime();
  }
  return null;
}

/** Recorta las filas al periodo elegido. Las tablas sin fechas se conservan. */
function filtrarPeriodo(
  filas: Record<string, unknown>[], desde: string, hasta: string
): Record<string, unknown>[] {
  if (!desde && !hasta) return filas;
  const desdeT = desde ? new Date(desde + 'T00:00:00').getTime() : -Infinity;
  const hastaT = hasta ? new Date(hasta + 'T23:59:59').getTime() : Infinity;
  return filas.filter((fila) => {
    const t = valorFecha(fila);
    if (t === null) return true;
    return t >= desdeT && t <= hastaT;
  });
}

function descargar(tabla: string, filas: Record<string, unknown>[]) {
  const csv = aCSV(filas);
  if (!csv) return;
  const blob = new Blob(['\uFEFF' + csv], { type: 'text/csv;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = 'respaldo_' + tabla + '_' + new Date().toISOString().slice(0, 10) + '.csv';
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
}

export default function RespaldoView({ rol }: { rol: Rol }) {
  const [tablas, setTablas] = useState<TablaCSV[]>([]);
  const [ultimo, setUltimo] = useState<string | null>(null);
  const [msg, setMsg] = useState('');
  const [destino, setDestino] = useState<TablaImportable>('Incidencias');
  const [texto, setTexto] = useState('');
  const [ocupado, setOcupado] = useState(false);
  const [desde, setDesde] = useState('');
  const [hasta, setHasta] = useState('');

  useEffect(() => {
    let vivo = true;
    Promise.all([dataService.exportarTablas(), dataService.ultimoRespaldo()])
      .then(([t, u]) => { if (vivo) { setTablas(t); setUltimo(u); } })
      .catch((e) => { if (vivo) setMsg(e instanceof Error ? e.message : 'No se pudo leer el respaldo.'); });
    return () => { vivo = false; };
  }, [rol]);

  const dias = diasDesde(ultimo);
  const alerta = dias === null || dias > 7;
  const totalFilas = tablas.reduce((s, t) => s + t.filas.length, 0);

  async function exportarTodo() {
    setOcupado(true);
    setMsg('');
    try {
      const actualizado = await dataService.registrarRespaldo();
      setUltimo(actualizado);
      tablas.forEach((t, i) => {
        window.setTimeout(
          () => descargar(t.nombre, filtrarPeriodo(t.filas, desde, hasta)),
          i * 220
        );
      });
      setMsg(desde || hasta
        ? 'Respaldo registrado con el periodo seleccionado. Se descargó un CSV por tabla.'
        : 'Respaldo registrado. Se descargó un CSV por tabla.');
    } catch (e) {
      setMsg(e instanceof Error ? e.message : 'No se pudo completar el respaldo.');
    } finally {
      setOcupado(false);
    }
  }

  async function importar() {
    setOcupado(true);
    setMsg('');
    try {
      const r = await dataService.importarCarga(destino, texto);
      setMsg(`Importación terminada: ${r.insertados} fila(s) nuevas, ${r.actualizados ?? 0} actualizada(s), ${r.ignorados} sin cambios/omitidas.`);
      setTexto('');
      const t = await dataService.exportarTablas();
      setTablas(t);
    } catch (e) {
      setMsg(e instanceof Error ? e.message : 'No se pudo importar el CSV.');
    } finally {
      setOcupado(false);
    }
  }

  async function archivo(e: ChangeEvent<HTMLInputElement>) {
    const f = e.target.files?.[0];
    if (!f) return;
    setTexto(await f.text());
    setMsg('Archivo leído. Revisa el contenido y confirma la importación.');
  }

  return (
    <>
      <div className="kpis">
        <div className={alerta ? 'kpi warn' : 'kpi'}>
          <small>Último respaldo</small>
          <b style={{ fontSize: 18 }}>
            {dias === null ? 'Sin registro' : dias === 0 ? 'Hoy' : `Hace ${dias} día${dias === 1 ? '' : 's'}`}
          </b>
        </div>
        <div className="kpi"><small>Tablas exportables</small><b>{tablas.length}</b></div>
        <div className="kpi"><small>Registros</small><b>{totalFilas}</b></div>
      </div>

      {alerta && (
        <div className="card" style={{ marginBottom: 14, background: 'var(--amber-bg)' }}>
          <h3 style={{ color: 'var(--navy)' }}>⚠ Respaldo pendiente</h3>
          <p style={{ fontSize: 13, color: 'var(--muted)' }}>
            Han pasado más de 7 días o nunca se ha registrado un respaldo. El plan gratuito no incluye respaldos automáticos.
          </p>
        </div>
      )}

      <div className="card" style={{ marginBottom: 14 }}>
        <h3>Periodo a descargar</h3>
        <p style={{ fontSize: 13, color: 'var(--muted)', marginBottom: 10 }}>
          Elige un rango de fechas para exportar solo los datos de ese periodo (por ejemplo del 10 al 15 de noviembre).
          Las tablas que no tienen columna de fecha se descargan completas.
        </p>
        <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap', alignItems: 'flex-end' }}>
          <label className="field" style={{ minWidth: 170 }}>
            Desde
            <input type="date" value={desde} onChange={(e) => setDesde(e.target.value)} />
          </label>
          <label className="field" style={{ minWidth: 170 }}>
            Hasta
            <input type="date" value={hasta} onChange={(e) => setHasta(e.target.value)} />
          </label>
          <button className="btn ghost" onClick={() => { setDesde(''); setHasta(''); }} disabled={!desde && !hasta}>
            Limpiar
          </button>
        </div>
      </div>

      <div style={{ display: 'flex', gap: 10, marginBottom: 14, flexWrap: 'wrap' }}>
        <button className="btn primary" onClick={exportarTodo} disabled={ocupado}>
          <Icon name="i-share" />Descargar todas las tablas
        </button>
        <span className="chip">CSV · sin librerías</span>
        <span className="chip">Registro local del último respaldo</span>
      </div>

      <div className="card" style={{ marginBottom: 14 }}>
        <h3>Tablas disponibles</h3>
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit,minmax(210px,1fr))', gap: 10 }}>
          {tablas.map((t) => (
            <div key={t.nombre} className="kpi">
              <small>{t.nombre}</small>
              <b style={{ fontSize: 18 }}>{filtrarPeriodo(t.filas, desde, hasta).length}</b>
              <button className="btn ghost" style={{ marginTop: 8, height: 32 }}
                onClick={() => descargar(t.nombre, filtrarPeriodo(t.filas, desde, hasta))}>
                <Icon name="i-share" style={{ width: 16, height: 16 }} />CSV
              </button>
            </div>
          ))}
        </div>
      </div>

      <div className="card">
        <h3>Importar reportes de la casa de seguridad</h3>
        <p style={{ fontSize: 13, color: 'var(--muted)', marginBottom: 10 }}>
          El archivo cae directo en la misma tabla que usa la app. En <b>Unidades</b> se actualiza por <b>ECO</b> y en <b>Cámaras</b> por <b>Unidad</b>; se ignoran las filas sin esa clave. En <b>Incidencias</b>, <b>Estadías</b> y <b>Velocidades</b> se agregan filas.
        </p>
        <div style={{ display: 'flex', gap: 10, marginBottom: 10, flexWrap: 'wrap' }}>
          <label className="field" style={{ minWidth: 260 }}>
            <select value={destino} onChange={(e) => setDestino(e.target.value as TablaImportable)}>
              {IMPORTABLES.map((x) => <option key={x.value} value={x.value}>{x.label}</option>)}
            </select>
          </label>
          <label className="btn ghost"><Icon name="i-folder" />Seleccionar CSV
            <input type="file" accept=".csv,text/csv" hidden onChange={archivo} />
          </label>
        </div>
        <textarea
          value={texto}
          onChange={(e) => setTexto(e.target.value)}
          placeholder={'OPERADOR,NO. EMPLEADO,FECHA,HORA,INCIDENCIA,UNIDAD\nJUAN PEREZ,0412,2026-11-20,08:30,Robo parcial,T-1010'}
          rows={6}
          style={{
            width: '100%', padding: 12, borderRadius: 'var(--r-md)', border: '1px solid var(--line)',
            background: 'var(--soft)', color: 'var(--navy)', fontFamily: 'var(--font)', resize: 'vertical'
          }}
        />
        <div style={{ display: 'flex', gap: 10, marginTop: 10, alignItems: 'center', flexWrap: 'wrap' }}>
          <button className="btn primary" onClick={importar} disabled={ocupado || !texto.trim()}>
            <Icon name="i-plus" />Importar por lotes
          </button>
          <small style={{ color: 'var(--muted)' }}>{msg}</small>
        </div>
      </div>
    </>
  );
}
