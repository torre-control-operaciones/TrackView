'use client';

import { useEffect, useState, type FormEvent } from 'react';
import { Icon } from './Icons';
import UnidadCombobox from './UnidadCombobox';
import { dataService } from '@/lib/dataService';
import type { Operador, Rol, Unidad } from '@/lib/types';

const TIPOS = ['Percance', 'Robo consumado', 'Robo parcial', 'Cristalazo', 'Volcadura', 'Vandalismo', 'Siniestro con costo', 'Cám. tapada', 'Parada no autorizada', 'Desvío'];
const CORREDORES = ['Puebla–Orizaba', 'Bajío', 'Acceso Edomex', 'Norte', 'Pacífico', 'Sur'];
const REGIONES = ['Centro', 'Bajío', 'Norte', 'Pacífico', 'Sur'];

export default function NuevaIncidenciaView({ rol, onListo }: { rol: Rol; onListo: () => void }) {
  const [operadores, setOperadores] = useState<Operador[]>([]);
  const [unidades, setUnidades] = useState<Unidad[]>([]);
  const [msg, setMsg] = useState('');
  const [form, setForm] = useState({
    id_operador: '', unidad: '', fecha: new Date().toISOString().slice(0, 16),
    tipo: TIPOS[0], corredor: CORREDORES[0], region: REGIONES[0], lat: '19.30', lng: '-99.10'
  });

  useEffect(() => {
    let vivo = true;
    Promise.all([dataService.getOperadores(), dataService.getUnidades()])
      .then(([ops, uns]) => {
        if (!vivo) return;
        setOperadores(ops);
        setUnidades(uns);
        if (ops[0]) setForm((f) => ({ ...f, id_operador: ops[0].id, unidad: ops[0].unidad }));
      })
      .catch(() => { /* el formulario sigue funcionando con lo que haya */ });
    return () => { vivo = false; };
  }, []);

  async function guardar(e: FormEvent) {
    e.preventDefault();
    if (!form.id_operador || !form.tipo) {
      setMsg('Se requieren operador y tipo de incidencia.');
      return;
    }
    const op = operadores.find((o) => o.id === form.id_operador);
    try {
      await dataService.crearIncidencia({
        id_operador: form.id_operador,
        operador: op?.nombre || '',
        unidad: form.unidad,
        fecha: new Date(form.fecha).toISOString(),
        tipo: form.tipo,
        corredor: form.corredor,
        region: form.region,
        lat: Number(form.lat) || 0,
        lng: Number(form.lng) || 0
      });
      onListo();
    } catch (error) {
      setMsg(error instanceof Error ? error.message : 'No se pudo guardar la incidencia.');
    }
  }

  return (
    <form className="card" onSubmit={guardar} style={{ maxWidth: 720 }}>
      <h3 style={{ fontSize: 18, color: 'var(--navy)', marginBottom: 12 }}>Nueva incidencia reportada</h3>
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit,minmax(210px,1fr))', gap: 10 }}>
        <label className="field">
          <select value={form.id_operador}
            onChange={(e) => {
              const op = operadores.find((o) => o.id === e.target.value);
              setForm({ ...form, id_operador: e.target.value, unidad: op?.unidad || '' });
            }}>
            {operadores.map((o) => <option key={o.id} value={o.id}>{o.nombre} · {o.id}</option>)}
          </select>
        </label>
        <div className="field" style={{ display: 'block', padding: 0 }}>
          <UnidadCombobox value={form.unidad} unidades={unidades}
            placeholder="Buscar o capturar unidad"
            onChange={(unidad) => setForm({ ...form, unidad })} />
        </div>
        <label className="field"><input type="datetime-local" value={form.fecha}
          onChange={(e) => setForm({ ...form, fecha: e.target.value })} /></label>
        <label className="field">
          <select value={form.tipo} onChange={(e) => setForm({ ...form, tipo: e.target.value })}>
            {TIPOS.map((t) => <option key={t}>{t}</option>)}
          </select>
        </label>
        <label className="field">
          <select value={form.corredor} onChange={(e) => setForm({ ...form, corredor: e.target.value })}>
            {CORREDORES.map((c) => <option key={c}>{c}</option>)}
          </select>
        </label>
        <label className="field">
          <select value={form.region} onChange={(e) => setForm({ ...form, region: e.target.value })}>
            {REGIONES.map((r) => <option key={r}>{r}</option>)}
          </select>
        </label>
        <label className="field"><input value={form.lat} placeholder="Latitud"
          onChange={(e) => setForm({ ...form, lat: e.target.value })} /></label>
        <label className="field"><input value={form.lng} placeholder="Longitud"
          onChange={(e) => setForm({ ...form, lng: e.target.value })} /></label>
      </div>
      <div style={{ display: 'flex', gap: 10, marginTop: 12, alignItems: 'center', flexWrap: 'wrap' }}>
        <button className="btn primary" type="submit"><Icon name="i-check" />Guardar incidencia</button>
        <small style={{ color: 'var(--muted)' }}>{msg}</small>
      </div>
    </form>
  );
}
