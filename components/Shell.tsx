'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { Icon, IconSprite } from './Icons';
import Login from './Login';
import BitacorasView from './BitacorasView';
import Ficha360View from './Ficha360View';
import UnidadesView from './UnidadesView';
import RespaldoView from './RespaldoView';
import NuevaIncidenciaView from './NuevaIncidenciaView';
import AdminView from './AdminView';
import {
  DashboardCamaras, DashboardEstadias, DashboardIncidencias,
  DashboardProveedor, DashboardVelocidad
} from './Dashboards';
import { MODO_PRUEBA, currentUser, signOut } from '@/lib/auth';
import type { AuthUser } from '@/lib/auth';

const VIEWS: Record<string, { t: string; s: string; l: string }> = {
  bitacoras: { t: 'Bitácoras', s: 'Seguimiento por operador', l: 'Bitácoras' },
  ficha: { t: 'Ficha 360', s: 'Detalle del operador', l: 'Ficha 360' },
  'nueva-incidencia': { t: 'Nueva incidencia', s: 'Captura del reporte recibido', l: 'Incidencias' },
  unidades: { t: 'Unidades', s: 'Datos de la unidad', l: 'Unidades' },
  respaldo: { t: 'Respaldo', s: 'Exportación e importación de CSV', l: 'Respaldo' },
  admin: { t: 'Usuarios y permisos', s: 'Alta, baja, regiones y formularios', l: 'Administración' },
  'd-incidencias': { t: 'Dashboard · Incidencias', s: 'Métricas de incidencias', l: 'Incidencias' },
  'd-camaras': { t: 'Dashboard · Cámaras', s: 'Visibilidad semanal por unidad', l: 'Cámaras' },
  'd-velocidad': { t: 'Dashboard · Velocidad', s: 'Eventos y excesos de velocidad', l: 'Velocidad' },
  'd-estadias': { t: 'Dashboard · Estadías', s: 'Paradas, duración y zonas de riesgo', l: 'Estadías' },
  'd-proveedor': { t: 'Dashboard · Proveedor', s: 'Sin tabla disponible', l: 'Proveedor' }
};

const ROLES: Record<string, string> = {
  coordinador: 'Coordinación de Seguridad',
  jefe: 'Jefe de Seguridad',
  desarrollador: 'Desarrollador',
  gerencia: 'Gerencia',
  supervisor: 'Supervisor'
};

const SUB = [
  ['d-incidencias', 'Incidencias'],
  ['d-camaras', 'Cámaras'],
  ['d-velocidad', 'Velocidad'],
  ['d-estadias', 'Estadías'],
  ['d-proveedor', 'Proveedor']
];

/** Apartado al que pertenece cada vista (para filtrar por permisos). */
const SECCION_DE_VISTA: Record<string, string> = {
  bitacoras: 'bitacoras', ficha: 'bitacoras', 'nueva-incidencia': 'bitacoras',
  unidades: 'unidades', respaldo: 'respaldo', admin: 'admin',
  'd-incidencias': 'dashboard', 'd-camaras': 'dashboard', 'd-velocidad': 'dashboard',
  'd-estadias': 'dashboard', 'd-proveedor': 'dashboard'
};

/** Paneles del dashboard como iconos de la barra vertical. */
const DASH_RAIL: { id: string; label: string; icon: string }[] = [
  { id: 'd-incidencias', label: 'Incidencias', icon: 'i-alert' },
  { id: 'd-camaras', label: 'Cámaras', icon: 'i-camera' },
  { id: 'd-velocidad', label: 'Velocidad', icon: 'i-speed' },
  { id: 'd-estadias', label: 'Estadías', icon: 'i-pause' },
  { id: 'd-proveedor', label: 'Proveedor', icon: 'i-building' }
];

