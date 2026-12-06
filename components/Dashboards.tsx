'use client';

import { useEffect, useMemo, useState } from 'react';
import DashboardFilters, { type FiltrosDash } from './DashboardFilters';
import BotonCargaCSV from './BotonCargaCSV';
import FiltrosIncidenciasUI, { type FiltrosIncidencias } from './FiltrosIncidencias';
import { BarList, MonthlyCompare, PieChart, WeekHourHeat } from './charts';
import MapaCalor, { type PuntoMapa } from './MapaCalor';
import { coordDeUbicacion } from '@/lib/geo';
import { DATOS_CAMBIADOS, dataService } from '@/lib/dataService';
import type { Camara, Estadia, EventoVelocidad, Incidencia } from '@/lib/types';

function enPeriodo(fecha: string, periodo: FiltrosDash['periodo']) {
  const dias = periodo === '30' ? 30 : periodo === '90' ? 90 : 365;
  return new Date(fecha).getTime() >= Date.now() - dias * 86400000;
}

const PALABRAS_CRITICAS = ['robo', 'volcadura', 'percance'];
const OPERADORES_IGNORADOS = new Set(['', '-', '—', 'nd', 'n/d', 'n/a', 'estacionado', 'sin operador', 'sin dato']);

// Etiquetas exactas que se muestran en Dashboard · Incidencias.
const TIPOS_INCIDENCIA = [
  'Percance', 'Robo consumado', 'Robo parcial', 'Robo Frustrado',
  'Cristalazo', 'Volcadura', 'Vandalismo'
];

// Tipos que se muestran en Dashboard · Incidencias (coincidencia exacta, sin acentos).
const TIPOS_VISIBLES = new Set([
  'percance',
  'robo consumado',
  'robo parcial',
  'robo frustrado',
  'cristalazo',
  'volcadura',
  'vandalismo'
]);

