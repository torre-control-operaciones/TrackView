'use client';

import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { Icon } from './Icons';
import { dataService } from '@/lib/dataService';
import type { CatalogoOpciones } from '@/lib/dataService';
import { crearCuentaAuth, DOMINIO_INTERNO, supabaseConfigurado, type AuthUser } from '@/lib/auth';
import {
  SECCIONES, SEVERIDADES, TODAS_LAS_SECCIONES,
  type Perfil, type Rol, type SeveridadIncidencia, type TipoIncidencia
} from '@/lib/types';

const ROLES: { value: Rol; label: string }[] = [
  { value: 'coordinador', label: 'Coordinador de Seguridad' },
  { value: 'jefe', label: 'Jefe de Seguridad' },
  { value: 'desarrollador', label: 'Desarrollador' },
  { value: 'gerencia', label: 'Gerencia' },
  { value: 'supervisor', label: 'Supervisor' }
];

/** Genera el usuario a partir del nombre: "Yair Cortes" → "YAIR.CORTES". */
function slugUsuario(nombre: string): string {
  return nombre
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toUpperCase()
    .replace(/[^A-Z0-9]+/g, '.')
    .replace(/\.{2,}/g, '.')
    .replace(/^\.+|\.+$/g, '');
}

type Draft = {
  nombre: string;
  usuario: string;
  email: string;
  rol: Rol;
  secciones: string[];
  activo: boolean;
  puede_editar: boolean;
  puede_respaldar: boolean;
  puede_administrar: boolean;
};

function borrador(p: Perfil): Draft {
  return {
    nombre: p.nombre,
    usuario: p.usuario || slugUsuario(p.nombre),
    email: p.email || '',
    rol: p.rol,
    secciones: p.secciones && p.secciones.length ? [...p.secciones] : [...TODAS_LAS_SECCIONES],
    activo: p.activo,
    puede_editar: p.puede_editar,
    puede_respaldar: p.puede_respaldar,
    puede_administrar: p.puede_administrar
  };
}

function nuevoBorrador(): Draft {
  return {
    nombre: '', usuario: '', email: '', rol: 'coordinador',
    secciones: ['bitacoras', 'unidades', 'dashboard'],
    activo: true, puede_editar: true, puede_respaldar: false, puede_administrar: false
  };
}

/** Activa o desactiva un apartado; nunca deja la lista vacía. */
function alternarSeccion(lista: string[], seccion: string): string[] {
  if (lista.includes(seccion)) {
    const siguiente = lista.filter((s) => s !== seccion);
    return siguiente.length ? siguiente : lista;
  }
  return [...lista, seccion];
}