function Vista({
  view, fichaId, usuario, abrirForm, onOpen, onListo, tipoUnidad
}: {
  view: string; fichaId: string; usuario: AuthUser; abrirForm: boolean;
  onOpen: (id: string, abrirForm?: boolean) => void; onListo: () => void;
  tipoUnidad: 'todas' | 'T' | 'R';
}) {
  switch (view) {
    case 'bitacoras': return <BitacorasView onOpen={onOpen} permisos={usuario} />;
    case 'ficha': return <Ficha360View id={fichaId} rol={usuario.rol} coordinador={usuario.nombre} abrirFormInicial={abrirForm} permisos={usuario} />;
    case 'nueva-incidencia':
      return usuario.puede_editar
        ? <NuevaIncidenciaView rol={usuario.rol} onListo={onListo} />
        : <div className="empty">Tu perfil es de solo lectura.</div>;
    case 'unidades': return <UnidadesView rol={usuario.rol} usuario={{ email: usuario.username, id: usuario.id }} puedeEditar={usuario.puede_editar} tipoFiltro={tipoUnidad} />;
    case 'respaldo':
      return usuario.puede_respaldar
        ? <RespaldoView rol={usuario.rol} />
        : <div className="empty">Solo el perfil autorizado puede realizar respaldos.</div>;
    case 'admin':
      return usuario.puede_administrar
        ? <AdminView usuario={usuario} />
        : <div className="empty">Acceso reservado al administrador.</div>;
    case 'd-incidencias': return <DashboardIncidencias puedeEditar={usuario.puede_editar} />;
    case 'd-camaras': return <DashboardCamaras puedeEditar={usuario.puede_editar} />;
    case 'd-velocidad': return <DashboardVelocidad puedeEditar={usuario.puede_editar} />;
    case 'd-estadias': return <DashboardEstadias puedeEditar={usuario.puede_editar} />;
    case 'd-proveedor': return <DashboardProveedor />;
    default: return <div className="empty">Pantalla no disponible.</div>;
  }
}