function normalizaTipo(tipo: string) {
  const t = (tipo || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .trim()
    .replace(/\s+/g, ' ');
  // El CSV real trae "Robo" sin especificar: se contabiliza como "Robo parcial".
  return t === 'robo' ? 'robo parcial' : t;
}

function tipoCanonico(tipo: string) {
  const t = normalizaTipo(tipo);
  return TIPOS_INCIDENCIA.find((x) => normalizaTipo(x) === t) || (tipo || '').trim() || 'Incidencia';
}

function tipoParaMostrar(tipo: string) {
  return tipoCanonico(tipo);
}

function tipoVisible(tipo: string) {
  return TIPOS_VISIBLES.has(normalizaTipo(tipo));
}

function esCritica(tipo: string) {
  const t = (tipo || '').toLowerCase();
  return PALABRAS_CRITICAS.some((p) => t.includes(p));
}

function operadorValido(nombre: string) {
  return !OPERADORES_IGNORADOS.has((nombre || '').trim().toLowerCase());
}

function corredorDe(i: Incidencia) {
  return (i.corredor || i.ubicacion || '').trim();
}

function enFiltroIncidencia(fecha: string, f: FiltrosIncidencias) {
  const t = new Date(fecha).getTime();
  if (Number.isNaN(t)) return false;
  if (f.periodo === 'personalizado') {
    if (f.desde && t < new Date(f.desde + 'T00:00:00').getTime()) return false;
    if (f.hasta && t > new Date(f.hasta + 'T23:59:59').getTime()) return false;
    return true;
  }
  const dias = f.periodo === '30' ? 30 : f.periodo === '90' ? 90 : 365;
  return t >= Date.now() - dias * 86400000;
}

export function DashboardIncidencias({ puedeEditar = true }: { puedeEditar?: boolean }) {
  const [datos, setDatos] = useState<Incidencia[]>([]);
  const [f, setF] = useState<FiltrosIncidencias>({
    periodo: '365', corredor: 'Todos', tipo: 'Todas', desde: '', hasta: ''
  });

  useEffect(() => {
    let vivo = true;
    const cargar = () => {
      dataService.getIncidencias().then((d) => { if (vivo) setDatos([...d]); });
    };
    cargar();
    window.addEventListener(DATOS_CAMBIADOS, cargar);
    return () => {
      vivo = false;
      window.removeEventListener(DATOS_CAMBIADOS, cargar);
    };
  }, []);

  const corredoresFiltro = useMemo(() => {
    const m = new Map<string, string>();
    datos.filter((i) => tipoVisible(i.tipo)).forEach((i) => {
      const c = corredorDe(i);
      if (c && !m.has(c.toLowerCase())) m.set(c.toLowerCase(), c);
    });
    return Array.from(m.values()).sort((a, b) => a.localeCompare(b));
  }, [datos]);

  // base = historial filtrado por corredor y tipo; rows = además por periodo/fechas.
  const base = useMemo(() => datos.filter((i) =>
    tipoVisible(i.tipo)
    && (f.corredor === 'Todos' || corredorDe(i) === f.corredor)
    && (f.tipo === 'Todas' || tipoCanonico(i.tipo) === f.tipo)
  ), [datos, f.corredor, f.tipo]);
  const rows = useMemo(() => base.filter((i) => enFiltroIncidencia(i.fecha, f)), [base, f]);

  const abiertas = rows.filter((i) => i.estatus === 'abierta').length;
  const criticas = rows.filter((i) => esCritica(i.tipo)).length;

  // Tarjeta "Incidencias por tipo": mismas 7 etiquetas, con "Robo" dentro de "Robo parcial".
  const porTipo = TIPOS_INCIDENCIA.map((label) => ({
    label,
    value: rows.filter((i) => tipoCanonico(i.tipo) === label).length
  }));

  // Comparativo anual: 2025 = 30 jun 2025–29 jun 2026; 2026 = 30 jun 2026–29 jun 2027.
  const meses = useMemo(() => {
    const inicioA = Date.UTC(2025, 5, 30);
    const finA = Date.UTC(2026, 5, 30);
    const inicioB = Date.UTC(2026, 5, 30);
    const finB = Date.UTC(2027, 5, 30);
    const enRango = (fecha: string, desde: number, hasta: number) => {
      const t = new Date(fecha).getTime();
      return t >= desde && t < hasta;
    };
    return Array.from({ length: 12 }, (_, k) => {
      const inicioMesA = Date.UTC(2025, 6 + k, 1);
      const finMesA = Date.UTC(2025, 7 + k, 1);
      const inicioMesB = Date.UTC(2026, 6 + k, 1);
      const finMesB = Date.UTC(2026, 7 + k, 1);
      return {
        mes: new Date(inicioMesA).toLocaleString('es-MX', { month: 'short', timeZone: 'UTC' }),
        a: datos.filter((i) => enRango(i.fecha, inicioMesA, finMesA) && enRango(i.fecha, inicioA, finA)).length,
        b: datos.filter((i) => enRango(i.fecha, inicioMesB, finMesB) && enRango(i.fecha, inicioB, finB)).length
      };
    });
  }, [datos]);

  const barrasCorredores = useMemo(() => {
    const m = new Map<string, number>();
    rows.forEach((i) => {
      if (!esCritica(i.tipo)) return;
      const clave = corredorDe(i);
      if (!clave) return;
      m.set(clave, (m.get(clave) ?? 0) + 1);
    });
    return Array.from(m, ([label, value]) => ({ label, value }))
      .sort((a, b) => b.value - a.value || a.label.localeCompare(b.label))
      .slice(0, 10);
  }, [rows]);

  // Top 10 por total histórico (sin duplicar por mayúsculas/espacios).
  const top = useMemo(() => {
    const m = new Map<string, { label: string; value: number }>();
    base.forEach((i) => {
      const nombre = (i.operador || '').trim();
      if (!operadorValido(nombre)) return;
      const clave = nombre.toLowerCase();
      const actual = m.get(clave);
      if (actual) actual.value += 1;
      else m.set(clave, { label: nombre, value: 1 });
    });
    return Array.from(m.values())
      .sort((a, b) => b.value - a.value || a.label.localeCompare(b.label))
      .slice(0, 10);
  }, [base]);

  // Puntos del mapa: coordenada real si existe; si no, la deducida de UBICACION.
  const puntos = useMemo<PuntoMapa[]>(() => {
    const lista: PuntoMapa[] = [];
    rows.forEach((i) => {
      const lat = Number(i.lat);
      const lng = Number(i.lng);
      const base = {
        tipo: tipoParaMostrar(i.tipo),
        ubicacion: i.ubicacion || '',
        fecha: i.fecha ? i.fecha.slice(0, 10) : '',
        hora: i.hora || '',
        operador: i.operador || ''
      };
      if (Number.isFinite(lat) && Number.isFinite(lng)
        && lat >= 14 && lat <= 33 && lng >= -118 && lng <= -86) {
        lista.push({ ...base, lat, lng, aprox: false });
        return;
      }
      const c = coordDeUbicacion(i.ubicacion || '');
      if (c) lista.push({ ...base, lat: c[0], lng: c[1], aprox: true });
    });
    return lista;
  }, [rows]);

  return (
    <>
      <BotonCargaCSV tabla="Incidencias" etiqueta="Subir CSV de incidencias" puedeEditar={puedeEditar} />
      <FiltrosIncidenciasUI
        value={f}
        onChange={setF}
        corredores={corredoresFiltro}
        tipos={TIPOS_INCIDENCIA}
      />
      <div className="kpis">
        <div className="kpi"><small>Incidencias en periodo</small><b>{rows.length}</b></div>
        <div className="kpi warn"><small>Abiertas</small><b>{abiertas}</b></div>
        <div className="kpi danger"><small>Críticas</small><b>{criticas}</b></div>
      </div>

      <div className="dash-two">
        <div className="card"><h3>Incidencias por tipo</h3><BarList items={porTipo} /></div>
        <div className="card"><h3>Comparativo anual por mes</h3>
          <MonthlyCompare data={meses} />
          <small style={{ color: 'var(--muted)' }}>Azul 2025 · dorado 2026</small>
        </div>
      </div>

      <div className="dash-map-grid" style={{ marginTop: 12 }}>
        <div className="card"><h3>Mapa de calor geográfico</h3>
          <MapaCalor puntos={puntos} /></div>
        <div className="card"><h3>Incidencias críticas por corredor</h3>
          <BarList items={barrasCorredores} tono="red" /></div>
      </div>

      <div className="dash-two" style={{ marginTop: 12 }}>
        <div className="card"><h3>Día de la semana por bloque horario</h3>
          <WeekHourHeat datos={rows.map((i) => ({ fecha: i.fecha, hora: i.hora }))} /></div>
        <div className="card"><h3>10 operadores con más incidencias</h3>
          <BarList items={top} tono="gold" /></div>
      </div>
    </>
  );
}

function fechaCorta(iso: string) {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return (iso || '').slice(0, 10);
  return d.toLocaleDateString('es-MX', { day: '2-digit', month: 'short', year: 'numeric' });
}

function horaCorta(iso: string) {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  return d.toLocaleTimeString('es-MX', { hour: '2-digit', minute: '2-digit' });
}

function tonoEstado(estado: string) {
  if (estado === 'Parcial') return 'a';
  if (estado === 'Obstruida') return 'r';
  return 'g';
}

export function DashboardCamaras({ puedeEditar = true }: { puedeEditar?: boolean }) {
  const [datos, setDatos] = useState<Camara[]>([]);
  const [error, setError] = useState('');

  useEffect(() => {
    let vivo = true;
    const cargar = () => {
      dataService.getCamaras()
        .then((d) => { if (vivo) { setDatos([...d]); setError(''); } })
        .catch((e) => { if (vivo) setError(e instanceof Error ? e.message : String(e)); });
    };
    cargar();
    window.addEventListener(DATOS_CAMBIADOS, cargar);
    return () => {
      vivo = false;
      window.removeEventListener(DATOS_CAMBIADOS, cargar);
    };
  }, []);

  const completas = datos.filter((c) => c.porcentaje >= 100).length;
  const conObstruccion = datos.filter((c) => c.semanas.includes('Obstruida')).length;
  const maxSemanas = datos.reduce((m, c) => Math.max(m, c.semanas.length), 0);

  const etiquetas = useMemo(() => {
    const conEtiquetas = datos.find((c) => c.etiquetas && c.etiquetas.length);
    return Array.from({ length: maxSemanas }, (_, i) =>
      conEtiquetas?.etiquetas?.[i] || 'S' + (40 + i));
  }, [datos, maxSemanas]);

  const porEstado = useMemo(() => ['Cubierta', 'Parcial', 'Obstruida'].map((label) => ({
    label,
    value: datos.reduce((s, c) => s + c.semanas.filter((x) => x === label).length, 0)
  })).filter((x) => x.value > 0), [datos]);

  const peores = useMemo(() => datos.slice()
    .sort((a, b) => a.porcentaje - b.porcentaje || a.id_eco.localeCompare(b.id_eco))
    .slice(0, 10)
    .map((c) => ({ label: (c.id_eco || c.id) + ' · ' + c.porcentaje + '%', value: c.porcentaje })), [datos]);

  return (
    <>
      <BotonCargaCSV tabla="Camaras" etiqueta="Subir CSV de cámaras" puedeEditar={puedeEditar} />
      <div className="kpis">
        <div className="kpi"><small>Unidades con cámara</small><b>{datos.length}</b></div>
        <div className="kpi"><small>Con 100% de visibilidad</small><b>{completas}</b></div>
        <div className="kpi warn"><small>Con semanas obstruidas</small><b>{conObstruccion}</b></div>
      </div>

      <div className="dash-two">
        <div className="card"><h3>Visibilidad por semana</h3><PieChart titulo="Visibilidad por semana" items={porEstado} /></div>
        <div className="card"><h3>Menor visibilidad</h3><BarList items={peores} tono="red" /></div>
      </div>

      <div className="tbl-wrap" style={{ marginTop: 12 }}>
        <table className="tbl">
          <thead><tr>
            <th>Unidad</th><th>Conductor principal</th>
            {etiquetas.map((e) => <th key={e}>{e}</th>)}
            <th>% visibilidad</th>
          </tr></thead>
          <tbody>{datos.map((c) => (
            <tr key={c.id}>
              <td>{c.id_eco || '—'}</td>
              <td>{c.operador || '—'}</td>
              {etiquetas.map((e, i) => {
                const estado = c.semanas[i];
                return (
                  <td key={e}>
                    {estado ? <span className={'badge ' + tonoEstado(estado)}>{estado}</span> : '—'}
                  </td>
                );
              })}
              <td><b>{c.porcentaje}%</b></td>
            </tr>
          ))}</tbody>
        </table>
        {datos.length === 0 && (
          <div className="empty">{error || 'Sin cámaras cargadas. Usa Subir CSV de cámaras.'}</div>
        )}
      </div>
    </>
  );
}

export function DashboardVelocidad({ puedeEditar = true }: { puedeEditar?: boolean }) {
  const [datos, setDatos] = useState<EventoVelocidad[]>([]);
  const [f, setF] = useState<FiltrosDash>({ periodo: '365', region: 'Todas', comparativo: false });
  const [error, setError] = useState('');

  useEffect(() => {
    let vivo = true;
    const cargar = () => {
      dataService.getVelocidades()
        .then((d) => { if (vivo) { setDatos([...d]); setError(''); } })
        .catch((e) => { if (vivo) setError(e instanceof Error ? e.message : String(e)); });
    };
    cargar();
    window.addEventListener(DATOS_CAMBIADOS, cargar);
    return () => {
      vivo = false;
      window.removeEventListener(DATOS_CAMBIADOS, cargar);
    };
  }, []);

  const rows = useMemo(() => datos.filter((e) => {
    if (!e.fecha) return true;
    const t = new Date(e.fecha).getTime();
    if (!Number.isFinite(t)) return true;
    return enPeriodo(e.fecha, f.periodo);
  }), [datos, f.periodo]);

  const maxima = rows.reduce((m, e) => Math.max(m, e.velocidad_max || 0), 0);
  const promedio = rows.length
    ? Math.round(rows.reduce((s, e) => s + (e.velocidad_max || 0), 0) / rows.length)
    : 0;
  const operadores = new Set(rows.map((e) => (e.operador || '').trim()).filter(Boolean)).size;

  const topOperadores = useMemo(() => {
    const m = new Map<string, number>();
    rows.forEach((e) => {
      const k = (e.operador || 'Sin operador').trim();
      m.set(k, (m.get(k) ?? 0) + 1);
    });
    return Array.from(m, ([label, value]) => ({ label, value }))
      .sort((a, b) => b.value - a.value || a.label.localeCompare(b.label))
      .slice(0, 10);
  }, [rows]);

  const topUnidades = useMemo(() => {
    const m = new Map<string, number>();
    rows.forEach((e) => {
      const k = (e.unidad || 'Sin unidad').trim();
      m.set(k, (m.get(k) ?? 0) + 1);
    });
    return Array.from(m, ([label, value]) => ({ label, value }))
      .sort((a, b) => b.value - a.value || a.label.localeCompare(b.label))
      .slice(0, 10);
  }, [rows]);

  const porRango = useMemo(() => {
    const rangos = [
      { label: 'Hasta 80 km/h', min: 0, max: 80 },
      { label: '81–90 km/h', min: 81, max: 90 },
      { label: '91–100 km/h', min: 91, max: 100 },
      { label: '101–110 km/h', min: 101, max: 110 },
      { label: 'Más de 110 km/h', min: 111, max: Infinity }
    ];
    return rangos.map((r) => ({
      label: r.label,
      value: rows.filter((e) => e.velocidad_max >= r.min && e.velocidad_max <= r.max).length
    })).filter((x) => x.value > 0);
  }, [rows]);

  const puntos = useMemo<PuntoMapa[]>(() => rows
    .filter((e) => Number.isFinite(e.lat) && Number.isFinite(e.lng) && e.lat !== 0 && e.lng !== 0)
    .map((e) => ({
      lat: e.lat,
      lng: e.lng,
      tipo: 'Velocidad ' + e.velocidad_max + ' km/h',
      ubicacion: '',
      fecha: e.fecha ? e.fecha.slice(0, 10) : '',
      hora: horaCorta(e.fecha),
      operador: e.operador || ''
    })), [rows]);

  return (
    <>
      <BotonCargaCSV tabla="Velocidades" etiqueta="Subir CSV de velocidades" puedeEditar={puedeEditar} />
      <DashboardFilters value={f} onChange={setF} ocultarRegion ocultarComparativo />
      <div className="kpis">
        <div className="kpi"><small>Eventos reportados</small><b>{rows.length}</b></div>
        <div className="kpi danger"><small>Velocidad máxima</small><b>{maxima ? maxima + ' km/h' : '—'}</b></div>
        <div className="kpi warn"><small>Velocidad promedio</small><b>{promedio ? promedio + ' km/h' : '—'}</b></div>
        <div className="kpi"><small>Operadores con eventos</small><b>{operadores}</b></div>
      </div>

      <div className="dash-map-grid">
        <div className="card"><h3>Mapa de eventos de velocidad</h3><MapaCalor puntos={puntos} /></div>
        <div className="card"><h3>10 operadores con más eventos</h3><BarList items={topOperadores} tono="gold" /></div>
      </div>

      <div className="dash-two" style={{ marginTop: 12 }}>
        <div className="card"><h3>Eventos por rango de velocidad</h3><BarList items={porRango} tono="red" /></div>
        <div className="card"><h3>Top 10 unidades por eventos</h3><BarList items={topUnidades} /></div>
      </div>

      <div className="tbl-wrap" style={{ marginTop: 12 }}>
        <table className="tbl">
          <thead><tr>
            <th>Fecha</th><th>Hora</th><th>Operador</th><th>Unidad</th>
            <th>Velocidad</th><th>Latitud</th><th>Longitud</th>
          </tr></thead>
          <tbody>{rows.slice(0, 200).map((e) => (
            <tr key={e.id}>
              <td>{e.fecha ? fechaCorta(e.fecha) : '—'}</td>
              <td>{e.fecha ? horaCorta(e.fecha) : '—'}</td>
              <td>{e.operador || '—'}</td>
              <td>{e.unidad || '—'}</td>
              <td><b>{e.velocidad_max || '—'}</b></td>
              <td>{e.lat || '—'}</td>
              <td>{e.lng || '—'}</td>
            </tr>
          ))}</tbody>
        </table>
        {rows.length === 0 && (
          <div className="empty">{error || 'Sin eventos cargados. Usa Subir CSV de velocidades.'}</div>
        )}
      </div>
    </>
  );
}

export function DashboardEstadias({ puedeEditar = true }: { puedeEditar?: boolean }) {
  const [datos, setDatos] = useState<Estadia[]>([]);
  const [f, setF] = useState<FiltrosDash>({ periodo: '30', region: 'Todas', comparativo: false });
  const [error, setError] = useState('');

  useEffect(() => {
    let vivo = true;
    const cargar = () => {
      dataService.getEstadias()
        .then((d) => { if (vivo) { setDatos([...d]); setError(''); } })
        .catch((e) => { if (vivo) setError(e instanceof Error ? e.message : String(e)); });
    };
    cargar();
    window.addEventListener(DATOS_CAMBIADOS, cargar);
    return () => {
      vivo = false;
      window.removeEventListener(DATOS_CAMBIADOS, cargar);
    };
  }, []);

  const hayFechas = datos.some((e) => e.fecha);

  const rows = useMemo(() => datos.filter((e) => {
    if (!hayFechas || !e.fecha) return true;
    const d = new Date(e.fecha);
    if (Number.isNaN(d.getTime())) return true;
    return enPeriodo(d.toISOString(), f.periodo);
  }), [datos, f.periodo, hayFechas]);

  const unidades = new Set(rows.map((e) => (e.unidad || '').trim()).filter(Boolean)).size;
  const operadores = new Set(rows.map((e) => (e.operador || '').trim()).filter(Boolean)).size;
  const estados = new Set(rows.map((e) => (e.estado || '').trim()).filter(Boolean)).size;

  const porEstado = useMemo(() => {
    const m = new Map<string, number>();
    rows.forEach((e) => {
      const k = (e.estado || 'Sin estado').trim();
      m.set(k, (m.get(k) ?? 0) + 1);
    });
    return Array.from(m, ([label, value]) => ({ label, value }))
      .sort((a, b) => b.value - a.value || a.label.localeCompare(b.label))
      .slice(0, 10);
  }, [rows]);

  const porUnidad = useMemo(() => {
    const m = new Map<string, number>();
    rows.forEach((e) => {
      const k = (e.unidad || 'Sin unidad').trim();
      m.set(k, (m.get(k) ?? 0) + 1);
    });
    return Array.from(m, ([label, value]) => ({ label, value }))
      .sort((a, b) => b.value - a.value || a.label.localeCompare(b.label))
      .slice(0, 10);
  }, [rows]);

  return (
    <>
      <BotonCargaCSV tabla="Estadias" etiqueta="Subir CSV de estadías" puedeEditar={puedeEditar} />
      {hayFechas && <DashboardFilters value={f} onChange={setF} />}
      <div className="kpis">
        <div className="kpi"><small>Registros de estadía</small><b>{rows.length}</b></div>
        <div className="kpi"><small>Unidades distintas</small><b>{unidades}</b></div>
        <div className="kpi"><small>Operadores distintos</small><b>{operadores}</b></div>
        <div className="kpi warn"><small>Estados distintos</small><b>{estados}</b></div>
      </div>
      <div className="dash-two">
        <div className="card"><h3>Registros por estado</h3><PieChart titulo="Registros por estado" items={porEstado} /></div>
        <div className="card"><h3>Top 10 unidades por estadías</h3><BarList items={porUnidad} /></div>
      </div>
      <div className="tbl-wrap" style={{ marginTop: 12 }}>
        <table className="tbl">
          <thead><tr>
            {hayFechas && <th>Fecha</th>}
            <th>Unidad</th><th>Operador</th><th>Estado</th>
            <th>Latitud</th><th>Longitud</th>
          </tr></thead>
          <tbody>{rows.slice(0, 200).map((e) => (
            <tr key={e.id}>
              {hayFechas && <td>{e.fecha ? fechaCorta(e.fecha) : '—'}</td>}
              <td>{e.unidad || '—'}</td>
              <td>{e.operador || '—'}</td>
              <td>{e.estado || '—'}</td>
              <td>{e.lat ?? '—'}</td>
              <td>{e.lng ?? '—'}</td>
            </tr>
          ))}</tbody>
        </table>
        {rows.length === 0 && (
          <div className="empty">{error || 'Sin estadías cargadas. Usa Subir CSV de estadías.'}</div>
        )}
      </div>
    </>
  );
}

export function DashboardProveedor() {
  return (
    <>
      <div className="kpis">
        <div className="kpi"><small>Calificación del mes</small><b>—</b></div>
        <div className="kpi"><small>Meta</small><b>80</b></div>
        <div className="kpi"><small>Parámetros</small><b>—</b></div>
      </div>
      <div className="empty" style={{ textAlign: 'left' }}>
        <b>Dashboard Proveedor · sin tabla disponible</b>
        <p style={{ marginTop: 10 }}>
          La base de trabajo no incluye la evaluación del proveedor.
          Cuando exista la tabla y se carguen los parámetros se habilitará este tablero.
        </p>
      </div>
    </>
  );
}
