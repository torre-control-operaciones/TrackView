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
import { AREAS_ESCALADAS, AREAS_ESCALAMIENTO, REPORTA_VALORES } from '@/lib/types';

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

function etiquetaSemana(valor: string, indice: number) {
  const numero = (valor || '').match(/(?:semana\s*)?s?\s*(\d+)/i);
  return numero ? 'S' + Number(numero[1]) : (valor || 'S' + (indice + 1));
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
        <div className="kpi"><small>Incidencias del periodo</small><b>{resumen.total}</b>
          <small style={{ color: 'var(--muted)' }}>registros únicos del filtro actual</small></div>
        <div className="kpi warn"><small>Percances críticos</small><b>{resumen.criticas}</b>
          <small style={{ color: 'var(--muted)' }}>robo, volcadura y percances</small></div>
        <div className="kpi"><small>Percances con costo</small><b>{resumen.conCosto}</b>
          <small style={{ color: 'var(--muted)' }}>de {resumen.total} percances del periodo</small></div>
        <div className="kpi"><small>Operadores involucrados</small><b>{resumen.operadores}</b>
          <small style={{ color: 'var(--muted)' }}>nombres únicos normalizados</small></div>
      </div>

      <div className="dash-grid-3">
        <div className="card">
          <div className="card-head"><div><h3>Incidencias por tipo</h3>
            <p className="card-hint">Conteo exacto del periodo filtrado.</p></div></div>
          <BarList items={porTipo} />
        </div>
        <div className="card">
          <div className="card-head"><div><h3>Comparativo anual por mes</h3>
            <p className="card-hint">Histórico por corredor y tipo, sin filtro de periodo.</p></div></div>
          <MonthlyCompare data={comparativo.meses} />
          <small style={{ color: 'var(--muted)' }}>
            Azul {comparativo.anioA} · dorado {comparativo.anioB}
          </small>
        </div>
        <div className="card">
          <div className="card-head"><div><h3>Costo del percance</h3>
            <p className="card-hint">Con costo vs. sin costo en el periodo.</p></div></div>
          <PieChart titulo="Percances con costo y sin costo" items={costo} />
        </div>
      </div>

      <div className="dash-map-grid" style={{ marginTop: 12 }}>
        <div className="card">
          <div className="card-head"><div><h3>Mapa de calor geográfico</h3>
            <p className="card-hint">Ubicación real o aproximada de cada incidencia.</p></div></div>
          <MapaCalor puntos={puntos} />
        </div>
        <div className="card">
          <div className="card-head"><div><h3>Incidencias críticas por corredor</h3>
            <p className="card-hint">Robo, volcadura y percance agrupados por corredor.</p></div></div>
          <BarList items={barrasCorredores} tono="red" />
        </div>
      </div>

      <div className="dash-two" style={{ marginTop: 12 }}>
        <div className="card">
          <div className="card-head"><div><h3>Día y bloque horario</h3>
            <p className="card-hint">Concentración semanal de las incidencias filtradas.</p></div></div>
          <WeekHourHeat datos={rows.map((i) => ({ fecha: i.fecha, hora: i.hora }))} />
        </div>
        <div className="card">
          <div className="card-head"><div><h3>Operadores con más incidencias</h3>
            <p className="card-hint">Top 10 del periodo filtrado.</p></div></div>
          <BarList items={top} tono="gold" />
        </div>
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

  const estadosPorCamara = useMemo(() => datos.map((camara) => {
    const primera = Number((camara.etiquetas?.[0] || '').match(/\d+/)?.[0]) || 1;
    return new Map(camara.semanas.map((estado, indice) => [
      etiquetaSemana(camara.etiquetas?.[indice] || 'S' + (primera + indice), indice),
      estado
    ]));
  }), [datos]);

  const etiquetas = useMemo(() => {
    const unicas = new Set<string>();
    estadosPorCamara.forEach((estados) => estados.forEach((_, semana) => unicas.add(semana)));
    return Array.from(unicas).sort((a, b) =>
      Number(a.slice(1)) - Number(b.slice(1)) || a.localeCompare(b));
  }, [estadosPorCamara]);

  const porSemana = useMemo(() => etiquetas.map((label) => {
    let dest = 0;
    let total = 0;
    estadosPorCamara.forEach((estados) => {
      const estado = estados.get(label);
      if (!estado || estado === 'Sin dato') return;
      total += 1;
      if (estado === 'Cubierta' || estado === 'Destapada') dest += 1;
    });
    return { label, value: total ? Math.round((dest / total) * 100) : 0, total };
  }), [etiquetas, estadosPorCamara]);

  const totalSemanas = estadosPorCamara.reduce(
    (s, estados) => s + Array.from(estados.values()).filter((x) => x !== 'Sin dato').length, 0
  );
  const destapadas = estadosPorCamara.reduce(
    (s, estados) => s + Array.from(estados.values())
      .filter((x) => x === 'Cubierta' || x === 'Destapada').length, 0
  );
  const visibilidad = totalSemanas ? Math.round((destapadas / totalSemanas) * 100) : 0;

  const semanasConDatos = porSemana.filter((semana) => semana.total > 0);
  const ultima = semanasConDatos[semanasConDatos.length - 1];
  const anterior = semanasConDatos[semanasConDatos.length - 2];
  const delta = ultima && anterior ? ultima.value - anterior.value : 0;
  const obstruidasUltima = ultima
    ? estadosPorCamara.filter((estados) => estados.get(ultima.label) === 'Obstruida').length
    : 0;

  return (
    <>
      <BotonCargaCSV tabla="Camaras" etiqueta="Subir CSV de cámaras" puedeEditar={puedeEditar} />
      {error && <div className="empty" style={{ color: 'var(--red)' }}>{error}</div>}
      {!error && datos.length === 0 && (
        <div className="empty">Sin cámaras cargadas. Usa Subir CSV de cámaras.</div>
      )}
      <div className="kpis">
        <div className="kpi"><small>Unidades con cámara</small><b>{datos.length}</b></div>
        <div className="kpi"><small>% Visibilidad</small><b>{visibilidad}%</b>
          <small style={{ color: 'var(--muted)' }}>{destapadas} de {totalSemanas} semanas destapadas</small></div>
        <div className="kpi warn"><small>Semana actual</small><b>{ultima?.label || '—'}</b>
          <small style={{ color: 'var(--muted)' }}>última semana con datos</small></div>
        <div className="kpi danger"><small>Unidades con obstrucción</small><b>{obstruidasUltima}</b>
          <small style={{ color: 'var(--muted)' }}>sin visibilidad en {ultima?.label || 'la semana actual'}</small></div>
      </div>

      <div className="dash-two">
        <div className="card">
          <h3>Tendencia de visibilidad por semana</h3>
          <VisibilityTrend data={porSemana.filter((semana) => semana.total > 0)} />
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
        <div className="kpi"><small>Eventos reportados</small><b>{rows.length}</b>
          <small style={{ color: 'var(--muted)' }}>filtro actual de periodo y velocidad</small></div>
        <div className="kpi danger"><small>Velocidad máxima</small><b>{maxima ? maxima + ' km/h' : '—'}</b>
          <small style={{ color: 'var(--muted)' }}>pico registrado en el filtro</small></div>
        <div className="kpi warn"><small>Velocidad promedio</small><b>{promedio ? promedio + ' km/h' : '—'}</b>
          <small style={{ color: 'var(--muted)' }}>promedio de los eventos mostrados</small></div>
        <div className="kpi"><small>Operadores con eventos</small><b>{operadores}</b>
          <small style={{ color: 'var(--muted)' }}>nombres únicos normalizados</small></div>
      </div>

      <div className="dash-map-grid">
        <div className="card">
          <div className="card-head"><div><h3>Mapa de eventos de velocidad</h3>
            <p className="card-hint">Rojo = 120 km/h o más.</p></div></div>
          <MapaCalor puntos={puntos} />
        </div>
        <div className="card">
          <div className="card-head"><div><h3>Operadores con más eventos</h3>
            <p className="card-hint">Top 10 por reincidencia en el filtro.</p></div></div>
          <BarList items={topOperadores} tono="gold" />
        </div>
      </div>

      <div className="dash-two" style={{ marginTop: 12 }}>
        <div className="card">
          <div className="card-head"><div><h3>Mayores excesos de velocidad</h3>
            <p className="card-hint">Velocidad máxima alcanzada por operador.</p></div></div>
          <BarList items={topExcesos} tono="red" />
        </div>
        <div className="card">
          <div className="card-head"><div><h3>Día y bloque horario</h3>
            <p className="card-hint">Cuándo se concentran los eventos.</p></div></div>
          <WeekHourHeat datos={rows.map((e) => ({ fecha: e.fecha }))} />
        </div>
      </div>

      <div className="card table-card" style={{ marginTop: 12 }}>
        <div className="card-head"><div><h3>Detalle de eventos</h3>
          <p className="card-hint">{rows.length} evento{rows.length === 1 ? '' : 's'} · se muestran hasta 200</p></div></div>
        <div className="tbl-wrap">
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
  // Se cruzan las dos fuentes disponibles: autorizaciones de Estadías y el
  // histórico de incidencias "Parada no autorizada"/"Desvío". El histórico de
  // incidencias no se limita al periodo para que la reincidencia no desaparezca
  // cuando los eventos son anteriores a la ventana seleccionada.
  const topNoAut = useMemo(() => {
    // Unifica el mismo evento entre tablas por operador, unidad, fecha y hora.
    const eventos = new Map<string, { operador: string; label: string; value: number }>();
    const agregarEvento = (
      label: string, value: number, fuente: string, id: string,
      unidad: string, fecha: string, hora: string
    ) => {
      const operadorKey = claveNombre(label);
      if (!operadorValido(label) || (operador !== 'todos' && operadorKey !== operador)) return;
      const dia = (fecha || '').slice(0, 10);
      const unidadKey = claveNombre(unidad);
      const horaKey = (hora || '').slice(0, 5);
      const eventoKey = dia && unidadKey && horaKey
        ? [operadorKey, unidadKey, dia, horaKey].join('|')
        : fuente + ':' + id;
      const actual = eventos.get(eventoKey);
      if (actual) actual.value = Math.max(actual.value, value);
      else eventos.set(eventoKey, { operador: operadorKey, label: label.trim(), value });
    };

    datos.forEach((e) => {
      if (!esEstadiaNoAutorizada(e)) return;
      const label = (e.operador || '').trim();
      const noAut = Number(e.no_autorizadas);
      const cuenta = Number.isFinite(noAut) && noAut > 0 ? noAut : 1;
      agregarEvento(label, cuenta, 'estadia', e.id, e.unidad,
        e.fecha_inicio || e.fecha || '', e.hora_inicio || e.hora || '');
    });

    incidencias.forEach((i) => {
      if (!esParadaNoAutorizada(i.tipo)) return;
      const label = (i.operador || '').trim();
      const hora = i.hora || (i.fecha.match(/[T ](\d{2}:\d{2})/) || [])[1] || '';
      agregarEvento(label, 1, 'incidencia', i.id, i.unidad, i.fecha, hora);
    });

    const total = new Map<string, { label: string; value: number }>();
    eventos.forEach((evento) => {
      const actual = total.get(evento.operador);
      if (actual) actual.value += evento.value;
      else total.set(evento.operador, { label: evento.label, value: evento.value });
    });

    const lista = Array.from(total.values())
      .sort((a, b) => b.value - a.value || a.label.localeCompare(b.label))
      .slice(0, 10);
    return lista.filter((x) => x.value > 1);
  }, [datos, incidencias, operador]);

  const maxNoAut = topNoAut.reduce((m, x) => Math.max(m, x.value), 0);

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
          <div className="card-head">
            <div>
              <h3>Operadores que más reinciden en paradas no autorizadas</h3>
              <p className="card-hint">Histórico completo de incidencias y estadías no autorizadas.</p>
            </div>
            <span className="area-chip">{topNoAut.length} operador{topNoAut.length === 1 ? '' : 'es'}</span>
          </div>
          {topNoAut.length === 0 ? (
            <div className="empty">No hay operadores con más de una parada no autorizada en el histórico.</div>
          ) : (
            <div className="leader-list">
              {topNoAut.map((o, idx) => (
                <div className="leader-row" key={claveNombre(o.label) || o.label}>
                  <span className={'leader-rank' + (idx < 3 ? ' top' : '')}>{idx + 1}</span>
                  <div className="leader-main">
                    <div className="leader-top">
                      <b>{o.label}</b>
                      <span className="leader-value">{o.value}
                        <small> parada{o.value === 1 ? '' : 's'}</small>
                      </span>
                    </div>
                    <div className="leader-bar">
                      <span style={{ width: Math.max(6, (o.value / (maxNoAut || 1)) * 100) + '%' }} />
                    </div>
                  </div>
                  {o.value > 1 && <span className="area-badge pending">Reincidente</span>}
                </div>
              ))}
            </div>
          )}
          {topNoAut.length > 0 && !topNoAut.some((x) => x.value > 1) && (
            <small style={{ color: 'var(--muted)', display: 'block', marginTop: 8 }}>
              Aún no hay operadores con más de una parada registrada.
            </small>
          )}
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

function areaCanonica(valor?: string) {
  const v = claveNombre(valor || '');
  if (!v) return '';
  return AREAS_ESCALAMIENTO.find((a) => claveNombre(a) === v) || '';
}

function reportaCanonica(valor?: string) {
  const v = claveNombre(valor || '').replace(/^REPORTA\s+/, '');
  if (!v) return '';
  return REPORTA_VALORES.find((r) => claveNombre(r) === v) || '';
}

function formatoDuracion(ms: number | null) {
  if (ms === null || !Number.isFinite(ms)) return '—';
  const min = Math.max(0, Math.round(ms / 60000));
  if (min < 60) return min + ' min';
  const h = Math.floor(min / 60);
  const m = min % 60;
  if (h < 24) return h + ' h' + (m ? ' ' + m + ' min' : '');
  const d = Math.floor(h / 24);
  return d + ' d' + (h % 24 ? ' ' + (h % 24) + ' h' : '');
}

/** Tiempo de atención: desde la transferencia hasta que el área la atendió. */
function tiempoAtencion(i: Incidencia, ahora: number): number | null {
  if (i.atendida_en && Number.isFinite(i.tiempo_atencion_ms)) {
    return Math.max(0, i.tiempo_atencion_ms as number);
  }
  const ini = new Date(i.escalada_en || '').getTime();
  if (!Number.isFinite(ini)) return null;
  const fin = i.atendida_en ? new Date(i.atendida_en).getTime() : ahora;
  if (!Number.isFinite(fin)) return null;
  return Math.max(0, fin - ini);
}

export function DashboardSeguimiento() {
  const [incidencias, setIncidencias] = useState<Incidencia[]>([]);
  const [error, setError] = useState('');
  const [marcando, setMarcando] = useState('');
  const [ahora, setAhora] = useState(() => Date.now());

  useEffect(() => {
    let vivo = true;
    const cargar = () => {
      dataService.getIncidencias()
        .then((inc) => {
          if (vivo) { setIncidencias([...inc]); setError(''); }
        })
        .catch((e) => { if (vivo) setError(e instanceof Error ? e.message : String(e)); });
    };
    cargar();
    const reloj = window.setInterval(() => setAhora(Date.now()), 30000);
    const refresco = window.setInterval(cargar, 30000);
    window.addEventListener(DATOS_CAMBIADOS, cargar);
    return () => {
      vivo = false;
      window.clearInterval(reloj);
      window.clearInterval(refresco);
      window.removeEventListener(DATOS_CAMBIADOS, cargar);
    };
  }, []);

  const total = incidencias.length;

  /** Solo las transferencias explícitas a un área cuentan como escaladas. */
  const escaladasTodas = useMemo(
    () => incidencias.filter((i) =>
      i.estatus === 'cerrada'
      && Number.isFinite(Date.parse(i.escalada_en || ''))
      && AREAS_ESCALADAS.includes(areaCanonica(i.area_escalamiento) as typeof AREAS_ESCALADAS[number])),
    [incidencias]
  );
  const escaladas = escaladasTodas;
  const atendidas = escaladas.filter((i) => Boolean(i.atendida_en));
  const pendientes = escaladas.length - atendidas.length;

  const promedioAtencion = useMemo(() => {
    const tiempos = escaladas
      .filter((i) => Boolean(i.atendida_en))
      .map((i) => tiempoAtencion(i, ahora))
      .filter((t): t is number => t !== null);
    if (!tiempos.length) return null;
    return tiempos.reduce((s, t) => s + t, 0) / tiempos.length;
  }, [escaladas, ahora]);

  const porArea = useMemo(() => {
    const conteo = new Map<string, number>();
    escaladasTodas.forEach((i) => {
      const area = areaCanonica(i.area_escalamiento);
      if (area) conteo.set(area, (conteo.get(area) || 0) + 1);
    });
    return AREAS_ESCALADAS
      .map((area) => ({ label: area, value: conteo.get(area) || 0 }))
  }, [escaladasTodas]);

  const atencionAreas = useMemo(() => {
    return AREAS_ESCALADAS.map((area) => {
      const items = escaladasTodas.filter((i) => areaCanonica(i.area_escalamiento) === area);
      const listas = items.filter((i) => Boolean(i.atendida_en));
      const abiertas = items.length - listas.length;
      const tiempos = listas
        .map((i) => tiempoAtencion(i, ahora))
        .filter((t): t is number => t !== null);
      const promedio = tiempos.length ? tiempos.reduce((s, t) => s + t, 0) / tiempos.length : null;
      const pendienteMs = abiertas
        ? items.filter((i) => !i.atendida_en)
          .map((i) => tiempoAtencion(i, ahora))
          .filter((t): t is number => t !== null)
          .reduce((max, t) => Math.max(max, t), 0)
        : null;
      return {
        area,
        total: items.length,
        atendidas: listas.length,
        pendientes: abiertas,
        promedio,
        pendienteMs,
        avance: items.length ? Math.round((listas.length / items.length) * 100) : 0
      };
    }).filter((a) => a.total > 0).sort((a, b) => b.total - a.total || a.area.localeCompare(b.area));
  }, [escaladasTodas, ahora]);

  const quienReporta = useMemo(() => {
    const conteo = new Map<string, number>();
    incidencias.forEach((i) => {
      const reporta = reportaCanonica(i.quien_detecta);
      if (reporta) conteo.set(reporta, (conteo.get(reporta) || 0) + 1);
    });
    return REPORTA_VALORES
      .map((label) => ({ label, value: conteo.get(label) || 0 }))
      .filter((x) => x.value > 0)
      .sort((a, b) => b.value - a.value);
  }, [incidencias]);

  const ultimasEscaladas = useMemo(() => escaladasTodas
    .filter((i) => ['Mantenimiento', 'Operaciones'].includes(areaCanonica(i.area_escalamiento)))
    .slice()
    .sort((a, b) => new Date(b.escalada_en || 0).getTime() - new Date(a.escalada_en || 0).getTime()),
  [escaladasTodas]);

  async function marcarAtendida(id: string) {
    if (marcando) return;
    setMarcando(id);
    setError('');
    try {
      await dataService.marcarAtendida(id);
      const sello = new Date().toISOString();
      setIncidencias((prev) => prev.map((i) => i.id === id ? { ...i, atendida_en: sello } : i));
      setAhora(Date.now());
    } catch (e) {
      setError(e instanceof Error ? e.message : 'No se pudo marcar como atendida.');
    } finally {
      setMarcando('');
    }
  }

  return (
    <>
      {error && <div className="empty" style={{ color: 'var(--red)' }}>{error}</div>}

      <div className="kpis">
        <div className="kpi"><small>Incidencias registradas</small><b>{total}</b>
          <small style={{ color: 'var(--muted)' }}>histórico completo · actualización automática</small></div>
        <div className="kpi danger"><small>Escaladas</small><b>{escaladas.length}</b>
          <small style={{ color: 'var(--muted)' }}>transferidas a Mantenimiento, Operaciones, Capacitadores o Gestor</small></div>
        <div className="kpi warn"><small>En atención</small><b>{pendientes}</b>
          <small style={{ color: 'var(--muted)' }}>{atendidas.length} ya atendidas por el área</small></div>
        <div className="kpi"><small>Tiempo medio de atención</small><b>{formatoDuracion(promedioAtencion)}</b>
          <small style={{ color: 'var(--muted)' }}>desde la transferencia hasta la atención</small></div>
      </div>

      <div className="dash-two">
        <div className="card">
          <h3>Incidencias escaladas por área</h3>
          <BarList items={porArea} tono="red" />
        </div>
        <div className="card">
          <h3>Quién reporta</h3>
          <p className="card-hint">Origen del reporte registrado en la incidencia.</p>
          <BarList items={quienReporta} />
        </div>
      </div>

      <div className="card" style={{ marginTop: 12 }}>
        <div className="card-head">
          <div>
            <h3>Atención por área</h3>
            <p className="card-hint">Volumen, pendientes y tiempo de atención registrado.</p>
          </div>
          <span className="live-pill"><span className="live-dot" /> En vivo</span>
        </div>
        {atencionAreas.length === 0 ? (
          <div className="empty">Sin incidencias escaladas a un área.</div>
        ) : (
          <div className="area-grid">
            {atencionAreas.map((a) => (
              <div key={a.area} className="area-card">
                <div className="area-card__top">
                  <b>{a.area}</b>
                  <span className={'area-badge ' + (a.pendientes ? 'pending' : 'ok')}>
                    {a.pendientes ? a.pendientes + ' pendiente' + (a.pendientes === 1 ? '' : 's') : 'Atendida'}
                  </span>
                </div>
                <div className="area-card__metric">
                  <strong>{a.total}</strong>
                  <small>incidencia{a.total === 1 ? '' : 's'} escalada{a.total === 1 ? '' : 's'}</small>
                </div>
                <div className="area-card__timer">
                  <span className="area-timer-label">⏱ {a.pendientes ? 'Pendiente' : 'Promedio'}</span>
                  <b>{formatoDuracion(a.pendientes ? a.pendienteMs : a.promedio)}</b>
                </div>
                <div className="area-card__bar"><span style={{ width: a.avance + '%' }} /></div>
                <small className="area-card__foot">{a.atendidas} atendidas · {a.pendientes} pendientes</small>
              </div>
            ))}
          </div>
        )}
      </div>

      <div className="card" style={{ marginTop: 12 }}>
        <div className="card-head">
          <div>
            <h3>Quién atiende · Últimas escaladas</h3>
            <p className="card-hint">Mantenimiento y Operaciones · el tiempo se detiene al marcar atendida.</p>
          </div>
        </div>
        <div className="seguimiento-lista">
          {ultimasEscaladas.slice(0, 10).map((i) => {
            const area = areaCanonica(i.area_escalamiento);
            const ms = tiempoAtencion(i, ahora);
            return (
              <div key={i.id} className="seguimiento-item">
                <div>
                  <b>{i.operador || 'Sin operador'}</b>
                  <small>{tipoCanonico(i.tipo)} · {i.unidad || 'sin unidad'} · {fechaCorta(i.fecha)}</small>
                </div>
                <div className="seguimiento-item__meta">
                  <span className="area-chip">{area}</span>
                  <span className={'timer-chip ' + (i.atendida_en ? 'done' : 'running')}>
                    ⏱ {formatoDuracion(ms)}
                  </span>
                  {i.atendida_en ? (
                    <span className="state-chip done">Atendida</span>
                  ) : (
                    <button type="button" className="btn ghost sm" disabled={marcando === i.id}
                      onClick={() => void marcarAtendida(i.id)}>
                      {marcando === i.id ? 'Guardando…' : 'Marcar atendida'}
                    </button>
                  )}
                </div>
              </div>
            );
          })}
          {ultimasEscaladas.length === 0 && (
            <div className="empty">Sin incidencias escaladas. Las escaladas se registran al cerrar la incidencia con un área de escalamiento.</div>
          )}
        </div>
      </div>

      {incidencias.length === 0 && (
        <div className="empty" style={{ marginTop: 12 }}>Sin incidencias registradas.</div>
      )}
    </>
  );
}

export function DashboardProveedor() {
  return <DashboardSeguimiento />;
}