export default function Shell({ initialView = 'bitacoras' }: { initialView?: string }) {
  const [user, setUser] = useState<AuthUser | null>(null);
  const [cargando, setCargando] = useState(true);
  const [view, setView] = useState(initialView);
  const [fichaId, setFichaId] = useState('');
  const [abrirForm, setAbrirForm] = useState(false);
  const [collapsed, setCollapsed] = useState(false);
  const [mobileOpen, setMobileOpen] = useState(false);
  const [dashOpen, setDashOpen] = useState(initialView.startsWith('d-'));
  const [tipoUnidad, setTipoUnidad] = useState<'todas' | 'T' | 'R'>('todas');
  const [toastMsg, setToastMsg] = useState('');
  const searchRef = useRef<HTMLInputElement>(null);
  const toastTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  const avisar = useCallback((m: string) => {
    setToastMsg(m);
    if (toastTimer.current) clearTimeout(toastTimer.current);
    toastTimer.current = setTimeout(() => setToastMsg(''), 2600);
  }, []);

  useEffect(() => {
    let vivo = true;
    currentUser()
      .then((u) => { if (vivo) { setUser(u); setCargando(false); } })
      .catch(() => { if (vivo) setCargando(false); });
    const params = new URLSearchParams(window.location.search);
    const id = params.get('id');
    if (id) { if (vivo) setFichaId(id); }
    return () => { vivo = false; };
  }, []);

  useEffect(() => {
    if (!user) return;
    let timer = setTimeout(salir, 30 * 60 * 1000);
    function reiniciar() {
      clearTimeout(timer);
      timer = setTimeout(salir, 30 * 60 * 1000);
    }
    async function salir() {
      await signOut();
      setUser(null);
      avisar('Sesión cerrada por inactividad.');
    }
    const eventos: (keyof WindowEventMap)[] = ['mousemove', 'keydown', 'click', 'scroll'];
    eventos.forEach((e) => window.addEventListener(e, reiniciar));
    return () => {
      clearTimeout(timer);
      eventos.forEach((e) => window.removeEventListener(e, reiniciar));
    };
  }, [user, avisar]);

  useEffect(() => {
    if (!user) return;
    const permitidas = user.secciones && user.secciones.length ? user.secciones : null;
    if (!permitidas) return;
    const seccion = SECCION_DE_VISTA[view] || 'bitacoras';
    if (permitidas.includes(seccion)) return;
    const orden = ['bitacoras', 'unidades', 'dashboard', 'respaldo', 'admin'];
    const primera = orden.find((s) => permitidas.includes(s));
    if (!primera) return;
    setView(primera === 'dashboard' ? 'd-incidencias' : primera);
  }, [user, view]);

  useEffect(() => {
    function onKey(e: KeyboardEvent) {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        searchRef.current?.focus();
      }
    }
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  useEffect(() => {
    function onLatencia(e: Event) {
      const detalle = (e as CustomEvent<{ accion: string; ms: number }>).detail;
      if (!detalle) return;
      avisar('La respuesta tardó ' + Math.round(detalle.ms / 1000) + ' s. El plan gratuito puede estar reactivándose.');
    }
    window.addEventListener('sp-latencia', onLatencia);
    return () => window.removeEventListener('sp-latencia', onLatencia);
  }, [avisar]);

  function go(id: string) {
    setView(id);
    setMobileOpen(false);
    if (id.startsWith('d-')) setDashOpen(true);
  }

  function abrirFicha(id: string, conFormulario = false) {
    setFichaId(id);
    setAbrirForm(conFormulario);
    setView('ficha');
    setMobileOpen(false);
  }

  async function salir() {
    await signOut();
    setUser(null);
  }

  if (cargando) {
    return <div style={{ minHeight: '100vh', display: 'grid', placeItems: 'center', background: 'var(--navy)', color: '#fff' }}>
      Cargando…
    </div>;
  }

  if (!user) {
    return (
      <>
        <IconSprite />
        <Login onLogin={setUser} />
      </>
    );
  }

  const v = VIEWS[view] || VIEWS.bitacoras;
  const iniciales = user.nombre.split(' ').map((x) => x[0]).join('').slice(0, 2).toUpperCase();
  const permitidas = user.secciones && user.secciones.length ? user.secciones : null;
  const puedeVer = (seccion: string) => !permitidas || permitidas.includes(seccion);

  return (
    <>
      <IconSprite />
      <main id="app">
        <div className={'shell' + (collapsed ? ' collapsed' : '') + (mobileOpen ? ' open' : '')} id="shell">
          <aside className="sidebar" id="sidebar">
            <div className="sb-head">
              <div className="sb-logo"><Icon name="i-logo" /></div>
              <div className="sb-title"><b>Seguridad</b><small>Patrimonial</small></div>
              <button className="sb-collapse" id="collapse" aria-label="Contraer menú"
                onClick={() => setCollapsed(!collapsed)}>
                <Icon name="i-left" style={{ width: 16, height: 16 }} />
              </button>
            </div>

            <label className="search glass">
              <Icon name="i-search" />
              <input id="gsearch" ref={searchRef} placeholder="Buscar" aria-label="Búsqueda global" />
              <kbd>Ctrl K</kbd>
            </label>

            <ul className="nav" id="nav">
              {puedeVer('bitacoras') && (
                <li className={'nav-item' + (view === 'bitacoras' ? ' active' : '')} data-view="bitacoras"
                  onClick={() => go('bitacoras')}>
                  <Icon name="i-book" /><span className="lbl">Bitácoras</span>
                </li>
              )}
              {puedeVer('unidades') && (
                <li className={'nav-item' + (view === 'unidades' ? ' active' : '')} data-view="unidades"
                  onClick={() => go('unidades')}>
                  <Icon name="i-truck" /><span className="lbl">Unidades</span>
                </li>
              )}
              {user.puede_respaldar && puedeVer('respaldo') && (
                <li className={'nav-item' + (view === 'respaldo' ? ' active' : '')} data-view="respaldo"
                  onClick={() => go('respaldo')}>
                  <Icon name="i-share" /><span className="lbl">Respaldo</span>
                </li>
              )}
              {user.puede_administrar && puedeVer('admin') && (
                <li className={'nav-item' + (view === 'admin' ? ' active' : '')} data-view="admin"
                  onClick={() => go('admin')}>
                  <Icon name="i-lock" /><span className="lbl">Usuarios</span>
                </li>
              )}
              {puedeVer('dashboard') && (
                <>
                  <li className={'nav-item' + (dashOpen ? ' open' : '')} id="dashParent"
                    onClick={() => setDashOpen(!dashOpen)}>
                    <Icon name="i-chart" /><span className="lbl">Dashboard</span>
                    <Icon name="i-chev" className="i chev" />
                  </li>
                  <ul className={'sub' + (dashOpen ? ' open' : '')} id="sub">
                    {SUB.map(([id, label]) => (
                      <li key={id} className={'nav-item' + (view === id ? ' active' : '')} data-view={id}
                        onClick={() => go(id)}>
                        <span className="lbl">{label}</span>
                      </li>
                    ))}
                  </ul>
                </>
              )}
            </ul>

            <div className="sec"><span>Corredores críticos</span>
              <button aria-label="Agregar corredor"><Icon name="i-plus" style={{ width: 14, height: 14 }} /></button>
            </div>
            <div className="corr glass"><span className="dot" style={{ background: 'var(--orange)' }} />
              <span className="lbl">Puebla–Orizaba</span><span className="n">14</span></div>
            <div className="corr glass"><span className="dot" style={{ background: 'var(--green-dot)' }} />
              <span className="lbl">Bajío</span><span className="n">10</span></div>
            <div className="corr glass"><span className="dot" style={{ background: 'var(--pink)' }} />
              <span className="lbl">Acceso Edomex</span><span className="n">8</span></div>

            <div className="spacer" />

            {puedeVer('bitacoras') && (
              <div className="ring-card glass">
                <div className="ring" style={{ ['--p' as string]: 72 }}>
                  <span><Icon name="i-check" style={{ width: 16, height: 16 }} /></span>
                </div>
                <div className="t"><b>Seguimientos del día</b><small>72% atendidos</small></div>
                <button className="btn-gold" onClick={() => go('bitacoras')}>Ver</button>
              </div>
            )}

            <div className="user">
              <div className="avatar" id="avatar">{iniciales}</div>
              <div className="t"><b id="uname">{user.nombre}</b><small id="urole">{ROLES[user.rol] || user.rol}</small></div>
              <button id="logout" aria-label="Cerrar sesión" onClick={salir}>
                <Icon name="i-logout" />
              </button>
            </div>
          </aside>

          <section className="panel">
            <div className="quick" aria-label="Acciones rápidas">
              {view === 'unidades' ? (
                <>
                  <button className={'main' + (tipoUnidad === 'T' ? ' on' : '')} id="qUnidad"
                    aria-label="Unidades (tractos)" title="Unidades"
                    onClick={() => setTipoUnidad(tipoUnidad === 'T' ? 'todas' : 'T')}>
                    <Icon name="i-truck" />
                  </button>
                  <button className={'q' + (tipoUnidad === 'R' ? ' on' : '')} id="qRemolque"
                    aria-label="Remolques" title="Remolques"
                    onClick={() => setTipoUnidad(tipoUnidad === 'R' ? 'todas' : 'R')}>
                    <Icon name="i-trailer" />
                  </button>
                  <div className="vlabel" id="vlabel">
                    {tipoUnidad === 'R' ? 'Remolques' : tipoUnidad === 'T' ? 'Unidades' : v.l}
                  </div>
                </>
              ) : view.startsWith('d-') ? (
                <>
                  {DASH_RAIL.map((d) => (
                    <button key={d.id} className={'q' + (view === d.id ? ' on' : '')}
                      aria-label={d.label} title={d.label} onClick={() => go(d.id)}>
                      <Icon name={d.icon} />
                    </button>
                  ))}
                  <div className="vlabel" id="vlabel">{v.l}</div>
                </>
              ) : (
                <>
                  {user.puede_editar && puedeVer('bitacoras') && (
                    <button className="main" id="qNew" aria-label="Nueva incidencia"
                      onClick={() => go('nueva-incidencia')}>
                      <Icon name="i-folder" />
                    </button>
                  )}
                  {user.puede_editar && puedeVer('bitacoras') && (
                    <button className="q" id="qAdd" aria-label="Nuevo seguimiento"
                      onClick={() => abrirFicha('', true)}>
                      <Icon name="i-plus" />
                    </button>
                  )}
                  <button className="q" id="qFilter" aria-label="Filtros" onClick={() => avisar('Filtros: próximamente')}>
                    <Icon name="i-target" />
                  </button>
                  {user.puede_respaldar && puedeVer('respaldo') && (
                    <button className="q" id="qExport" aria-label="Exportar"
                      onClick={() => go('respaldo')}>
                      <Icon name="i-share" />
                    </button>
                  )}
                  <div className="vlabel" id="vlabel">{v.l}</div>
                </>
              )}
            </div>

            <div className={'content' + (view.startsWith('d-') ? ' dash-upper' : '')}>
              <div className="topbar">
                <button className="menu-btn" id="menuBtn" aria-label="Abrir menú" onClick={() => setMobileOpen(true)}>
                  <Icon name="i-menu" />
                </button>
                <div><h1 id="vtitle">{v.t}</h1><p id="vsub">{v.s}</p></div>
                <span className="grow" />
                {MODO_PRUEBA && <span className="chip on" title="Datos de ejemplo; no se escribe en la base real">Modo prueba</span>}
              </div>
              <div id="view">
                <Vista view={view} fichaId={fichaId} usuario={user} tipoUnidad={tipoUnidad}
                  abrirForm={abrirForm} onOpen={abrirFicha} onListo={() => go('bitacoras')} />
              </div>
            </div>
          </section>
        </div>
        <div className={'scrim' + (mobileOpen ? '' : ' hidden')} id="scrim" onClick={() => setMobileOpen(false)} />
      </main>
      {toastMsg && <div className="toast">{toastMsg}</div>}
    </>
  );
}
