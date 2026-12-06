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
        window.setTimeout(() => descargar(t.nombre, t.filas), i * 220);
      });
      setMsg('Respaldo registrado. Se descargó un CSV por tabla.');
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
      setMsg(`Importación terminada: ${r.insertados} fila(s) insertadas, ${r.ignorados} omitidas.`);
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
              <b style={{ fontSize: 18 }}>{t.filas.length}</b>
              <button className="btn ghost" style={{ marginTop: 8, height: 32 }}
                onClick={() => descargar(t.nombre, t.filas)}>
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
