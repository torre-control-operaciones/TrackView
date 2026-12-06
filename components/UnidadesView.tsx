'use client';

import { useEffect, useMemo, useState } from 'react';
import { Icon } from './Icons';
import { dataService } from '@/lib/dataService';
import type { Rol, Unidad } from '@/lib/types';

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

export default function UnidadesView({ rol, usuario, puedeEditar = false }: {
  rol: Rol; usuario?: { email: string; id: string }; puedeEditar?: boolean;
}) {
  const [unidades, setUnidades] = useState<Unidad[]>([]);
  const [q, setQ] = useState('');
  const [estatus, setEstatus] = useState('Todos');
  const [sel, setSel] = useState<Unidad | null>(null);
  const [msg, setMsg] = useState('');
  const [error, setError] = useState('');

  useEffect(() => {
    let vivo = true;
    dataService.getUnidades()
      .then((d) => { if (vivo) { setUnidades(d); setError(''); } })
      .catch((e) => { if (vivo) setError(e instanceof Error ? e.message : String(e)); });
    return () => { vivo = false; };
  }, []);

  const filtradas = useMemo(() => unidades.filter((u) => {
    const texto = q.trim().toLowerCase();
    const okTexto = !texto || [u.id_eco, u.placas, u.marca, u.modelo, u.proveedor].some((v) => (v || '').toLowerCase().includes(texto));
    const okEstatus = estatus === 'Todos' || u.estatus === estatus;
    return okTexto && okEstatus;
  }), [unidades, q, estatus]);

  const porVencer = unidades.filter((u) => u.ae === 'Por vencer').length;

  async function subir(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file || !sel) return;
    try {
      const data = await comprimir(file);
      await dataService.guardarFotoUnidad(sel.id_eco, data);
      setSel({ ...sel, foto: data });
      setUnidades((prev) => prev.map((u) => u.id_eco === sel.id_eco ? { ...u, foto: data } : u));
      setMsg('Foto guardada (comprimida a 150 KB o menos).');
    } catch (error) {
      setMsg(error instanceof Error ? error.message : 'No se pudo guardar la foto.');
    }
  }

  return (
    <>
      <div className="kpis">
        <div className="kpi"><small>Unidades registradas</small><b>{unidades.length}</b></div>
        <div className="kpi warn"><small>Pólizas/AE por vencer</small><b>{porVencer}</b></div>
        <div className="kpi"><small>En taller</small><b>{unidades.filter((u) => u.estatus === 'En taller').length}</b></div>
      </div>

      {(error || unidades.length === 0) && (
        <div className="demo-note" style={{ marginBottom: 12 }}>
          Diagnóstico · usuario: {usuario?.email || 'sin sesión'} · id: {usuario?.id || '—'} · unidades cargadas: {unidades.length}
          {error ? ` · error: ${error}` : ''}
        </div>
      )}

      <div style={{ display: 'flex', gap: 10, marginBottom: 14, flexWrap: 'wrap' }}>
        <label className="field" style={{ flex: 1, minWidth: 220 }}>
          <Icon name="i-search" />
          <input placeholder="Buscar ECO, placas, marca o modelo" value={q} onChange={(e) => setQ(e.target.value)} />
        </label>
        {['Todos', 'Activa', 'En taller'].map((s) => (
          <span key={s} className={'chip' + (estatus === s ? ' on' : '')} style={{ cursor: 'pointer' }} onClick={() => setEstatus(s)}>{s}</span>
        ))}
      </div>

      {!sel ? (
        <div className="tbl-wrap">
          <table className="tbl">
            <thead><tr><th>Foto</th><th>ID ECO</th><th>Proveedor</th><th>Marca</th><th>Modelo</th><th>Placas</th><th>Vigencia</th><th>A.E</th><th>Estatus</th></tr></thead>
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
                  <td>{u.placas}</td><td>{u.vigencia}</td>
                  <td>{u.ae === 'Por vencer' ? <span className="badge a">{u.ae}</span> : u.ae}</td>
                  <td><span className={u.estatus === 'Activa' ? 'badge g' : 'badge a'}>{u.estatus}</span></td>
                </tr>
              );
            })}</tbody>
          </table>
          {filtradas.length === 0 && <div className="empty">Sin unidades con estos filtros.</div>}
        </div>
      ) : (
        <div className="card">
          <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: 12 }}>
            <h3 style={{ fontSize: 18, color: 'var(--navy)' }}>Unidad {sel.id_eco}</h3>
            <button className="btn ghost" onClick={() => { setSel(null); setMsg(''); }}>Volver a la lista</button>
          </div>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit,minmax(200px,1fr))', gap: 10 }}>
            {([
              ['ID ECO', sel.id_eco], ['Proveedor', sel.proveedor], ['Marca', sel.marca], ['Modelo', sel.modelo],
              ['N° de serie', sel.n_serie], ['N° de motor', sel.n_motor], ['Placas', sel.placas],
              ['Póliza', sel.poliza], ['Vigencia', sel.vigencia], ['A.E', sel.ae],
              ['Servidor de GPS', sel.servidor_gps], ['Estatus', sel.estatus]
            ] as [string, string | undefined][]).map(([k, v]) => (
              <div key={k} className="kpi">
                <small>{k}</small>
                <b style={{ fontSize: 15, color: k === 'Vigencia' && sel.ae === 'Por vencer' ? 'var(--red)' : 'var(--navy)' }}>{v || '—'}</b>
              </div>
            ))}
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
    </>
  );
}
