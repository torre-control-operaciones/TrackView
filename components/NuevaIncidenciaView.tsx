'use client';

import { useEffect, useMemo, useState, type FormEvent } from 'react';
import { Icon } from './Icons';
import UnidadCombobox from './UnidadCombobox';
import { REPORTA_VALORES } from '@/lib/types';
import { dataService } from '@/lib/dataService';
import type { Operador, Rol, TipoIncidencia, Unidad } from '@/lib/types';

const CORREDORES = ['Puebla–Orizaba', 'Bajío', 'Acceso Edomex', 'Norte', 'Pacífico', 'Sur'];
const REGIONES = ['Centro', 'Bajío', 'Norte', 'Pacífico', 'Sur'];

const TIPOS_RESPALDO = [
  'Percance', 'Robo consumado', 'Robo parcial', 'Cristalazo', 'Volcadura',
  'Vandalismo', 'Siniestro con costo', 'Cám. tapada', 'Parada no autorizada', 'Desvío'
];

function ahoraLocal() {
  const d = new Date();
  const dos = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${dos(d.getMonth() + 1)}-${dos(d.getDate())}`
    + `T${dos(d.getHours())}:${dos(d.getMinutes())}`;
}

function coordenadas(texto: string): { lat: number; lng: number } {
  const nums = (texto.match(/-?\d+(?:\.\d+)?/g) || []).map(Number);
  if (nums.length < 2) return { lat: 0, lng: 0 };
  const [a, b] = nums;
  const esLat = (n: number) => n >= 14 && n <= 33;
  const esLng = (n: number) => n >= -118 && n <= -86;
  if (esLat(a) && esLng(b)) return { lat: a, lng: b };
  if (esLng(a) && esLat(b)) return { lat: b, lng: a };
  return { lat: a, lng: b };
}

export default function NuevaIncidenciaView({ rol, onListo }: { rol: Rol; onListo: () => void }) {
  const [operadores, setOperadores] = useState<Operador[]>([]);
  const [unidades, setUnidades] = useState<Unidad[]>([]);
  const [remolques, setRemolques] = useState<Unidad[]>([]);
  const [tipos, setTipos] = useState<string[]>(TIPOS_RESPALDO);
  const [msg, setMsg] = useState('');
  const [guardando, setGuardando] = useState(false);
  const [form, setForm] = useState({
    id_operador: '',
    unidad: '',
    remolque_1: '',
    remolque_2: '',
    fecha: ahoraLocal(),
    tipo: TIPOS_RESPALDO[0],
    quien_detecta: '',
    contesto: false,
    ubicacion: '',
    coordenadas: '',
    corredor: CORREDORES[0],
    region: REGIONES[0],
    comentarios: ''
  });

  useEffect(() => {
    let vivo = true;
    Promise.all([
      dataService.getOperadores(),
      dataService.getUnidades(),
      dataService.getRemolques(),
      dataService.getTiposIncidencia().catch(() => [] as TipoIncidencia[])
    ])
      .then(([ops, uns, rems, ts]) => {
        if (!vivo) return;
        setOperadores(ops);
        setUnidades(uns);
        setRemolques(rems);
        if (ts.length) setTipos(ts.map((t) => t.descripcion));
        if (ops[0]) {
          setForm((f) => ({
            ...f,
            id_operador: ops[0].id,
            unidad: f.unidad || ops[0].unidad || ''
          }));
        }
      })
      .catch((error: unknown) => {
        if (vivo) setMsg(error instanceof Error ? error.message : 'No se pudieron cargar los datos del formulario.');
      });
    return () => { vivo = false; };
  }, []);

  const tractos = useMemo(() => unidades
    .filter((u) => !/^R/i.test((u.id_eco || '').trim()))
    .sort((a, b) => (a.id_eco || '').localeCompare(b.id_eco || '')), [unidades]);

  const listaRemolques = useMemo(() => {
    const mapa = new Map<string, Unidad>();
    remolques.forEach((u) => {
      const eco = (u.id_eco || '').trim();
      if (eco) mapa.set(eco.toUpperCase(), u);
    });
    return Array.from(mapa.values())
      .sort((a, b) => (a.id_eco || '').localeCompare(b.id_eco || ''));
  }, [remolques]);

  const esSisSodisa = form.quien_detecta === 'SIS' || form.quien_detecta === 'Sodisa';

  async function guardar(e: FormEvent) {
    e.preventDefault();
    if (!form.id_operador || !form.tipo) {
      setMsg('Se requieren operador y tipo de incidencia.');
      return;
    }
    if (!form.unidad.trim()) {
      setMsg('Captura la unidad de la incidencia.');
      return;
    }
    const op = operadores.find((o) => o.id === form.id_operador);
    const [fecha, hora] = form.fecha.split('T');
    const { lat, lng } = coordenadas(form.coordenadas);
    setGuardando(true);
    setMsg('');
    try {
      await dataService.crearIncidencia({
        id_operador: form.id_operador,
        operador: op?.nombre || '',
        no_empleado: op?.id || form.id_operador,
        unidad: form.unidad.trim(),
        remolque_1: form.remolque_1 || undefined,
        remolque_2: form.remolque_2 || undefined,
        fecha: `${fecha}T${hora}:00Z`,
        hora,
        tipo: form.tipo,
        ubicacion: form.ubicacion.trim(),
        coordenadas: form.coordenadas.trim(),
        lat,
        lng,
        quien_detecta: form.quien_detecta || undefined,
        contesto: esSisSodisa ? (form.contesto ? 'SI' : 'NO') : undefined,
        comentarios: form.comentarios.trim(),
        corredor: form.corredor,
        region: form.region
      });
      onListo();
    } catch (error) {
      setMsg(error instanceof Error ? error.message : 'No se pudo guardar la incidencia.');
    } finally {
      setGuardando(false);
    }
  }

  return (
    <form className="card inc-form" onSubmit={guardar}>
      <div className="inc-form__head">
        <div>
          <h3>Nueva incidencia reportada</h3>
          <p>Captura el reporte que llegó por llamada, SIS o cualquier otro canal.</p>
        </div>
        <span className="badge g">Se refleja al instante en los tableros</span>
      </div>

      <div className="inc-form__grid">
        <label className="field inc-field">
          <span>Operador</span>
          <select value={form.id_operador}
            onChange={(e) => {
              const op = operadores.find((o) => o.id === e.target.value);
              setForm({ ...form, id_operador: e.target.value, unidad: op?.unidad || form.unidad });
            }}>
            {operadores.map((o) => <option key={o.id} value={o.id}>{o.nombre} · {o.id}</option>)}
          </select>
        </label>

        <div className="inc-field">
          <span>Unidad</span>
          <div className="field" style={{ display: 'block', padding: 0 }}>
            <UnidadCombobox value={form.unidad} unidades={tractos}
              placeholder="Buscar o capturar eco"
              onChange={(unidad) => setForm({ ...form, unidad })} />
          </div>
        </div>

        <div className="inc-field">
          <span>Remolque 1</span>
          <div className="field" style={{ display: 'block', padding: 0 }}>
            <UnidadCombobox id="remolqueUno" value={form.remolque_1} unidades={listaRemolques}
              placeholder="Buscar ECO de remolque"
              onChange={(remolque_1) => setForm({ ...form, remolque_1 })} />
          </div>
        </div>

        <div className="inc-field">
          <span>Remolque 2</span>
          <div className="field" style={{ display: 'block', padding: 0 }}>
            <UnidadCombobox id="remolqueDos" value={form.remolque_2} unidades={listaRemolques}
              placeholder="Buscar ECO de remolque"
              onChange={(remolque_2) => setForm({ ...form, remolque_2 })} />
          </div>
        </div>

        <label className="field inc-field">
          <span>Fecha y hora</span>
          <input type="datetime-local" value={form.fecha}
            onChange={(e) => setForm({ ...form, fecha: e.target.value })} />
        </label>

        <label className="field inc-field">
          <span>Tipo de incidencia</span>
          <select value={form.tipo} onChange={(e) => setForm({ ...form, tipo: e.target.value })}>
            {tipos.map((t) => <option key={t}>{t}</option>)}
          </select>
        </label>

        <label className="field inc-field">
          <span>Quién reporta</span>
          <select value={form.quien_detecta}
            onChange={(e) => {
              const quien = e.target.value;
              setForm((f) => ({
                ...f,
                quien_detecta: quien,
                contesto: quien === 'SIS' || quien === 'Sodisa' ? f.contesto : false
              }));
            }}>
            <option value="">Sin dato</option>
            {REPORTA_VALORES.map((v) => <option key={v} value={v}>{v}</option>)}
          </select>
        </label>

        {esSisSodisa && (
          <label className="field inc-field inc-check">
            <input type="checkbox" checked={form.contesto}
              onChange={(e) => setForm({ ...form, contesto: e.target.checked })} />
            <span>¿Contestó?</span>
          </label>
        )}

        <label className="field inc-field">
          <span>Corredor</span>
          <select value={form.corredor} onChange={(e) => setForm({ ...form, corredor: e.target.value })}>
            {CORREDORES.map((c) => <option key={c}>{c}</option>)}
          </select>
        </label>

        <label className="field inc-field">
          <span>Región</span>
          <select value={form.region} onChange={(e) => setForm({ ...form, region: e.target.value })}>
            {REGIONES.map((r) => <option key={r}>{r}</option>)}
          </select>
        </label>

        <label className="field inc-field">
          <span>Ubicación</span>
          <input value={form.ubicacion} placeholder="Tramo o referencia"
            onChange={(e) => setForm({ ...form, ubicacion: e.target.value })} />
        </label>

        <label className="field inc-field">
          <span>Coordenadas</span>
          <input value={form.coordenadas} placeholder="Ej. 19.43, -99.13"
            onChange={(e) => setForm({ ...form, coordenadas: e.target.value })} />
        </label>

        <label className="field inc-field inc-field--full">
          <span>Comentarios</span>
          <textarea rows={3} value={form.comentarios}
            onChange={(e) => setForm({ ...form, comentarios: e.target.value })} />
        </label>
      </div>

      <div className="inc-form__actions">
        <button className="btn primary" type="submit" disabled={guardando}>
          <Icon name="i-check" />{guardando ? 'Guardando…' : 'Guardar incidencia'}
        </button>
        <small style={{ color: 'var(--muted)' }}>{msg}</small>
      </div>
    </form>
  );
}
