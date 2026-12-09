'use client';

import { useCallback, useEffect, useMemo, useRef, useState, type ChangeEvent, type FormEvent } from 'react';
import { Icon } from './Icons';
import { DATOS_CAMBIADOS, dataService } from '@/lib/dataService';
import type { TablaUnidad } from '@/lib/dataService';
import type { DatosUnidad, Rol, Unidad } from '@/lib/types';

/** Acepta enlaces directos y convierte los enlaces de Google Drive en una imagen visible. */
function urlImagen(valor: string): string {
  const s = (valor || '').trim();
  if (!s) return '';
  const drive = s.match(/drive\.google\.com\/(?:file\/d\/|open\?id=|uc\?id=)([\w-]+)/);
  if (drive) return 'https://drive.google.com/thumbnail?id=' + drive[1] + '&sz=w1000';
  if (/^https?:\/\//i.test(s) || s.startsWith('data:')) return s;
  return s;
}

async function comprimir(file: File): Promise<string> {
  const img = new Image();
  const url = URL.createObjectURL(file);
  await new Promise<void>((res, rej) => {
    img.onload = () => res();
    img.onerror = () => rej(new Error('No se pudo leer la imagen.'));
    img.src = url;
  });
  const canvas = document.createElement('canvas');
  const escala = Math.min(1, 900 / Math.max(img.width, img.height));
  canvas.width = Math.round(img.width * escala);
  canvas.height = Math.round(img.height * escala);
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('No se pudo procesar la imagen.');
  ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
  URL.revokeObjectURL(url);
  let calidad = 0.78;
  let salida = canvas.toDataURL('image/jpeg', calidad);
  while (salida.length > 150 * 1024 && calidad > 0.35) {
    calidad -= 0.1;
    salida = canvas.toDataURL('image/jpeg', calidad);
  }
  return salida;
}

/** Tipo real de la unidad: usa T.P cuando existe y, si no, el prefijo del ECO. */
function tipoUnidad(u: Unidad): 'T' | 'R' {
  const t = (u.tipo || '').trim().toLowerCase();
  if (t.includes('remolq') || t === 'r') return 'R';
  if (t.includes('tract') || t === 't') return 'T';
  return /^R/i.test((u.id_eco || '').trim()) ? 'R' : 'T';
}

/** Estatus operativo: Inactiva agrupa pérdida total, corralón e inactiva. */
function esInactiva(u: Unidad) {
  const t = (u.estatus || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase();
  return t.includes('inactiv') || t.includes('perdida total') || t.includes('corralon');
}

function estadoVisible(u: Unidad): 'Activa' | 'Inactiva' {
  return esInactiva(u) ? 'Inactiva' : 'Activa';
}

function tablaDe(u: Unidad): TablaUnidad {
  return tipoUnidad(u) === 'R' ? 'Remolques' : 'Unidades';
}

function claveEco(valor: string) {
  return (valor || '').trim().toUpperCase();
}

type UnidadLista = Unidad & { origen: TablaUnidad };

type FormUnidad = DatosUnidad & { error: string; guardando: boolean };
type CampoUnidad = Exclude<keyof FormUnidad, 'error' | 'guardando'>;

function formVacio(tipo: string): FormUnidad {
  return {
    id_eco: '', proveedor: '', marca: '', modelo: '', n_serie: '', n_motor: '',
    placas: '', poliza: '', tipo, estatus: 'Activa', documentos: '',
    error: '', guardando: false
  };
}

export default function UnidadesView({ rol, usuario, puedeEditar = false, tipoFiltro = 'todas' }: {
  rol: Rol; usuario?: { email: string; id: string }; puedeEditar?: boolean;
  tipoFiltro?: 'todas' | 'T' | 'R';
}) {
  const [unidades, setUnidades] = useState<Unidad[]>([]);
  const [remolques, setRemolques] = useState<Unidad[]>([]);
  const [q, setQ] = useState('');
  const [estatus, setEstatus] = useState<'Todos' | 'Activa' | 'Inactiva'>('Todos');
  const [sel, setSel] = useState<UnidadLista | null>(null);
  const [msg, setMsg] = useState('');
  const [error, setError] = useState('');
  const [menu, setMenu] = useState(false);
  const [subiendo, setSubiendo] = useState(false);
  const [csvMsg, setCsvMsg] = useState('');
  const [modal, setModal] = useState<{ editando: boolean } | null>(null);
  const [form, setForm] = useState<FormUnidad>(() => formVacio('Tracto'));
  const menuRef = useRef<HTMLDivElement | null>(null);
  const archivoRef = useRef<HTMLInputElement | null>(null);

  const cargar = useCallback(async (vivo: () => boolean = () => true) => {
    const resultados = await Promise.allSettled([
      dataService.getUnidades(),
      dataService.getRemolques()
    ]);
    if (!vivo()) return;
    const errores: string[] = [];
    if (resultados[0].status === 'fulfilled') setUnidades(resultados[0].value);
    else errores.push(resultados[0].reason instanceof Error ? resultados[0].reason.message : String(resultados[0].reason));
    if (resultados[1].status === 'fulfilled') setRemolques(resultados[1].value);
    else errores.push(resultados[1].reason instanceof Error ? resultados[1].reason.message : String(resultados[1].reason));
    setError(errores.join(' · '));
  }, []);

  useEffect(() => {
    let vivo = true;
    void cargar(() => vivo);
    function actualizar() { void cargar(() => vivo); }
    window.addEventListener(DATOS_CAMBIADOS, actualizar);
    return () => {
      vivo = false;
      window.removeEventListener(DATOS_CAMBIADOS, actualizar);
    };
  }, [cargar]);

  useEffect(() => {
    if (!menu) return;
    function fuera(e: MouseEvent) {
      if (menuRef.current && !menuRef.current.contains(e.target as Node)) setMenu(false);
    }
    document.addEventListener('mousedown', fuera);
    return () => document.removeEventListener('mousedown', fuera);
  }, [menu]);

  /** Une tractos y remolques sin duplicar por ECO. */
  const todas = useMemo(() => {
    const mapa = new Map<string, UnidadLista>();
    unidades.forEach((u) => {
      const k = claveEco(u.id_eco) || 'U-' + u.id_eco;
      if (!mapa.has(k)) mapa.set(k, { ...u, origen: tablaDe(u) });
    });
    remolques.forEach((u) => {
      const k = claveEco(u.id_eco) || 'R-' + u.id_eco;
      const actual = mapa.get(k);
      if (!actual) mapa.set(k, { ...u, tipo: u.tipo || 'Remolque', origen: 'Remolques' });
      else mapa.set(k, { ...u, origen: 'Remolques', tipo: u.tipo || 'Remolque' });
    });
    return Array.from(mapa.values()).sort((a, b) =>
      (a.id_eco || '').localeCompare(b.id_eco || '', 'es', { numeric: true }));
  }, [unidades, remolques]);

  const filtradas = useMemo(() => todas.filter((u) => {
    const texto = q.trim().toLowerCase();
    const okTexto = !texto || [u.id_eco, u.placas, u.marca, u.modelo, u.proveedor, u.tipo]
      .some((v) => (v || '').toLowerCase().includes(texto));
    const okEstatus = estatus === 'Todos' || estadoVisible(u) === estatus;
    const okTipo = tipoFiltro === 'todas' || tipoUnidad(u) === tipoFiltro;
    return okTexto && okEstatus && okTipo;
  }), [todas, q, estatus, tipoFiltro]);

  const tractos = todas.filter((u) => tipoUnidad(u) === 'T').length;
  const totalRemolques = todas.filter((u) => tipoUnidad(u) === 'R').length;
  const inactivas = todas.filter(esInactiva).length;

  async function subir(e: ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file || !sel) return;
    try {
      const data = await comprimir(file);
      await dataService.guardarFotoUnidad(sel.id_eco, data, sel.origen);
      setSel({ ...sel, foto: data });
      const actualizar = (lista: Unidad[]) => lista.map((u) =>
        claveEco(u.id_eco) === claveEco(sel.id_eco) ? { ...u, foto: data } : u);
      if (sel.origen === 'Remolques') setRemolques(actualizar);
      else setUnidades(actualizar);
      setMsg('Foto guardada (comprimida a 150 KB o menos).');
    } catch (error) {
      setMsg(error instanceof Error ? error.message : 'No se pudo guardar la foto.');
    }
  }

  function campo(clave: CampoUnidad, valor: string) {
    setForm((f) => ({ ...f, [clave]: valor, error: '' }));
  }

  function abrirNueva() {
    setForm(formVacio(tipoFiltro === 'R' ? 'Remolque' : 'Tracto'));
    setModal({ editando: false });
    setMenu(false);
  }

  function abrirEdicion(u: Unidad) {
    setForm({
      id_eco: u.id_eco || '',
      proveedor: u.proveedor || '',
      marca: u.marca || '',
      modelo: u.modelo || '',
      n_serie: u.n_serie || '',
      n_motor: u.n_motor || '',
      placas: u.placas || '',
      poliza: u.poliza || '',
      tipo: u.tipo || (tipoUnidad(u) === 'R' ? 'Remolque' : 'Tracto'),
      estatus: u.estatus || 'Activa',
      documentos: u.documentos || '',
      error: '',
      guardando: false
    });
    setModal({ editando: true });
  }

  async function guardar(e: FormEvent) {
    e.preventDefault();
    if (!form.id_eco.trim()) {
      setForm((f) => ({ ...f, error: 'El ECO es obligatorio.' }));
      return;
    }
    setForm((f) => ({ ...f, error: '', guardando: true }));
    const tipoTexto = form.tipo.trim() || 'Tracto';
    const destino: TablaUnidad = /remolq/i.test(tipoTexto) || /^R[\s-]/i.test(form.id_eco.trim())
      ? 'Remolques'
      : 'Unidades';
    try {
      await dataService.guardarUnidad({
        id_eco: form.id_eco.trim(),
        proveedor: form.proveedor.trim(),
        marca: form.marca.trim(),
        modelo: form.modelo.trim(),
        n_serie: form.n_serie.trim(),
        n_motor: form.n_motor.trim(),
        placas: form.placas.trim(),
        poliza: form.poliza.trim(),
        tipo: tipoTexto,
        estatus: form.estatus.trim(),
        documentos: form.documentos.trim()
      }, destino);
      await cargar();
      setModal(null);
      setMsg(modal?.editando ? 'Unidad actualizada.' : 'Unidad agregada.');
    } catch (err) {
      setForm((f) => ({
        ...f,
        error: err instanceof Error ? err.message : 'No se pudo guardar la unidad.',
        guardando: false
      }));
    }
  }

  async function importarCSV(e: ChangeEvent<HTMLInputElement>) {
    const archivo = e.target.files?.[0];
    if (!archivo) return;
    setSubiendo(true);
    setCsvMsg('Leyendo ' + archivo.name + '…');
    const destino: TablaUnidad = tipoFiltro === 'R' ? 'Remolques' : 'Unidades';
    try {
      const texto = await archivo.text();
      const r = await dataService.importarCarga(destino, texto);
      await cargar();
      setCsvMsg(
        (r.insertados || 0) + ' nueva(s)' +
        ((r.actualizados || 0) > 0 ? ' · ' + r.actualizados + ' actualizada(s)' : '') +
        ((r.ignorados || 0) > 0 ? ' · ' + r.ignorados + ' sin cambios/omitida(s)' : '')
      );
    } catch (err) {
      setCsvMsg('No se pudo cargar: ' + (err instanceof Error ? err.message : String(err)));
    } finally {
      setSubiendo(false);
      setMenu(false);
      if (archivoRef.current) archivoRef.current.value = '';
    }
  }

  const etiquetaTipo = tipoFiltro === 'R' ? 'Remolques' : tipoFiltro === 'T' ? 'Tractos' : 'Unidades y remolques';

  return (
    <>
      <div className="kpis">
        <div className="kpi"><small>{etiquetaTipo}</small><b>{filtradas.length}</b>
          <small style={{ color: 'var(--muted)' }}>según los filtros activos</small></div>
        <div className="kpi"><small>Tractos</small><b>{tractos}</b>
          <small style={{ color: 'var(--muted)' }}>tabla Unidades</small></div>
        <div className="kpi"><small>Remolques</small><b>{totalRemolques}</b>
          <small style={{ color: 'var(--muted)' }}>tabla Remolques</small></div>
        <div className="kpi danger"><small>Inactivas</small><b>{inactivas}</b>
          <small style={{ color: 'var(--muted)' }}>inactiva, pérdida total y corralón</small></div>
      </div>

      {error && (
        <div className="demo-note" style={{ marginBottom: 12 }}>
          Diagnóstico · usuario: {usuario?.email || 'sin sesión'} · {error}
        </div>
      )}

      <div className="unidades-toolbar">
        <label className="field" style={{ flex: 1, minWidth: 220 }}>
          <Icon name="i-search" />
          <input placeholder="Buscar ECO, placas, marca o modelo" value={q} onChange={(e) => setQ(e.target.value)} />
        </label>
        {(['Todos', 'Activa', 'Inactiva'] as const).map((s) => (
          <span key={s} className={'chip' + (estatus === s ? ' on' : '')} style={{ cursor: 'pointer' }}
            onClick={() => setEstatus(s)}>{s}</span>
        ))}
        {puedeEditar && (
          <div ref={menuRef} style={{ position: 'relative' }}>
            <button type="button" className="btn primary" onClick={() => setMenu((v) => !v)} disabled={subiendo}>
              <Icon name="i-plus" />{subiendo ? 'Subiendo CSV…' : 'Nueva unidad'}
            </button>
            {menu && (
              <div role="menu" style={{
                position: 'absolute', right: 0, top: 'calc(100% + 6px)', zIndex: 40,
                background: 'var(--panel)', border: '1px solid var(--line)', borderRadius: 12,
                boxShadow: '0 12px 30px rgba(0,0,0,.18)', minWidth: 210, padding: 6,
                display: 'grid', gap: 4
              }}>
                <button type="button" className="btn ghost" style={{ justifyContent: 'flex-start' }}
                  onClick={abrirNueva}>
                  Crear manualmente
                </button>
                <button type="button" className="btn ghost" style={{ justifyContent: 'flex-start' }}
                  onClick={() => { setMenu(false); archivoRef.current?.click(); }}>
                  Subir CSV {tipoFiltro === 'R' ? 'de remolques' : 'de unidades'}
                </button>
              </div>
            )}
            <input ref={archivoRef} type="file" accept=".csv,text/csv"
              style={{ display: 'none' }} onChange={importarCSV} />
          </div>
        )}
      </div>

      {csvMsg && (
        <small style={{ display: 'block', marginBottom: 12, color: 'var(--muted)' }}>{csvMsg}</small>
      )}

      {!sel ? (
        <div className="tbl-wrap">
          <table className="tbl">
            <thead><tr><th>Foto</th><th>ID ECO</th><th>Proveedor</th><th>Marca</th><th>Modelo</th><th>Placas</th><th>T.P</th><th>Estatus</th><th>Documentos</th>{puedeEditar && <th></th>}</tr></thead>
            <tbody>{filtradas.map((u) => {
              const foto = urlImagen(u.foto);
              return (
                <tr key={u.id_eco} onClick={() => setSel(u)}>
                  <td>
                    {foto
                      ? <img src={foto} alt={'Foto de ' + u.id_eco}
                        style={{ width: 54, height: 38, objectFit: 'cover', borderRadius: 8 }} />
                      : '—'}
                  </td>
                  <td>{u.id_eco}</td><td>{u.proveedor}</td><td>{u.marca}</td><td>{u.modelo}</td>
                  <td>{u.placas}</td>
                  <td>{u.tipo || (tipoUnidad(u) === 'R' ? 'Remolque' : 'Tracto')}</td>
                  <td><span className={esInactiva(u) ? 'badge r' : 'badge g'}>{estadoVisible(u)}</span></td>
                  <td>
                    {u.documentos
                      ? <a href={u.documentos} target="_blank" rel="noreferrer" onClick={(e) => e.stopPropagation()}>Ver</a>
                      : '—'}
                  </td>
                  {puedeEditar && (
                    <td>
                      <button type="button" className="operator-card__action"
                        aria-label={'Editar ' + u.id_eco} title="Editar unidad"
                        onClick={(e) => { e.stopPropagation(); abrirEdicion(u); }}>
                        <Icon name="i-edit" />
                      </button>
                    </td>
                  )}
                </tr>
              );
            })}</tbody>
          </table>
          {filtradas.length === 0 && <div className="empty">Sin unidades con estos filtros.</div>}
        </div>
      ) : (
        <div className="card">
          <div style={{ display: 'flex', justifyContent: 'space-between', gap: 10, marginBottom: 12, flexWrap: 'wrap' }}>
            <div>
              <h3 style={{ fontSize: 18, color: 'var(--navy)' }}>Unidad {sel.id_eco}</h3>
              <p className="card-hint">{sel.origen === 'Remolques' ? 'Remolque' : 'Tracto'} · {estadoVisible(sel)}</p>
            </div>
            <div style={{ display: 'flex', gap: 8 }}>
              {puedeEditar && (
                <button className="btn ghost" onClick={() => abrirEdicion(sel)}>
                  <Icon name="i-edit" />Editar
                </button>
              )}
              <button className="btn ghost" onClick={() => { setSel(null); setMsg(''); }}>Volver a la lista</button>
            </div>
          </div>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit,minmax(200px,1fr))', gap: 10 }}>
            {([
              ['ID ECO', sel.id_eco], ['Proveedor', sel.proveedor], ['Marca', sel.marca], ['Modelo', sel.modelo],
              ['N° de serie', sel.n_serie], ['N° de motor', sel.n_motor], ['Placas', sel.placas],
              ['Póliza', sel.poliza], ['T.P', sel.tipo], ['Estatus', sel.estatus]
            ] as [string, string | undefined][]).map(([k, v]) => (
              <div key={k} className="kpi">
                <small>{k}</small>
                <b style={{ fontSize: 15, color: 'var(--navy)' }}>{v || '—'}</b>
              </div>
            ))}
          </div>
          <div style={{ marginTop: 14 }}>
            <h3>Documentos</h3>
            {sel.documentos
              ? <a className="btn ghost" href={sel.documentos} target="_blank" rel="noreferrer"><Icon name="i-share" />Abrir documentos</a>
              : <small style={{ color: 'var(--muted)' }}>Sin documentos registrados.</small>}
          </div>
          <div style={{ marginTop: 14 }}>
            <h3>Foto de la unidad</h3>
            {urlImagen(sel.foto) && (
              <a href={urlImagen(sel.foto)} target="_blank" rel="noreferrer">
                <img src={urlImagen(sel.foto)} alt={'Foto de ' + sel.id_eco}
                  style={{ maxWidth: 320, width: '100%', borderRadius: 'var(--r-md)', marginBottom: 10 }} />
              </a>
            )}
            {puedeEditar && (
              <label className="btn ghost"><Icon name="i-plus" />Cargar imagen
                <input type="file" accept="image/*" hidden onChange={subir} /></label>
            )}
            <small style={{ display: 'block', marginTop: 8, color: 'var(--muted)' }}>{msg}</small>
          </div>
        </div>
      )}

      {modal && (
        <div className="modal-overlay" onMouseDown={(e) => {
          if (e.target === e.currentTarget && !form.guardando) setModal(null);
        }}>
          <form className="modal-card" onSubmit={guardar}>
            <div className="modal-head">
              <div>
                <h3>{modal.editando ? 'Editar unidad' : 'Nueva unidad'}</h3>
                <p>{modal.editando ? 'Actualiza los datos de la unidad.' : 'Captura los datos de la unidad o sube un CSV.'}</p>
              </div>
              <button type="button" className="modal-close" aria-label="Cerrar" onClick={() => {
                if (!form.guardando) setModal(null);
              }}>×</button>
            </div>

            <div className="modal-grid">
              <div className="modal-field">
                <label htmlFor="uniEco">ID ECO</label>
                <input id="uniEco" required value={form.id_eco} readOnly={modal.editando}
                  onChange={(e) => campo('id_eco', e.target.value)} />
                {modal.editando && <small style={{ color: 'var(--muted)' }}>El ECO no se modifica al editar.</small>}
              </div>
              <div className="modal-field">
                <label htmlFor="uniTipo">T.P</label>
                <select id="uniTipo" value={/remolq/i.test(form.tipo) ? 'Remolque' : 'Tracto'}
                  onChange={(e) => campo('tipo', e.target.value)}>
                  <option value="Tracto">Tracto</option>
                  <option value="Remolque">Remolque</option>
                </select>
                <small style={{ color: 'var(--muted)' }}>
                  Se guarda en {/remolq/i.test(form.tipo) ? 'Remolques' : 'Unidades'}.
                </small>
              </div>
              <div className="modal-field">
                <label htmlFor="uniProveedor">Proveedor</label>
                <input id="uniProveedor" value={form.proveedor} onChange={(e) => campo('proveedor', e.target.value)} />
              </div>
              <div className="modal-field">
                <label htmlFor="uniEstatus">Estatus</label>
                <select id="uniEstatus" value={form.estatus} onChange={(e) => campo('estatus', e.target.value)}>
                  <option value="Activa">Activa</option>
                  <option value="Inactiva">Inactiva</option>
                  <option value="Pérdida total">Pérdida total</option>
                  <option value="Corralón">Corralón</option>
                </select>
              </div>
              <div className="modal-field">
                <label htmlFor="uniMarca">Marca</label>
                <input id="uniMarca" value={form.marca} onChange={(e) => campo('marca', e.target.value)} />
              </div>
              <div className="modal-field">
                <label htmlFor="uniModelo">Modelo</label>
                <input id="uniModelo" value={form.modelo} onChange={(e) => campo('modelo', e.target.value)} />
              </div>
              <div className="modal-field">
                <label htmlFor="uniSerie">N° de serie</label>
                <input id="uniSerie" value={form.n_serie} onChange={(e) => campo('n_serie', e.target.value)} />
              </div>
              <div className="modal-field">
                <label htmlFor="uniMotor">N° de motor</label>
                <input id="uniMotor" value={form.n_motor} onChange={(e) => campo('n_motor', e.target.value)} />
              </div>
              <div className="modal-field">
                <label htmlFor="uniPlacas">Placas</label>
                <input id="uniPlacas" value={form.placas} onChange={(e) => campo('placas', e.target.value)} />
              </div>
              <div className="modal-field">
                <label htmlFor="uniPoliza">Póliza</label>
                <input id="uniPoliza" value={form.poliza} onChange={(e) => campo('poliza', e.target.value)} />
              </div>
              <div className="modal-field modal-full">
                <label htmlFor="uniDocumentos">URL documentos</label>
                <input id="uniDocumentos" value={form.documentos} onChange={(e) => campo('documentos', e.target.value)} />
              </div>
              {form.error && <div className="modal-error">{form.error}</div>}
            </div>

            <div className="modal-actions">
              <button type="button" className="btn ghost" onClick={() => setModal(null)} disabled={form.guardando}>
                Cancelar
              </button>
              <button type="submit" className="btn primary" disabled={form.guardando}>
                {form.guardando ? 'Guardando...' : 'Guardar'}
              </button>
            </div>
          </form>
        </div>
      )}
    </>
  );
}
