'use client';

import { useEffect, useMemo, useState } from 'react';
import DashboardFilters, { type FiltrosDash } from './DashboardFilters';
import BotonCargaCSV from './BotonCargaCSV';
import FiltrosIncidenciasUI, { type FiltrosIncidencias } from './FiltrosIncidencias';
import { BarList, MonthlyCompare, PieChart, VisibilityTrend, WeekHourHeat } from './charts';
import MapaCalor, { type PuntoMapa } from './MapaCalor';
import { coordDeUbicacion } from '@/lib/geo';
import { DATOS_CAMBIADOS, dataService } from '@/lib/dataService';
import type { Camara, Estadia, EventoVelocidad, Incidencia, Seguimiento } from '@/lib/types';

function enPeriodo(fecha: string, f: FiltrosDash) {
  const dia = (fecha || '').slice(0, 10);
  if (!dia) return false;
  if (f.periodo === 'personalizado') {
    if (f.desde && dia < f.desde) return false;
    if (f.hasta && dia > f.hasta) return false;
    return true;
  }
  const dias = f.periodo === '30' ? 30 : f.periodo === '90' ? 90 : 365;
  const limite = new Date();
  limite.setDate(limite.getDate() - dias);
  return new Date(fecha).getTime() >= limite.getTime();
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

/** Clave para sumar el mismo nombre aunque cambie mayúsculas, acentos o espacios. */
function claveNombre(nombre: string) {
  return (nombre || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/\s+/g, ' ')
    .trim();
}

/** Filtro por rango de velocidad del Dashboard · Velocidad. */
function enRangoVelocidad(kmh: number, rango: string) {
  if (rango === 'todas') return true;
  if (rango === '0-80') return kmh <= 80;
  if (rango === '81-100') return kmh >= 81 && kmh <= 100;
  if (rango === '101-119') return kmh >= 101 && kmh <= 119;
  if (rango === '120+') return kmh >= 120;
  return true;
}

function corredorDe(i: Incidencia) {
  return (i.corredor || i.ubicacion || '').trim();
}

function enFiltroIncidencia(fecha: string, f: FiltrosIncidencias) {
  const dia = (fecha || '').slice(0, 10);
  if (!dia) return false;
  if (f.periodo === 'personalizado') {
    if (f.desde && dia < f.desde) return false;
    if (f.hasta && dia > f.hasta) return false;
    return true;
  }
  const dias = f.periodo === '30' ? 30 : f.periodo === '90' ? 90 : 365;
  const limite = new Date();
  limite.setDate(limite.getDate() - dias);
  return new Date(fecha).getTime() >= limite.getTime();
}

/** Distancia aproximada en metros entre dos coordenadas. */
function distanciaMetros(aLat: number, aLng: number, bLat: number, bLng: number): number {
  const r = 6371000;
  const rad = Math.PI / 180;
  const dLat = (bLat - aLat) * rad;
  const dLng = (bLng - aLng) * rad;
  const h = Math.sin(dLat / 2) ** 2
    + Math.cos(aLat * rad) * Math.cos(bLat * rad) * Math.sin(dLng / 2) ** 2;
  return 2 * r * Math.asin(Math.sqrt(h));
}

/** Parada no autorizada / desvío normalizados. */
function esParadaNoAutorizada(tipo: string) {
  const t = (tipo || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
  return t.includes('parada no autorizada') || t.includes('desvio') || t.includes('detencion no autorizada');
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

  // Tarjeta "Incidencias por tipo": mismas 7 etiquetas, con "Robo" dentro de "Robo parcial".
  const porTipo = TIPOS_INCIDENCIA.map((label) => ({
    label,
    value: rows.filter((i) => tipoCanonico(i.tipo) === label).length
  }));

  // Comparativo anual por mes: mismo mes del año anterior vs. año más reciente
  // del historial filtrado por corredor y tipo (el periodo no aplica: es anual).
  const comparativo = useMemo(() => {
    const conteo = new Map<string, number>();
    let anioMax = 0;
    base.forEach((i) => {
      const anio = Number((i.fecha || '').slice(0, 4));
      const mes = (i.fecha || '').slice(5, 7);
      if (!Number.isFinite(anio) || !mes) return;
      if (anio > anioMax) anioMax = anio;
      const clave = `${anio}-${mes}`;
      conteo.set(clave, (conteo.get(clave) || 0) + 1);
    });
    const anioB = anioMax || new Date().getFullYear();
    const anioA = anioB - 1;
    const meses = Array.from({ length: 12 }, (_, k) => {
      const mm = String(k + 1).padStart(2, '0');
      return {
        mes: new Date(Date.UTC(2026, k, 1))
          .toLocaleString('es-MX', { month: 'short', timeZone: 'UTC' }),
        a: conteo.get(`${anioA}-${mm}`) || 0,
        b: conteo.get(`${anioB}-${mm}`) || 0
      };
    });
    return { meses, anioA, anioB };
  }, [base]);

  // Suma corredores repetidos aunque cambien mayúsculas, acentos o espacios.
  const barrasCorredores = useMemo(() => {
    const m = new Map<string, { label: string; value: number }>();
    rows.forEach((i) => {
      if (!esCritica(i.tipo)) return;
      const label = corredorDe(i);
      if (!label) return;
      const clave = label
        .normalize('NFD').replace(/[\u0300-\u036f]/g, '')
        .toLowerCase().replace(/\s+/g, ' ').trim();
      const actual = m.get(clave);
      if (actual) actual.value += 1;
      else m.set(clave, { label, value: 1 });
    });
    return Array.from(m.values())
      .sort((a, b) => b.value - a.value || a.label.localeCompare(b.label))
      .slice(0, 10);
  }, [rows]);

  // Percances con costo vs sin costo según la columna "GENERA COSTO" (o el tipo).
  const costo = useMemo(() => {
    let con = 0;
    let sin = 0;
    rows.forEach((i) => {
      const g = (i.genera_costo || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').trim().toLowerCase();
      const conCosto = ['si', '1', 'true', 'con costo', 'costo'].includes(g)
        || (i.tipo || '').toLowerCase().includes('con costo');
      if (conCosto) con += 1; else sin += 1;
    });
    return [
      { label: 'Con costo', value: con },
      { label: 'Sin costo', value: sin }
    ];
  }, [rows]);

  // Top 10 dentro del periodo filtrado (sin duplicar por mayúsculas/espacios).
  const top = useMemo(() => {
    const m = new Map<string, { label: string; value: number }>();
    rows.forEach((i) => {
      const nombre = (i.operador || '').trim();
      if (!operadorValido(nombre)) return;
      const clave = claveNombre(nombre);
      const actual = m.get(clave);
      if (actual) actual.value += 1;
      else m.set(clave, { label: nombre, value: 1 });
    });
    return Array.from(m.values())
      .sort((a, b) => b.value - a.value || a.label.localeCompare(b.label))
      .slice(0, 10);
  }, [rows]);

  // Resumen del periodo: todo sale de las mismas filas filtradas que los gráficos.
  const resumen = useMemo(() => {
    const operadores = new Set<string>();
    let criticas = 0;
    rows.forEach((i) => {
      if (esCritica(i.tipo)) criticas += 1;
      const nombre = (i.operador || '').trim();
      if (operadorValido(nombre)) operadores.add(claveNombre(nombre));
    });
    return {
      total: rows.length,
      criticas,
      conCosto: costo[0]?.value || 0,
      operadores: operadores.size
    };
  }, [rows, costo]);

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
        <div className="kpi"><small>Incidencias del periodo</small><b>{resumen.total}</b></div>
        <div className="kpi warn"><small>Percances críticos</small><b>{resumen.criticas}</b>
          <small style={{ color: 'var(--muted)' }}>robo, volcadura y percances</small></div>
        <div className="kpi"><small>Percances con costo</small><b>{resumen.conCosto}</b>
          <small style={{ color: 'var(--muted)' }}>de {resumen.total} percances</small></div>
        <div className="kpi"><small>Operadores involucrados</small><b>{resumen.operadores}</b></div>
      </div>
      <div style={{
        display: 'grid', gridTemplateColumns: 'repeat(auto-fit,minmax(280px,1fr))',
        gap: 12, marginBottom: 0
      }}>
        <div className="card"><h3>Incidencias por tipo</h3><BarList items={porTipo} /></div>
        <div className="card"><h3>Comparativo anual por mes</h3>
          <MonthlyCompare data={comparativo.meses} />
          <small style={{ color: 'var(--muted)' }}>
            Azul {comparativo.anioA} · dorado {comparativo.anioB}
          </small>
        </div>
        <div className="card"><h3>Percances con costo y sin costo</h3>
          <PieChart titulo="Percances con costo y sin costo" items={costo} />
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

  const totalSemanas = datos.reduce((s, c) => s + c.semanas.length, 0);
  const destapadas = datos.reduce(
    (s, c) => s + c.semanas.filter((x) => x === 'Cubierta').length, 0
  );
  const visibilidad = totalSemanas ? Math.round((destapadas / totalSemanas) * 100) : 0;
  const conObstruccion = datos.filter((c) => c.semanas.some((x) => x !== 'Cubierta')).length;
  const maxSemanas = datos.reduce((m, c) => Math.max(m, c.semanas.length), 0);

  const etiquetas = useMemo(() => {
    const conEtiquetas = datos.find((c) => c.etiquetas && c.etiquetas.length);
    return Array.from({ length: maxSemanas }, (_, i) =>
      conEtiquetas?.etiquetas?.[i] || 'Semana ' + (40 + i));
  }, [datos, maxSemanas]);

  const porSemana = useMemo(() => etiquetas.map((label, i) => {
    let dest = 0;
    let total = 0;
    datos.forEach((c) => {
      if (i >= c.semanas.length) return;
      total += 1;
      if (c.semanas[i] === 'Cubierta') dest += 1;
    });
    return { label, value: total ? Math.round((dest / total) * 100) : 0 };
  }), [datos, etiquetas]);

  const ultima = porSemana[porSemana.length - 1];
  const anterior = porSemana[porSemana.length - 2];
  const delta = ultima && anterior ? ultima.value - anterior.value : 0;
  const obstruidasUltima = maxSemanas > 0
    ? datos.filter((c) => c.semanas[maxSemanas - 1] && c.semanas[maxSemanas - 1] !== 'Cubierta').length
    : 0;

  const porEstado = useMemo(() => ['Cubierta', 'Parcial', 'Obstruida'].map((label) => ({
    label,
    value: datos.reduce((s, c) => s + c.semanas.filter((x) => x === label).length, 0)
  })).filter((x) => x.value > 0), [datos]);

  // Top 20 de operadores con más semanas sin visibilidad (parcial u obstruida).
  const topOperadores = useMemo(() => {
    const m = new Map<string, { label: string; value: number }>();
    datos.forEach((c) => {
      const sinVer = c.semanas.filter((x) => x !== 'Cubierta').length;
      if (sinVer === 0) return;
      const label = (c.operador || '').trim() || c.id_eco || 'Sin conductor';
      const key = claveNombre(label) || c.id_eco;
      const actual = m.get(key);
      if (actual) actual.value += sinVer;
      else m.set(key, { label, value: sinVer });
    });
    return Array.from(m.values())
      .sort((a, b) => b.value - a.value || a.label.localeCompare(b.label))
      .slice(0, 20);
  }, [datos]);

  const peores = useMemo(() => datos.slice()
    .sort((a, b) => a.porcentaje - b.porcentaje || a.id_eco.localeCompare(b.id_eco))
    .slice(0, 10)
    .map((c) => ({ label: (c.id_eco || c.id) + ' · ' + c.porcentaje + '%', value: c.porcentaje })), [datos]);

  return (
    <>
      <BotonCargaCSV tabla="Camaras" etiqueta="Subir CSV de cámaras" puedeEditar={puedeEditar} />
      <div className="kpis">
        <div className="kpi"><small>Unidades con cámara</small><b>{datos.length}</b></div>
        <div className="kpi"><small>% Visibilidad</small><b>{visibilidad}%</b>
          <small style={{ color: 'var(--muted)' }}>{destapadas} de {totalSemanas} semanas destapadas</small></div>
        <div className="kpi warn"><small>Semana</small><b>{obstruidasUltima}</b>
          <small style={{ color: 'var(--muted)' }}>unidades sin visibilidad · {ultima?.label || 'sin semanas'}</small></div>
        <div className="kpi danger"><small>Unidades con obstrucción</small><b>{conObstruccion}</b>
          <small style={{ color: 'var(--muted)' }}>al menos una semana parcial u obstruida</small></div>
      </div>

      <div className="dash-two">
        <div className="card">
          <h3>Tendencia de visibilidad por semana</h3>
          <VisibilityTrend data={porSemana} />
        </div>
        <div className="card">
          <h3>Comparación semanal</h3>
          <div style={{ display: 'flex', alignItems: 'baseline', gap: 12, marginBottom: 6 }}>
            <b style={{ fontSize: 38, letterSpacing: '-.03em' }}>{ultima?.value ?? 0}%</b>
            <span className={delta >= 0 ? 'trend up' : 'trend down'}>
              {delta >= 0 ? '▲' : '▼'} {Math.abs(delta)} pts
            </span>
          </div>
          <small style={{ color: 'var(--muted)' }}>
            {ultima?.label || 'Semana actual'} vs {anterior?.label || 'semana anterior'} ·
            meta {visibilidad >= 90 ? 'alcanzada' : '90 %'}
          </small>
          <div style={{ marginTop: 16, display: 'grid', gap: 10 }}>
            <div className="mini-row"><span>Destapadas</span><b>{destapadas}</b></div>
            <div className="mini-row"><span>Obstruidas</span><b>{totalSemanas - destapadas}</b></div>
            <div className="mini-row"><span>Total de semanas</span><b>{totalSemanas}</b></div>
          </div>
        </div>
      </div>

      <div className="dash-two" style={{ marginTop: 12 }}>
        <div className="card"><h3>Estado de las semanas</h3>
          <PieChart titulo="Estado de las semanas" items={porEstado} /></div>
        <div className="card"><h3>Menor visibilidad</h3><BarList items={peores} tono="red" /></div>
      </div>

      <div className="card" style={{ marginTop: 12 }}>
        <h3>Top 20 operadores con más semanas sin visibilidad</h3>
        <BarList items={topOperadores} tono="gold" />
      </div>

      <div className="tbl-wrap" style={{ marginTop: 12 }}>
        <table className="tbl">
          <thead><tr>
            <th>Unidad</th><th>Conductor principal</th>
            {etiquetas.map((e) => <th key={e}>{e}</th>)}
            <th>% Visibilidad</th>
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
  const [velocidad, setVelocidad] = useState('todas');
  const [operador, setOperador] = useState('todos');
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

  const operadoresDisponibles = useMemo(() => {
    const m = new Map<string, string>();
    datos.forEach((e) => {
      const label = (e.operador || '').trim();
      if (!operadorValido(label)) return;
      const key = claveNombre(label);
      if (!m.has(key)) m.set(key, label);
    });
    return Array.from(m, ([key, label]) => ({ key, label }))
      .sort((a, b) => a.label.localeCompare(b.label));
  }, [datos]);

  const base = useMemo(() => datos.filter((e) => {
    if (!e.fecha) return true;
    return enPeriodo(e.fecha, f);
  }), [datos, f]);

  const rows = useMemo(() => base.filter((e) => {
    if (!enRangoVelocidad(e.velocidad_max || 0, velocidad)) return false;
    if (operador !== 'todos' && claveNombre(e.operador || '') !== operador) return false;
    return true;
  }), [base, velocidad, operador]);

  const maxima = rows.reduce((m, e) => Math.max(m, e.velocidad_max || 0), 0);
  const promedio = rows.length
    ? Math.round(rows.reduce((s, e) => s + (e.velocidad_max || 0), 0) / rows.length)
    : 0;
  const operadores = new Set(rows.map((e) => claveNombre(e.operador || '')).filter(Boolean)).size;

  // 10 operadores que más reinciden, sumando nombres repetidos.
  const topOperadores = useMemo(() => {
    const m = new Map<string, { label: string; value: number }>();
    rows.forEach((e) => {
      const label = (e.operador || '').trim();
      if (!operadorValido(label)) return;
      const key = claveNombre(label);
      const actual = m.get(key);
      if (actual) actual.value += 1;
      else m.set(key, { label, value: 1 });
    });
    return Array.from(m.values())
      .sort((a, b) => b.value - a.value || a.label.localeCompare(b.label))
      .slice(0, 10);
  }, [rows]);

  // 10 operadores con el exceso más alto; se toma la velocidad máxima por operador.
  const topExcesos = useMemo(() => {
    const m = new Map<string, { label: string; value: number }>();
    rows.forEach((e) => {
      const label = (e.operador || '').trim();
      if (!operadorValido(label)) return;
      const key = claveNombre(label);
      const actual = m.get(key);
      if (!actual || (e.velocidad_max || 0) > actual.value) {
        m.set(key, { label: actual?.label || label, value: e.velocidad_max || 0 });
      }
    });
    return Array.from(m.values())
      .filter((x) => x.value > 0)
      .sort((a, b) => b.value - a.value || a.label.localeCompare(b.label))
      .slice(0, 10);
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
      operador: e.operador || '',
      color: e.velocidad_max >= 120 ? '#E24B4A' : undefined
    })), [rows]);

  return (
    <>
      <BotonCargaCSV tabla="Velocidades" etiqueta="Subir CSV de velocidades" puedeEditar={puedeEditar} />
      <DashboardFilters value={f} onChange={setF} ocultarRegion ocultarComparativo conFechas />
      <div style={{ display: 'flex', gap: 10, marginBottom: 14, flexWrap: 'wrap', alignItems: 'center' }}>
        <label className="field" style={{ minWidth: 190 }}>
          <select value={velocidad} onChange={(e) => setVelocidad(e.target.value)}
            style={{ border: 'none', background: 'none', outline: 'none', flex: 1 }}>
            <option value="todas">Velocidad: Todas</option>
            <option value="0-80">Velocidad: Hasta 80 km/h</option>
            <option value="81-100">Velocidad: 81–100 km/h</option>
            <option value="101-119">Velocidad: 101–119 km/h</option>
            <option value="120+">Velocidad: 120+ km/h</option>
          </select>
        </label>
        <label className="field" style={{ minWidth: 210 }}>
          <select value={operador} onChange={(e) => setOperador(e.target.value)}
            style={{ border: 'none', background: 'none', outline: 'none', flex: 1 }}>
            <option value="todos">Operador: Todos</option>
            {operadoresDisponibles.map((o) => <option key={o.key} value={o.key}>{o.label}</option>)}
          </select>
        </label>
      </div>

      <div className="kpis">
        <div className="kpi"><small>Eventos reportados</small><b>{rows.length}</b></div>
        <div className="kpi danger"><small>Velocidad máxima</small><b>{maxima ? maxima + ' km/h' : '—'}</b></div>
        <div className="kpi warn"><small>Velocidad promedio</small><b>{promedio ? promedio + ' km/h' : '—'}</b></div>
        <div className="kpi"><small>Operadores con eventos</small><b>{operadores}</b></div>
      </div>

      <div className="dash-map-grid">
        <div className="card">
          <h3>Mapa de eventos de velocidad</h3>
          <MapaCalor puntos={puntos} />
          <small style={{ color: 'var(--muted)' }}>Rojo = 120 km/h o más.</small>
        </div>
        <div className="card"><h3>10 operadores que más reinciden</h3><BarList items={topOperadores} tono="gold" /></div>
      </div>

      <div className="dash-two" style={{ marginTop: 12 }}>
        <div className="card"><h3>10 mayores excesos de velocidad</h3><BarList items={topExcesos} tono="red" /></div>
        <div className="card"><h3>Día de la semana por bloque horario</h3>
          <WeekHourHeat datos={rows.map((e) => ({ fecha: e.fecha }))} /></div>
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

/**
 * Una estadía es "no autorizada" cuando la tabla lo marca por conteo,
 * porcentaje, total o texto de estado. La tabla real no siempre trae el
 * conteo, por eso se revisan todas las señales disponibles.
 */
function esEstadiaNoAutorizada(e: Estadia) {
  const estado = claveNombre(e.estado || '');
  if (estado.includes('no autoriz') || estado.includes('no-autoriz') || estado.includes('noautoriz')) {
    return true;
  }
  const noAut = Number(e.no_autorizadas);
  if (Number.isFinite(noAut) && noAut > 0) return true;
  const pctNo = Number(e.pct_no_autorizadas);
  if (Number.isFinite(pctNo) && pctNo > 0.5) return true;
  const pctSi = Number(e.pct_autorizadas);
  if (Number.isFinite(pctSi) && pctSi < 99.5) return true;
  const total = Number(e.total);
  const aut = Number(e.autorizadas);
  if (Number.isFinite(total) && Number.isFinite(aut) && total > aut) return true;
  return false;
}

export function DashboardEstadias({ puedeEditar = true }: { puedeEditar?: boolean }) {
  const [datos, setDatos] = useState<Estadia[]>([]);
  const [incidencias, setIncidencias] = useState<Incidencia[]>([]);
  const [f, setF] = useState<FiltrosDash>({ periodo: '365', region: 'Todas', comparativo: false });
  const [zona, setZona] = useState('todas');
  const [metros, setMetros] = useState('todas');
  const [estado, setEstado] = useState('todos');
  const [operador, setOperador] = useState('todos');
  const [error, setError] = useState('');

  useEffect(() => {
    let vivo = true;
    const cargar = () => {
      Promise.all([dataService.getEstadias(), dataService.getIncidencias()])
        .then(([est, inc]) => {
          if (vivo) { setDatos([...est]); setIncidencias([...inc]); setError(''); }
        })
        .catch((e) => { if (vivo) setError(e instanceof Error ? e.message : String(e)); });
    };
    cargar();
    window.addEventListener(DATOS_CAMBIADOS, cargar);
    return () => {
      vivo = false;
      window.removeEventListener(DATOS_CAMBIADOS, cargar);
    };
  }, []);

  const fechaDe = (e: Estadia) => e.fecha_inicio || e.fecha || '';
  const horaDe = (e: Estadia) => e.hora_inicio || e.hora || '';
  const hayFechas = datos.some((e) => fechaDe(e));

  const operadoresDisponibles = useMemo(() => {
    const m = new Map<string, string>();
    datos.forEach((e) => {
      const label = (e.operador || '').trim();
      if (!operadorValido(label)) return;
      const key = claveNombre(label);
      if (!m.has(key)) m.set(key, label);
    });
    return Array.from(m, ([key, label]) => ({ key, label }))
      .sort((a, b) => a.label.localeCompare(b.label));
  }, [datos]);

  const estadosDisponibles = useMemo(() => {
    const m = new Map<string, string>();
    datos.forEach((e) => {
      const label = (e.estado || '').trim();
      if (!label) return;
      const key = claveNombre(label);
      if (!m.has(key)) m.set(key, label);
    });
    return Array.from(m, ([key, label]) => ({ key, label }))
      .sort((a, b) => a.label.localeCompare(b.label));
  }, [datos]);

  const base = useMemo(() => datos.filter((e) => {
    if (!hayFechas) return true;
    const fecha = fechaDe(e);
    if (!fecha) return false;
    return enPeriodo(fecha, f);
  }), [datos, f, hayFechas]);

  // Zonas de riesgo: incidencias críticas o paradas no autorizadas con coordenadas válidas.
  const zonasRiesgo = useMemo(() => incidencias
    .filter((i) => esCritica(i.tipo) || esParadaNoAutorizada(i.tipo))
    .map((i) => ({ lat: Number(i.lat), lng: Number(i.lng) }))
    .filter((p) => Number.isFinite(p.lat) && Number.isFinite(p.lng)
      && p.lat >= 14 && p.lat <= 33 && p.lng >= -118 && p.lng <= -86),
  [incidencias]);

  // Distancia de cada estadía a la zona de riesgo más cercana.
  const conDistancia = useMemo(() => base.map((e) => {
    const lat = Number(e.lat);
    const lng = Number(e.lng);
    if (!Number.isFinite(lat) || !Number.isFinite(lng) || lat === 0 || lng === 0 || zonasRiesgo.length === 0) {
      return { e, distancia: null as number | null };
    }
    let min = Infinity;
    zonasRiesgo.forEach((r) => { min = Math.min(min, distanciaMetros(lat, lng, r.lat, r.lng)); });
    return { e, distancia: min };
  }), [base, zonasRiesgo]);

  const filas = useMemo(() => conDistancia.filter(({ e, distancia }) => {
    if (estado !== 'todos' && claveNombre(e.estado || '') !== estado) return false;
    if (operador !== 'todos' && claveNombre(e.operador || '') !== operador) return false;
    const enRiesgo = distancia !== null && distancia < 500;
    if (zona === 'riesgo' && !enRiesgo) return false;
    if (zona === 'fuera' && enRiesgo) return false;
    if (metros !== 'todas') {
      if (distancia === null) return false;
      if (metros === 'mas') {
        if (distancia <= 2000) return false;
      } else if (distancia > Number(metros)) {
        return false;
      }
    }
    return true;
  }), [conDistancia, estado, operador, zona, metros]);

  const rows = useMemo(() => filas.map((fila) => fila.e), [filas]);
  const maxDuracion = rows.reduce((m, e) => Math.max(m, Number(e.duracion_min) || 0), 0);
  const totalRiesgo = filas.filter(({ distancia }) => distancia !== null && distancia < 500).length;

  // Operadores que más reinciden en paradas no autorizadas.
  // Se cruzan las dos fuentes disponibles: autorizaciones de Estadías y
  // incidencias "Parada no autorizada"/"Desvío". Si una fuente no trae el dato,
  // la otra sigue mostrando resultados. Se toma el mayor conteo por operador
  // para no sumar dos veces el mismo evento.
  const topNoAut = useMemo(() => {
    const est = new Map<string, { label: string; value: number }>();
    rows.forEach((e) => {
      if (!esEstadiaNoAutorizada(e)) return;
      const label = (e.operador || '').trim();
      if (!operadorValido(label)) return;
      const key = claveNombre(label);
      const noAut = Number(e.no_autorizadas);
      const cuenta = Number.isFinite(noAut) && noAut > 0 ? noAut : 1;
      const actual = est.get(key);
      if (actual) actual.value += cuenta;
      else est.set(key, { label, value: cuenta });
    });

    const inc = new Map<string, { label: string; value: number }>();
    incidencias.forEach((i) => {
      if (!esParadaNoAutorizada(i.tipo)) return;
      if (!enPeriodo(i.fecha, f)) return;
      if (operador !== 'todos' && claveNombre(i.operador || '') !== operador) return;
      const label = (i.operador || '').trim();
      if (!operadorValido(label)) return;
      const key = claveNombre(label);
      const actual = inc.get(key);
      if (actual) actual.value += 1;
      else inc.set(key, { label, value: 1 });
    });

    // Si una fuente no tiene operador identificable, se usa la otra. Se toma el
    // mayor conteo por operador para no duplicar el mismo evento.
    const total = new Map(est);
    inc.forEach((valor, key) => {
      const actual = total.get(key);
      if (!actual) total.set(key, valor);
      else if (valor.value > actual.value) total.set(key, { label: actual.label, value: valor.value });
    });

    return Array.from(total.values())
      .sort((a, b) => b.value - a.value || a.label.localeCompare(b.label))
      .slice(0, 10);
  }, [rows, incidencias, f, operador]);

  // 10 operadores con la duración más alta; se toma el tiempo máximo por operador.
  const topDuracion = useMemo(() => {
    const m = new Map<string, { label: string; value: number }>();
    rows.forEach((e) => {
      const d = Number(e.duracion_min);
      if (!Number.isFinite(d) || d <= 0) return;
      const label = (e.operador || '').trim();
      if (!operadorValido(label)) return;
      const key = claveNombre(label);
      const actual = m.get(key);
      if (!actual || d > actual.value) m.set(key, { label: actual?.label || label, value: d });
    });
    return Array.from(m.values())
      .sort((a, b) => b.value - a.value || a.label.localeCompare(b.label))
      .slice(0, 10);
  }, [rows]);

  // 10 operadores que se detienen cerca del sitio de riesgo según el filtro de metros.
  const topCerca = useMemo(() => {
    const max = metros === 'todas' ? 500 : metros === 'mas' ? Infinity : Number(metros);
    const min = metros === 'mas' ? 2000 : 0;
    const m = new Map<string, { label: string; value: number }>();
    filas.forEach(({ e, distancia }) => {
      if (distancia === null || distancia < min || distancia > max) return;
      const label = (e.operador || '').trim();
      if (!operadorValido(label)) return;
      const key = claveNombre(label);
      const actual = m.get(key);
      if (actual) actual.value += 1;
      else m.set(key, { label, value: 1 });
    });
    return Array.from(m.values())
      .sort((a, b) => b.value - a.value || a.label.localeCompare(b.label))
      .slice(0, 10);
  }, [filas, metros]);

  // Puntos del mapa: rojo cuando está en zona de riesgo.
  const puntosRiesgo = useMemo<PuntoMapa[]>(() => filas.flatMap(({ e, distancia }) => {
    const lat = Number(e.lat);
    const lng = Number(e.lng);
    if (!Number.isFinite(lat) || !Number.isFinite(lng) || lat === 0 || lng === 0) return [];
    const enRiesgo = distancia !== null && distancia < 500;
    return [{
      lat, lng,
      tipo: 'Estadía · ' + (e.estado || 'sin estado'),
      ubicacion: [e.estado, e.unidad].filter(Boolean).join(' · '),
      fecha: fechaDe(e),
      hora: horaDe(e),
      operador: e.operador || '',
      color: enRiesgo ? '#E24B4A' : undefined
    }];
  }), [filas]);

  return (
    <>
      {hayFechas && (
        <DashboardFilters value={f} onChange={setF} ocultarRegion ocultarComparativo conFechas />
      )}
      <div style={{ display: 'flex', gap: 10, marginBottom: 14, flexWrap: 'wrap', alignItems: 'center' }}>
        <label className="field" style={{ minWidth: 190 }}>
          <select value={zona} onChange={(e) => setZona(e.target.value)}
            style={{ border: 'none', background: 'none', outline: 'none', flex: 1 }}>
            <option value="todas">Zona: Todas</option>
            <option value="riesgo">Zona: Zona de riesgo</option>
            <option value="fuera">Zona: Fuera de riesgo</option>
          </select>
        </label>
        <label className="field" style={{ minWidth: 190 }}>
          <select value={metros} onChange={(e) => setMetros(e.target.value)}
            style={{ border: 'none', background: 'none', outline: 'none', flex: 1 }}>
            <option value="todas">Distancia: Todas</option>
            <option value="100">Distancia: ≤ 100 m</option>
            <option value="250">Distancia: ≤ 250 m</option>
            <option value="500">Distancia: ≤ 500 m</option>
            <option value="1000">Distancia: ≤ 1,000 m</option>
            <option value="2000">Distancia: ≤ 2,000 m</option>
            <option value="mas">Distancia: &gt; 2,000 m</option>
          </select>
        </label>
        <label className="field" style={{ minWidth: 190 }}>
          <select value={estado} onChange={(e) => setEstado(e.target.value)}
            style={{ border: 'none', background: 'none', outline: 'none', flex: 1 }}>
            <option value="todos">Estado: Todos</option>
            {estadosDisponibles.map((o) => <option key={o.key} value={o.key}>{o.label}</option>)}
          </select>
        </label>
        <label className="field" style={{ minWidth: 210 }}>
          <select value={operador} onChange={(e) => setOperador(e.target.value)}
            style={{ border: 'none', background: 'none', outline: 'none', flex: 1 }}>
            <option value="todos">Operador: Todos</option>
            {operadoresDisponibles.map((o) => <option key={o.key} value={o.key}>{o.label}</option>)}
          </select>
        </label>
      </div>

      <div className="kpis">
        <div className="kpi"><small>Total de estadías</small><b>{rows.length}</b></div>
        <div className="kpi warn"><small>Duración máx. reportada</small><b>{maxDuracion ? maxDuracion + ' min' : '—'}</b></div>
        <div className="kpi danger"><small>Estadías en zona de riesgo</small><b>{totalRiesgo}</b></div>
      </div>

      <div className="dash-map-grid">
        <div className="card">
          <h3>Mapa de estadías y zonas de riesgo</h3>
          <MapaCalor puntos={puntosRiesgo} />
          <small style={{ color: 'var(--muted)' }}>
            Rojo = zona de riesgo (a menos de 500 m de una incidencia crítica o parada no autorizada).
            La distancia se mide al sitio de riesgo más cercano y se puede filtrar con el selector de metros.
          </small>
        </div>
        <div className="card">
          <h3>Operadores que más reinciden en paradas no autorizadas</h3>
          <BarList items={topNoAut} tono="red" />
        </div>
      </div>

      <div className="dash-two" style={{ marginTop: 12 }}>
        <div className="card">
          <h3>Día de la semana por bloque horario</h3>
          <WeekHourHeat datos={rows.filter((e) => fechaDe(e)).map((e) => ({
            fecha: fechaDe(e),
            hora: horaDe(e)
          }))} />
          {!hayFechas && (
            <small style={{ color: 'var(--muted)' }}>
              La tabla de estadías no incluye fecha ni hora de inicio.
            </small>
          )}
        </div>
        <div className="card">
          <h3>10 operadores con mayor duración (min)</h3>
          <BarList items={topDuracion} tono="gold" formatear={(v) => `${Math.round(v)} min`} />
          {topDuracion.length === 0 && (
            <small style={{ color: 'var(--muted)' }}>La tabla de estadías no incluye duración.</small>
          )}
        </div>
      </div>

      <div className="card" style={{ marginTop: 12 }}>
        <h3>
          {metros === 'todas'
            ? '10 operadores que se detienen a menos de 500 m'
            : metros === 'mas'
              ? '10 operadores que se detienen a más de 2,000 m'
              : `10 operadores con estadías a ≤ ${Number(metros).toLocaleString('es-MX')} m`}
        </h3>
        <BarList items={topCerca} tono="red" />
        {topCerca.length === 0 && (
          <small style={{ color: 'var(--muted)' }}>Sin coincidencias con la distancia seleccionada en el periodo.</small>
        )}
      </div>

      {rows.length === 0 && (
        <div className="empty" style={{ marginTop: 12 }}>
          {error || 'Sin estadías cargadas.'}
        </div>
      )}
    </>
  );
}

/** El operador contestó según el texto libre de la columna "¿OP CONTESTO?". */
function operadorContesto(valor?: string) {
  const t = claveNombre(valor || '');
  return t === 'si' || t === '1' || t === 'true' || t === 'yes'
    || t.startsWith('si ') || t.startsWith('contesto') || t === 'x';
}

export function DashboardSeguimiento({ puedeEditar = true }: { puedeEditar?: boolean }) {
  const [incidencias, setIncidencias] = useState<Incidencia[]>([]);
  const [seguimientos, setSeguimientos] = useState<Seguimiento[]>([]);
  const [error, setError] = useState('');
  const [f, setF] = useState<FiltrosIncidencias>({
    periodo: '365', corredor: 'Todos', tipo: 'Todas', desde: '', hasta: ''
  });

  useEffect(() => {
    let vivo = true;
    const cargar = () => {
      Promise.all([dataService.getIncidencias(), dataService.getSeguimientos()])
        .then(([inc, seg]) => {
          if (vivo) { setIncidencias([...inc]); setSeguimientos([...seg]); setError(''); }
        })
        .catch((e) => { if (vivo) setError(e instanceof Error ? e.message : String(e)); });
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
    incidencias.forEach((i) => {
      const c = corredorDe(i);
      if (c && !m.has(c.toLowerCase())) m.set(c.toLowerCase(), c);
    });
    return Array.from(m.values()).sort((a, b) => a.localeCompare(b));
  }, [incidencias]);

  const base = useMemo(() => incidencias.filter((i) =>
    (f.corredor === 'Todos' || corredorDe(i) === f.corredor)
    && (f.tipo === 'Todas' || tipoCanonico(i.tipo) === f.tipo)
  ), [incidencias, f.corredor, f.tipo]);
  const rows = useMemo(() => base.filter((i) => enFiltroIncidencia(i.fecha, f)), [base, f]);

  const porIncidencia = useMemo(() => {
    const m = new Map<string, Seguimiento[]>();
    seguimientos.forEach((s) => {
      const lista = m.get(s.id_incidencia);
      if (lista) lista.push(s); else m.set(s.id_incidencia, [s]);
    });
    return m;
  }, [seguimientos]);

  const clasificados = useMemo(() => rows.map((i) => {
    const segs = porIncidencia.get(i.id) || [];
    const cerrada = i.estatus === 'cerrada' || segs.some((s) => s.tipo === 'cierre');
    const contesto = operadorContesto(i.contesto) || segs.some((s) => s.contesto);
    const conSeguimiento = segs.some((s) => s.tipo !== 'cierre');
    const escalada = i.estatus === 'abierta' && !contesto && !conSeguimiento && !cerrada;
    return { i, segs, cerrada, contesto, conSeguimiento, escalada };
  }), [rows, porIncidencia]);

  const total = clasificados.length;
  const escaladas = clasificados.filter((c) => c.escalada);
  const atendidas = total - escaladas.length;
  const cerradas = clasificados.filter((c) => c.cerrada).length;
  const abiertas = clasificados.filter((c) => c.i.estatus === 'abierta' && !c.cerrada).length;
  const contestaron = clasificados.filter((c) => c.contesto).length;
  const sinRespuesta = total - contestaron;

  const atencion = [
    { label: 'Atendidas', value: atendidas },
    { label: 'Escaladas', value: escaladas.length }
  ];
  const respuesta = [
    { label: 'Operador contestó', value: contestaron },
    { label: 'Sin respuesta', value: sinRespuesta }
  ];
  const estatus = [
    { label: 'Abiertas', value: abiertas },
    { label: 'Cerradas', value: cerradas }
  ];

  const quienReporta = useMemo(() => {
    const m = new Map<string, { label: string; value: number }>();
    rows.forEach((i) => {
      const label = (i.quien_detecta || '').trim() || 'No especificado';
      const key = claveNombre(label);
      const actual = m.get(key);
      if (actual) actual.value += 1;
      else m.set(key, { label, value: 1 });
    });
    return Array.from(m.values())
      .sort((a, b) => b.value - a.value || a.label.localeCompare(b.label))
      .slice(0, 10);
  }, [rows]);

  const quienAtiende = useMemo(() => {
    const m = new Map<string, { label: string; value: number }>();
    clasificados.forEach(({ segs }) => {
      segs.forEach((s) => {
        const label = (s.coordinador || '').trim() || 'No especificado';
        const key = claveNombre(label);
        const actual = m.get(key);
        if (actual) actual.value += 1;
        else m.set(key, { label, value: 1 });
      });
    });
    return Array.from(m.values())
      .sort((a, b) => b.value - a.value || a.label.localeCompare(b.label))
      .slice(0, 10);
  }, [clasificados]);

  const escaladasCorredor = useMemo(() => {
    const m = new Map<string, { label: string; value: number }>();
    escaladas.forEach(({ i }) => {
      const label = corredorDe(i) || 'Sin ubicación';
      const key = claveNombre(label);
      const actual = m.get(key);
      if (actual) actual.value += 1;
      else m.set(key, { label, value: 1 });
    });
    return Array.from(m.values())
      .sort((a, b) => b.value - a.value || a.label.localeCompare(b.label))
      .slice(0, 10);
  }, [escaladas]);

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
        <div className="kpi"><small>Incidencias del periodo</small><b>{total}</b></div>
        <div className="kpi"><small>Atendidas</small><b>{atendidas}</b>
          <small style={{ color: 'var(--muted)' }}>{total ? Math.round((atendidas / total) * 100) : 0}% del total</small></div>
        <div className="kpi danger"><small>Área de escalamiento</small><b>{escaladas.length}</b>
          <small style={{ color: 'var(--muted)' }}>abiertas, sin respuesta ni seguimiento</small></div>
        <div className="kpi warn"><small>Sin respuesta del operador</small><b>{sinRespuesta}</b>
          <small style={{ color: 'var(--muted)' }}>{contestaron} sí contestaron</small></div>
      </div>

      <div style={{
        display: 'grid', gridTemplateColumns: 'repeat(auto-fit,minmax(300px,1fr))',
        gap: 12
      }}>
        <div className="card"><h3>Atención de incidencias</h3>
          <PieChart titulo="Atención de incidencias" items={atencion} /></div>
        <div className="card"><h3>Respuesta del operador</h3>
          <PieChart titulo="Respuesta del operador" items={respuesta} /></div>
        <div className="card"><h3>Estatus actual</h3>
          <PieChart titulo="Estatus actual" items={estatus} /></div>
      </div>

      <div className="dash-two" style={{ marginTop: 12 }}>
        <div className="card"><h3>Quién reporta</h3>
          <BarList items={quienReporta} /></div>
        <div className="card"><h3>Quién atiende</h3>
          <BarList items={quienAtiende} tono="gold" /></div>
      </div>

      <div className="dash-two" style={{ marginTop: 12 }}>
        <div className="card"><h3>Escaladas por corredor</h3>
          <BarList items={escaladasCorredor} tono="red" /></div>
        <div className="card">
          <h3>Últimas escaladas</h3>
          <div className="seguimiento-lista">
            {escaladas.slice(0, 8).map(({ i }) => (
              <div key={i.id} className="seguimiento-item">
                <div>
                  <b>{i.operador || 'Sin operador'}</b>
                  <small>{tipoCanonico(i.tipo)} · {i.unidad || 'sin unidad'}</small>
                </div>
                <div style={{ textAlign: 'right' }}>
                  <small>{fechaCorta(i.fecha)}</small>
                  <small>{corredorDe(i) || 'Sin ubicación'}</small>
                </div>
              </div>
            ))}
            {escaladas.length === 0 && (
              <div className="empty">Sin incidencias escaladas en el periodo.</div>
            )}
          </div>
        </div>
      </div>

      {rows.length === 0 && (
        <div className="empty" style={{ marginTop: 12 }}>
          {error || 'Sin incidencias en el periodo seleccionado.'}
        </div>
      )}
    </>
  );
}

export function DashboardProveedor() {
  return <DashboardSeguimiento />;
}