export default function AdminView({ usuario }: { usuario: AuthUser }) {
  const [perfiles, setPerfiles] = useState<Perfil[]>([]);
  const [drafts, setDrafts] = useState<Record<string, Draft>>({});
  const [nuevo, setNuevo] = useState<(Draft & { id: string })>({ ...nuevoBorrador(), id: '' });
  const [tipos, setTipos] = useState<TipoIncidencia[]>([]);
  const [tipoNuevo, setTipoNuevo] = useState<{
    codigo: string; descripcion: string; severidad: SeveridadIncidencia;
  }>({ codigo: '', descripcion: '', severidad: 'medio' });
  const [areas, setAreas] = useState<string[]>([]);
  const [estatusFinales, setEstatusFinales] = useState<string[]>([]);
  const [nuevaArea, setNuevaArea] = useState('');
  const [nuevoEstatus, setNuevoEstatus] = useState('');
  const [msg, setMsg] = useState('');
  const [error, setError] = useState('');
  const [ocupado, setOcupado] = useState(false);
  const [mostrarNuevo, setMostrarNuevo] = useState(false);
  const [claveNueva, setClaveNueva] = useState('');
  const [usuarioManual, setUsuarioManual] = useState(false);

  const cargar = useCallback(async () => {
    try {
      const [ps, ts, as, es] = await Promise.all([
        dataService.getPerfiles(),
        dataService.getTiposIncidencia(),
        dataService.getOpcionesCatalogo('areas_escalamiento'),
        dataService.getOpcionesCatalogo('estatus_final')
      ]);
      setPerfiles(ps);
      setDrafts(Object.fromEntries(ps.map((p) => [p.id, borrador(p)])));
      setTipos(ts);
      setAreas(as);
      setEstatusFinales(es);
      setError('');
    } catch (e) {
      setError(e instanceof Error ? e.message : 'No se pudieron leer los usuarios.');
    }
  }, []);

  useEffect(() => { void cargar(); }, [cargar]);

  function editarCampo(id: string, cambios: Partial<Draft>) {
    setDrafts((d) => ({ ...d, [id]: { ...d[id], ...cambios } }));
  }

  async function guardarPerfil(id: string) {
    const d = drafts[id];
    if (!d) return;
    const usuario = d.usuario.trim();
    if (!usuario) {
      setMsg('El usuario no puede quedar vacío.');
      return;
    }
    if (perfiles.some((p) => p.id !== id && (p.usuario || '').toLowerCase() === usuario.toLowerCase())) {
      setMsg('Ese usuario ya está en uso por otra persona.');
      return;
    }
    setOcupado(true);
    setMsg('');
    try {
      await dataService.actualizarPerfil(id, {
        nombre: d.nombre.trim(),
        usuario,
        email: d.email.trim() || undefined,
        rol: d.rol,
        region: 'Todas',
        regiones: ['Todas'],
        secciones: d.secciones,
        activo: d.activo,
        puede_editar: d.puede_editar,
        puede_respaldar: d.puede_respaldar,
        puede_administrar: d.puede_administrar
      });
      setMsg('Usuario actualizado.');
      await cargar();
    } catch (e) {
      setMsg(e instanceof Error ? e.message : 'No se pudo guardar el usuario.');
    } finally {
      setOcupado(false);
    }
  }

  async function eliminarPerfil(p: Perfil) {
    if (p.id === usuario.id) {
      setMsg('No puedes dar de baja tu propio usuario.');
      return;
    }
    if (!window.confirm('¿Dar de baja a ' + p.nombre + '? El usuario quedará inactivo y no podrá iniciar sesión.')) return;
    setOcupado(true);
    setMsg('');
    try {
      await dataService.eliminarPerfil(p.id);
      setMsg('Usuario desactivado.');
      await cargar();
    } catch (e) {
      setMsg(e instanceof Error ? e.message : 'No se pudo dar de baja al usuario.');
    } finally {
      setOcupado(false);
    }
  }

  async function crearUsuario(e: FormEvent) {
    e.preventDefault();
    const nombre = nuevo.nombre.trim();
    const usuario = nuevo.usuario.trim() || slugUsuario(nombre);
    if (!nombre || !usuario) {
      setMsg('Captura el nombre; el usuario se genera automáticamente.');
      return;
    }
    if (perfiles.some((p) => (p.usuario || '').toLowerCase() === usuario.toLowerCase())) {
      setMsg('Ese usuario ya está en uso. Escribe otro.');
      return;
    }
    if (supabaseConfigurado && !nuevo.id.trim() && claveNueva.length < 6) {
      setMsg('Captura una contraseña inicial de al menos 6 caracteres.');
      return;
    }
    setOcupado(true);
    setMsg('');
    try {
      let id = nuevo.id.trim();
      let email = nuevo.email.trim().toLowerCase();
      let confirmada = true;

      if (!id) {
        if (!supabaseConfigurado) {
          id = 'demo-' + usuario + '-' + Date.now();
          email = usuario + '@demo.local';
        } else {
          email = usuario + DOMINIO_INTERNO;
          const cuenta = await crearCuentaAuth(email, claveNueva, nombre);
          id = cuenta.id;
          confirmada = cuenta.confirmada;
        }
      }

      await dataService.crearPerfil({
        id,
        nombre,
        usuario,
        email: email || undefined,
        rol: nuevo.rol,
        region: 'Todas',
        regiones: ['Todas'],
        secciones: nuevo.secciones,
        activo: nuevo.activo,
        puede_editar: nuevo.puede_editar,
        puede_respaldar: nuevo.puede_respaldar,
        puede_administrar: nuevo.puede_administrar
      });
      setMsg(
        confirmada
          ? 'Usuario ' + usuario + ' creado en los dos proyectos. Ya puede entrar con ese usuario, no con correo.'
          : 'Usuario ' + usuario + ' creado, pero falta confirmar el correo interno ' + email +
            ' en los dos proyectos de Supabase Auth (o desactivar “Confirm email”) para que pueda entrar.'
      );
      setNuevo({ ...nuevoBorrador(), id: '' });
      setClaveNueva('');
      setUsuarioManual(false);
      setMostrarNuevo(false);
      await cargar();
    } catch (err) {
      setMsg(err instanceof Error ? err.message : 'No se pudo crear el usuario.');
    } finally {
      setOcupado(false);
    }
  }

  async function guardarTipo(indice: number) {
    const t = tipos[indice];
    if (!t) return;
    setOcupado(true);
    setMsg('');
    try {
      await dataService.guardarTipoIncidencia(t);
      setMsg('Tipo de incidencia actualizado.');
      await cargar();
    } catch (e) {
      setMsg(e instanceof Error ? e.message : 'No se pudo guardar el tipo.');
    } finally {
      setOcupado(false);
    }
  }

  async function agregarTipo(e: FormEvent) {
    e.preventDefault();
    if (!tipoNuevo.codigo.trim() || !tipoNuevo.descripcion.trim()) {
      setMsg('Captura código y descripción del tipo.');
      return;
    }
    setOcupado(true);
    setMsg('');
    try {
      await dataService.guardarTipoIncidencia({
        codigo: tipoNuevo.codigo.trim().toLowerCase().replace(/\s+/g, '_'),
        descripcion: tipoNuevo.descripcion.trim(),
        critica: tipoNuevo.severidad === 'critico',
        severidad: tipoNuevo.severidad
      });
      setTipoNuevo({ codigo: '', descripcion: '', severidad: 'medio' });
      setMsg('Tipo agregado al formulario.');
      await cargar();
    } catch (err) {
      setMsg(err instanceof Error ? err.message : 'No se pudo agregar el tipo.');
    } finally {
      setOcupado(false);
    }
  }

  async function guardarOpcion(catalogo: CatalogoOpciones, valor: string, original: string) {
    const limpio = valor.trim();
    if (!limpio || limpio === original) return;
    setOcupado(true);
    setMsg('');
    try {
      await dataService.guardarOpcionCatalogo(catalogo, limpio, original);
      setMsg('Catálogo actualizado.');
      await cargar();
    } catch (e) {
      setMsg(e instanceof Error ? e.message : 'No se pudo actualizar el catálogo.');
    } finally {
      setOcupado(false);
    }
  }

  async function agregarOpcion(catalogo: CatalogoOpciones, valor: string) {
    const limpio = valor.trim();
    if (!limpio) return;
    setOcupado(true);
    setMsg('');
    try {
      await dataService.guardarOpcionCatalogo(catalogo, limpio);
      if (catalogo === 'areas_escalamiento') setNuevaArea('');
      else setNuevoEstatus('');
      setMsg('Opción agregada.');
      await cargar();
    } catch (e) {
      setMsg(e instanceof Error ? e.message : 'No se pudo agregar la opción.');
    } finally {
      setOcupado(false);
    }
  }

  async function eliminarOpcion(catalogo: CatalogoOpciones, valor: string) {
    if (!window.confirm('¿Quitar «' + valor + '» de la lista?')) return;
    setOcupado(true);
    setMsg('');
    try {
      await dataService.eliminarOpcionCatalogo(catalogo, valor);
      setMsg('Opción eliminada.');
      await cargar();
    } catch (e) {
      setMsg(e instanceof Error ? e.message : 'No se pudo eliminar la opción.');
    } finally {
      setOcupado(false);
    }
  }

  async function eliminarTipo(codigo: string) {
    if (!window.confirm('¿Eliminar el tipo «' + codigo + '» del formulario?')) return;
    setOcupado(true);
    setMsg('');
    try {
      await dataService.eliminarTipoIncidencia(codigo);
      setMsg('Tipo eliminado del formulario.');
      await cargar();
    } catch (e) {
      setMsg(e instanceof Error ? e.message : 'No se pudo eliminar el tipo.');
    } finally {
      setOcupado(false);
    }
  }

  function TablaPermisos({ id }: { id: string }) {
    const d = drafts[id];
    if (!d) return null;
    return (
      <div style={{ display: 'flex', gap: 12, flexWrap: 'wrap' }}>
        {([
          ['puede_editar', 'Agregar y modificar'],
          ['puede_respaldar', 'Respaldos'],
          ['puede_administrar', 'Administrar usuarios']
        ] as [keyof Draft, string][]).map(([campo, label]) => (
          <label key={String(campo)} style={{ display: 'flex', gap: 6, alignItems: 'center', fontSize: 12 }}>
            <input type="checkbox" checked={Boolean(d[campo])}
              onChange={(e) => editarCampo(id, { [campo]: e.target.checked } as Partial<Draft>)} />
            {label}
          </label>
        ))}
      </div>
    );
  }

  return (
    <>
      <div className="kpis">
        <div className="kpi"><small>Usuarios registrados</small><b>{perfiles.length}</b></div>
        <div className="kpi"><small>Activos</small><b>{perfiles.filter((p) => p.activo).length}</b></div>
        <div className="kpi"><small>Tipos de formulario</small><b>{tipos.length}</b></div>
      </div>

      {error && <div className="demo-note" style={{ marginBottom: 12 }}>{error}</div>}
      {msg && <div className="demo-note" style={{ marginBottom: 12 }}>{msg}</div>}

      <div className="card" style={{ marginBottom: 14 }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', gap: 10, flexWrap: 'wrap', alignItems: 'center' }}>
          <h3>Usuarios y permisos</h3>
          <button type="button" className="btn primary" onClick={() => { setMostrarNuevo((v) => !v); setUsuarioManual(false); }}>
            <Icon name="i-plus" />{mostrarNuevo ? 'Cancelar alta' : 'Alta de usuario'}
          </button>
        </div>

        {mostrarNuevo && (
          <form onSubmit={crearUsuario} style={{ marginTop: 12, padding: 12, border: '1px solid var(--line)', borderRadius: 'var(--r-md)' }}>
            <p style={{ fontSize: 12, color: 'var(--muted)', marginBottom: 10 }}>
              Captura el nombre y el <b>usuario</b> se genera automáticamente. La cuenta se crea en
              Supabase Auth con el correo interno <b>usuario{DOMINIO_INTERNO}</b>; la persona entra
              con su <b>usuario</b>, no con correo.
            </p>
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit,minmax(200px,1fr))', gap: 10 }}>
              <label className="field"><span>Nombre</span>
                <input required value={nuevo.nombre}
                  onChange={(e) => {
                    const valor = e.target.value;
                    setNuevo((n) => ({
                      ...n,
                      nombre: valor,
                      usuario: usuarioManual ? n.usuario : slugUsuario(valor)
                    }));
                  }} /></label>
              <label className="field"><span>Usuario</span>
                <input required value={nuevo.usuario} placeholder="YAIRCO"
                  onChange={(e) => {
                    setUsuarioManual(true);
                    setNuevo({ ...nuevo, usuario: e.target.value.replace(/\s+/g, '.') });
                  }} /></label>
              {supabaseConfigurado && (
                <label className="field"><span>Contraseña inicial</span>
                  <input type="password" value={claveNueva} placeholder="Mínimo 6 caracteres"
                    onChange={(e) => setClaveNueva(e.target.value)} /></label>
              )}
              <label className="field"><span>Rol</span>
                <select value={nuevo.rol} onChange={(e) => setNuevo({ ...nuevo, rol: e.target.value as Rol })}>
                  {ROLES.map((r) => <option key={r.value} value={r.value}>{r.label}</option>)}
                </select></label>
            </div>
            <div style={{ marginTop: 10, display: 'grid', gap: 6 }}>
              <b style={{ fontSize: 12 }}>Apartados que puede ver</b>
              <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                {SECCIONES.map((s) => (
                  <span key={s.value} className={'chip' + (nuevo.secciones.includes(s.value) ? ' on' : '')}
                    style={{ cursor: 'pointer' }}
                    onClick={() => setNuevo({ ...nuevo, secciones: alternarSeccion(nuevo.secciones, s.value) })}>
                    {s.label}
                  </span>
                ))}
              </div>
              <div style={{ display: 'flex', gap: 12, flexWrap: 'wrap', marginTop: 4 }}>
                {([
                  ['puede_editar', 'Agregar y modificar'],
                  ['puede_respaldar', 'Respaldos'],
                  ['puede_administrar', 'Administrar usuarios']
                ] as [keyof Draft, string][]).map(([campo, label]) => (
                  <label key={String(campo)} style={{ display: 'flex', gap: 6, alignItems: 'center', fontSize: 12 }}>
                    <input type="checkbox" checked={Boolean(nuevo[campo])}
                      onChange={(e) => setNuevo({ ...nuevo, [campo]: e.target.checked } as typeof nuevo)} />
                    {label}
                  </label>
                ))}
              </div>
            </div>
            <details style={{ marginTop: 10 }}>
              <summary style={{ fontSize: 12, color: 'var(--muted)', cursor: 'pointer' }}>
                La cuenta ya existe en Supabase Auth
              </summary>
              <label className="field" style={{ marginTop: 8, maxWidth: 360 }}>
                <span>UUID de Supabase Auth (opcional)</span>
                <input value={nuevo.id} onChange={(e) => setNuevo({ ...nuevo, id: e.target.value })}
                  placeholder="Solo si ya existe; si se deja vacío se crea sola" />
              </label>
            </details>
            <div style={{ marginTop: 10 }}>
              <button type="submit" className="btn primary" disabled={ocupado}>Crear usuario</button>
            </div>
          </form>
        )}

        <div className="tbl-wrap" style={{ marginTop: 12 }}>
          <table className="tbl">
            <thead><tr>
              <th>Nombre</th><th>Usuario</th><th>Rol</th><th>Apartados</th>
              <th>Activo</th><th>Permisos</th><th></th>
            </tr></thead>
            <tbody>
              {perfiles.map((p) => {
                const d = drafts[p.id] || borrador(p);
                return (
                  <tr key={p.id}>
                    <td><input className="field" style={{ width: 180, height: 30 }} value={d.nombre}
                      onChange={(e) => editarCampo(p.id, { nombre: e.target.value })} /></td>
                    <td><input className="field" style={{ width: 150, height: 30 }} value={d.usuario}
                      title="Usuario para iniciar sesión"
                      onChange={(e) => editarCampo(p.id, { usuario: e.target.value.replace(/\s+/g, '.') })} /></td>
                    <td>
                      <select className="field" style={{ width: 170, height: 30 }} value={d.rol}
                        onChange={(e) => editarCampo(p.id, { rol: e.target.value as Rol })}>
                        {ROLES.map((r) => <option key={r.value} value={r.value}>{r.label}</option>)}
                      </select>
                    </td>
                    <td>
                      <div style={{ display: 'flex', gap: 4, flexWrap: 'wrap', maxWidth: 230 }}>
                        {SECCIONES.map((s) => (
                          <span key={s.value} className={'chip' + (d.secciones.includes(s.value) ? ' on' : '')}
                            style={{ cursor: 'pointer', fontSize: 11 }}
                            onClick={() => editarCampo(p.id, { secciones: alternarSeccion(d.secciones, s.value) })}>
                            {s.label}
                          </span>
                        ))}
                      </div>
                    </td>
                    <td>
                      <label style={{ display: 'flex', gap: 6, alignItems: 'center', fontSize: 12 }}>
                        <input type="checkbox" checked={d.activo}
                          onChange={(e) => editarCampo(p.id, { activo: e.target.checked })} />
                        {d.activo ? 'Activo' : 'Inactivo'}
                      </label>
                    </td>
                    <td><TablaPermisos id={p.id} /></td>
                    <td>
                      <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                        <button type="button" className="btn primary" style={{ height: 30 }}
                          disabled={ocupado} onClick={() => void guardarPerfil(p.id)}>Guardar</button>
                        <button type="button" className="btn ghost" style={{ height: 30 }}
                          disabled={ocupado || p.id === usuario.id}
                          onClick={() => void eliminarPerfil(p)}>Baja</button>
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
          {perfiles.length === 0 && <div className="empty">Sin perfiles registrados en public.perfiles.</div>}
        </div>
      </div>

      <div className="card">
        <h3>Formularios · tipos de incidencia</h3>
        <p style={{ fontSize: 12, color: 'var(--muted)', marginBottom: 10 }}>
          Estos valores son los que se muestran en el formulario de Nueva incidencia.
        </p>
        <div className="tbl-wrap">
          <table className="tbl">
            <thead><tr><th>Código</th><th>Descripción</th><th>Severidad</th><th></th></tr></thead>
            <tbody>
              {tipos.map((t, i) => (
                <tr key={t.codigo}>
                  <td>{t.codigo}</td>
                  <td><input className="field" style={{ width: 240, height: 30 }} value={t.descripcion}
                    onChange={(e) => setTipos((prev) => prev.map((x, k) => k === i ? { ...x, descripcion: e.target.value } : x))} /></td>
                  <td>
                    <div className="sev-cell">
                      <span className={'sev-badge sev-' + t.severidad}>
                        {SEVERIDADES.find((s) => s.value === t.severidad)?.label || t.severidad}
                      </span>
                      <select className="field" style={{ width: 130, height: 30 }} value={t.severidad}
                        onChange={(e) => {
                          const severidad = e.target.value as SeveridadIncidencia;
                          setTipos((prev) => prev.map((x, k) => k === i
                            ? { ...x, severidad, critica: severidad === 'critico' }
                            : x));
                        }}>
                        {SEVERIDADES.map((s) => <option key={s.value} value={s.value}>{s.label}</option>)}
                      </select>
                    </div>
                  </td>
                  <td>
                    <div style={{ display: 'flex', gap: 6 }}>
                      <button type="button" className="btn primary" style={{ height: 30 }}
                        disabled={ocupado} onClick={() => void guardarTipo(i)}>Guardar</button>
                      <button type="button" className="btn ghost" style={{ height: 30 }}
                        disabled={ocupado} onClick={() => void eliminarTipo(t.codigo)}>Eliminar</button>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        <form onSubmit={agregarTipo} style={{ marginTop: 12, display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'flex-end' }}>
          <label className="field" style={{ minWidth: 150 }}><span>Código</span>
            <input value={tipoNuevo.codigo} onChange={(e) => setTipoNuevo({ ...tipoNuevo, codigo: e.target.value })} /></label>
          <label className="field" style={{ minWidth: 220 }}><span>Descripción</span>
            <input value={tipoNuevo.descripcion} onChange={(e) => setTipoNuevo({ ...tipoNuevo, descripcion: e.target.value })} /></label>
          <label className="field" style={{ minWidth: 140 }}><span>Severidad</span>
            <select value={tipoNuevo.severidad}
              onChange={(e) => setTipoNuevo({ ...tipoNuevo, severidad: e.target.value as SeveridadIncidencia })}>
              {SEVERIDADES.map((s) => <option key={s.value} value={s.value}>{s.label}</option>)}
            </select></label>
          <button type="submit" className="btn primary" disabled={ocupado}><Icon name="i-plus" />Agregar</button>
        </form>
      </div>

      <div className="card" style={{ marginTop: 14 }}>
        <h3>Formularios · catálogos de cierre</h3>
        <p style={{ fontSize: 12, color: 'var(--muted)', marginBottom: 10 }}>
          Estas listas alimentan el cierre de incidencias en Bitácoras, la Ficha 360 y las incidencias activas.
          Puedes renombrar una opción editando el texto y saliendo del campo.
        </p>
        <div className="dash-two">
          <div>
            <b className="catalog-title">Áreas de escalamiento</b>
            <div className="catalog-list">
              {areas.map((a) => (
                <div key={a} className="catalog-row">
                  <input className="field" defaultValue={a} disabled={ocupado}
                    onBlur={(e) => void guardarOpcion('areas_escalamiento', e.target.value, a)}
                    onKeyDown={(e) => { if (e.key === 'Enter') (e.target as HTMLInputElement).blur(); }} />
                  <button type="button" className="btn ghost sm" disabled={ocupado}
                    onClick={() => void eliminarOpcion('areas_escalamiento', a)}>Quitar</button>
                </div>
              ))}
              {areas.length === 0 && <div className="empty">Sin áreas configuradas.</div>}
            </div>
            <div className="catalog-add">
              <input className="field" placeholder="Nueva área" value={nuevaArea} disabled={ocupado}
                onChange={(e) => setNuevaArea(e.target.value)}
                onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); void agregarOpcion('areas_escalamiento', nuevaArea); } }} />
              <button type="button" className="btn primary sm" disabled={ocupado || !nuevaArea.trim()}
                onClick={() => void agregarOpcion('areas_escalamiento', nuevaArea)}>Agregar</button>
            </div>
          </div>
          <div>
            <b className="catalog-title">Estatus final del escalamiento</b>
            <div className="catalog-list">
              {estatusFinales.map((v) => (
                <div key={v} className="catalog-row">
                  <input className="field" defaultValue={v} disabled={ocupado}
                    onBlur={(e) => void guardarOpcion('estatus_final', e.target.value, v)}
                    onKeyDown={(e) => { if (e.key === 'Enter') (e.target as HTMLInputElement).blur(); }} />
                  <button type="button" className="btn ghost sm" disabled={ocupado}
                    onClick={() => void eliminarOpcion('estatus_final', v)}>Quitar</button>
                </div>
              ))}
              {estatusFinales.length === 0 && <div className="empty">Sin estatus configurados.</div>}
            </div>
            <div className="catalog-add">
              <input className="field" placeholder="Nuevo estatus" value={nuevoEstatus} disabled={ocupado}
                onChange={(e) => setNuevoEstatus(e.target.value)}
                onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); void agregarOpcion('estatus_final', nuevoEstatus); } }} />
              <button type="button" className="btn primary sm" disabled={ocupado || !nuevoEstatus.trim()}
                onClick={() => void agregarOpcion('estatus_final', nuevoEstatus)}>Agregar</button>
            </div>
          </div>
        </div>
      </div>
    </>
  );
}
