'use client';

import { useCallback, useEffect, useMemo, useState, type FormEvent } from 'react';
import { PieChart } from './charts';
import { getSupabase } from '@/lib/auth';
import { DATOS_CAMBIADOS, dataService } from '@/lib/dataService';
import { fechaHoraRegistrada } from '@/lib/format';
import { AREAS_ESCALAMIENTO, ESTATUS_FINAL_VALORES } from '@/lib/types';
import { claveOperador, indexarOperadores, limpiarNombreOperador, resolverOperadorIncidencia } from '@/lib/vinculacion';
import type {
  Camara, Estadia, EventoVelocidad, Incidencia, Operador, Permisos,
  PrestamoMaterial, Rol, Seguimiento
} from '@/lib/types';

function normalizarTipo(tipo: string) {
  const t = (tipo || '').trim();
  return t || 'Sin tipo';
}

const TIPOS_CON_SINIESTRO = new Set(
  ['Percance', 'Volcadura', 'Cristalazo', 'Vandalismo'].map((t) => t.toLowerCase())
);

function requiereSiniestro(tipo: string) {
  return TIPOS_CON_SINIESTRO.has((tipo || '').trim().toLowerCase());
}

function fechaHoraMX(valor: string) {
  return fechaHoraRegistrada(valor);
}

function remolquesDe(i: Incidencia) {
  const rs = [i.remolque_1, i.remolque_2].map((r) => (r || '').trim()).filter(Boolean);
  return rs.length ? rs.join(', ') : 'Sin remolque';
}

export default function Ficha360View({ id, rol, coordinador, abrirFormInicial = false, permisos }: {
  id: string; rol: Rol; coordinador: string; abrirFormInicial?: boolean; permisos: Permisos;
}) {
  const [op, setOp] = useState<Operador | null>(null);
  const [incidencias, setIncidencias] = useState<Incidencia[]>([]);
  const [camaras, setCamaras] = useState<Camara[]>([]);
  const [velocidades, setVelocidades] = useState<EventoVelocidad[]>([]);
  const [estadias, setEstadias] = useState<Estadia[]>([]);
  const [prestamos, setPrestamos] = useState<PrestamoMaterial[]>([]);
  const [perfiles, setPerfiles] = useState<Record<string, string>>({});
  const [abrirForm, setAbrirForm] = useState(abrirFormInicial);
  const [cerrarId, setCerrarId] = useState('');
  const [siniestroId, setSiniestroId] = useState('');
  const [siniestroForm, setSiniestroForm] = useState({ no_siniestro: '', ajustador: '', guardando: false });
  const [estatusFinalEditId, setEstatusFinalEditId] = useState('');
  const [estatusFinalEdit, setEstatusFinalEdit] = useState('');
  const [guardandoEstatusFinal, setGuardandoEstatusFinal] = useState(false);
  const [areas, setAreas] = useState<string[]>([...AREAS_ESCALAMIENTO]);
  const [estatusFinales, setEstatusFinales] = useState<string[]>([...ESTATUS_FINAL_VALORES]);
  const [msg, setMsg] = useState('');
  const [form, setForm] = useState({
    canal: 'Llamada', contesto: true, version: '', paso: '1. Contacto inicial', cumple: true,
    validacion: 'coincide' as Seguimiento['validacion'], siguiente: '', responsable: '', limite: ''
  });
  const [cierre, setCierre] = useState({
    estatus: '', comentarios: '', area: '', estatusFinal: '',
    noSiniestro: '', ajustador: '', costo: 'Sin costo', guardando: false
  });

  useEffect(() => {
    Promise.all([
      dataService.getOpcionesCatalogo('areas_escalamiento'),
      dataService.getOpcionesCatalogo('estatus_final')
    ]).then(([a, e]) => {
      if (a.length) setAreas(a);
      if (e.length) setEstatusFinales(e);
    }).catch(() => { /* se conservan los valores por defecto */ });
  }, []);

  useEffect(() => { setAbrirForm(abrirFormInicial); }, [abrirFormInicial]);

  const cargar = useCallback(async (vivo: () => boolean = () => true) => {
    const [ops, incs, cams, vels, ests] = await Promise.all([
      dataService.getOperadores(),
      dataService.getIncidencias(),
      dataService.getCamaras().catch(() => [] as Camara[]),
      dataService.getVelocidades().catch(() => [] as EventoVelocidad[]),
      dataService.getEstadias().catch(() => [] as Estadia[])
    ]);
    let mapaPerfiles: Record<string, string> = {};
    const sb = getSupabase();
    if (sb) {
      const { data } = await sb.from('perfiles').select('id,nombre');
      (data || []).forEach((p: { id: string; nombre: string }) => {
        if (p?.id) mapaPerfiles[p.id] = p.nombre || p.id;
      });
    }
    if (!vivo()) return;
    const indice = indexarOperadores(ops);
    const elegido = ops.find((o) => o.id === id)
      || ops.find((o) => claveOperador(o.id) === claveOperador(id))
      || ops[0] || null;
    setOp(elegido);
    setIncidencias(elegido
      ? incs.filter((i) => resolverOperadorIncidencia(i, indice)?.id === elegido.id)
      : []);
    setCamaras(cams);
    setVelocidades(vels);
    setEstadias(ests);
    setPerfiles(mapaPerfiles);

    if (elegido) {
      const pres = await dataService.getPrestamos(elegido.id).catch(() => [] as PrestamoMaterial[]);
      if (!vivo()) return;
      setPrestamos(pres);
    } else {
      setPrestamos([]);
    }
  }, [id]);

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

  // Scorecard: datos del mes en curso.
  const score = useMemo(() => {
    const ahora = new Date();
    const desde = new Date(ahora.getFullYear(), ahora.getMonth(), 1).getTime();
    const rec = incidencias.filter((i) => new Date(i.fecha).getTime() >= desde);
    const conteo = new Map<string, number>();
    rec.forEach((i) => {
      const tipo = normalizarTipo(i.tipo);
      conteo.set(tipo, (conteo.get(tipo) || 0) + 1);
    });
    const pie = [...conteo.entries()]
      .map(([label, value]) => ({ label, value }))
      .sort((a, b) => b.value - a.value || a.label.localeCompare(b.label));
    return { total90: rec.length, pie };
  }, [incidencias]);

  const pie = score.pie;

  // Indicadores de los 90 días que terminan al cierre del mes pasado.
  const indicadores = useMemo(() => {
    const ahora = new Date();
    const inicio = new Date(ahora.getFullYear(), ahora.getMonth() - 3, 1).getTime();
    const fin = new Date(ahora.getFullYear(), ahora.getMonth(), 1).getTime();
    const enRango = (fecha?: string) => {
      if (!fecha) return false;
      const t = new Date(fecha).getTime();
      return Number.isFinite(t) && t >= inicio && t < fin;
    };
    const mismaUnidad = (unidad: string) => Boolean(op?.unidad) && (unidad || '').trim() === op?.unidad;
    const mismoOperador = (nombre: string) => Boolean(op?.nombre)
      && claveOperador(nombre || '') === claveOperador(op?.nombre || '');
    return {
      camaras: camaras.filter((c) => mismaUnidad(c.id_eco) || mismoOperador(c.operador)).length,
      velocidad: velocidades.filter((e) => enRango(e.fecha) && (mismaUnidad(e.unidad) || mismoOperador(e.operador))).length,
      estadias: estadias.filter((e) => enRango(e.fecha) && (mismaUnidad(e.unidad) || mismoOperador(e.operador))).length,
      incidencias: incidencias.filter((i) => enRango(i.fecha)).length
    };
  }, [camaras, velocidades, estadias, incidencias, op]);

  const incidenciasRecientes = useMemo(() => (
    [...incidencias].sort((a, b) => new Date(b.fecha).getTime() - new Date(a.fecha).getTime())
  ), [incidencias]);

  if (!op) return <div className="empty">Cargando ficha del operador…</div>;

  async function guardar(e: FormEvent) {
    e.preventDefault();
    if (!form.version.trim()) { setMsg('La versión del operador es obligatoria.'); return; }
    const abierta = incidencias.find((i) => i.estatus === 'abierta');
    if (!abierta) { setMsg('No hay incidencia abierta para asociar el seguimiento.'); return; }
    try {
      await dataService.guardarSeguimiento({
        id_incidencia: abierta.id,
        fecha_hora: new Date().toISOString(),
        coordinador,
        canal: form.canal,
        contesto: form.contesto,
        version_operador: form.version,
        paso_protocolo: form.paso,
        cumple: form.cumple,
        validacion: form.validacion,
        siguiente_paso: form.siguiente,
        responsable: form.responsable,
        fecha_limite: form.limite ? new Date(form.limite).toISOString() : new Date().toISOString()
      });
      await cargar();
      setAbrirForm(false);
      setForm((f) => ({ ...f, version: '', siguiente: '', responsable: '', limite: '' }));
      setMsg('Seguimiento agregado. Los registros no se editan ni se borran.');
    } catch (error) {
      setMsg(error instanceof Error ? error.message : 'No se pudo guardar.');
    }
  }

  function iniciarCierre(inc: Incidencia) {
    setCerrarId(inc.id);
    setCierre({
      estatus: '',
      comentarios: '',
      area: inc.area_escalamiento || '',
      estatusFinal: inc.estatus_final || '',
      noSiniestro: inc.no_siniestro || '',
      ajustador: inc.ajustador || '',
      costo: inc.genera_costo || 'Sin costo',
      guardando: false
    });
    setMsg('');
  }

  async function cerrar() {
    const inc = incidencias.find((i) => i.id === cerrarId);
    if (!inc) return;
    const conSiniestro = requiereSiniestro(inc.tipo);

    if (conSiniestro) {
      if (!cierre.noSiniestro.trim() || !cierre.ajustador.trim()) {
        setMsg('Para cerrar captura el No. de Siniestro, el Ajustador y el tipo de costo.');
        return;
      }
    } else {
      if (!cierre.estatus.trim() || !cierre.comentarios.trim()) {
        setMsg('Para cerrar captura el estatus final y los comentarios adicionales.');
        return;
      }
      if (cierre.area && !cierre.estatusFinal) {
        setMsg('Selecciona el estatus final del escalamiento.');
        return;
      }
    }

    setCierre((c) => ({ ...c, guardando: true }));
    try {
      if (conSiniestro) {
        await dataService.cerrarIncidencia(cerrarId, '', '', '', {
          no_siniestro: cierre.noSiniestro.trim(),
          ajustador: cierre.ajustador.trim(),
          genera_costo: cierre.costo || 'Sin costo'
        });
      } else {
        await dataService.cerrarIncidencia(
          cerrarId,
          cierre.estatus.trim(),
          cierre.comentarios.trim(),
          '',
          {
            area_escalamiento: cierre.area || undefined,
            estatus_final: cierre.area ? cierre.estatusFinal || undefined : undefined
          }
        );
      }
      await cargar();
      setCerrarId('');
      setCierre({
        estatus: '', comentarios: '', area: '', estatusFinal: '',
        noSiniestro: '', ajustador: '', costo: 'Sin costo', guardando: false
      });
      setMsg(conSiniestro
        ? 'Incidencia cerrada con los datos del siniestro.'
        : 'Incidencia cerrada con estatus final y escalamiento.');
    } catch (error) {
      setCierre((c) => ({ ...c, guardando: false }));
      setMsg(error instanceof Error ? error.message : 'No se pudo cerrar la incidencia.');
    }
  }

  async function guardarSiniestro(inc: Incidencia) {
    const faltanSiniestro = !(inc.no_siniestro || '').trim();
    const faltaAjustador = !(inc.ajustador || '').trim();
    if (faltanSiniestro && !siniestroForm.no_siniestro.trim()) {
      setMsg('Captura el No. de Siniestro.');
      return;
    }
    if (faltaAjustador && !siniestroForm.ajustador.trim()) {
      setMsg('Captura el Ajustador.');
      return;
    }
    setSiniestroForm((f) => ({ ...f, guardando: true }));
    try {
      await dataService.actualizarSiniestroIncidencia(inc.id, {
        no_siniestro: faltanSiniestro ? siniestroForm.no_siniestro.trim() : undefined,
        ajustador: faltaAjustador ? siniestroForm.ajustador.trim() : undefined
      });
      await cargar();
      setSiniestroId('');
      setSiniestroForm({ no_siniestro: '', ajustador: '', guardando: false });
      setMsg('Datos de siniestro actualizados.');
    } catch (error) {
      setSiniestroForm((f) => ({ ...f, guardando: false }));
      setMsg(error instanceof Error ? error.message : 'No se pudieron guardar los datos del siniestro.');
    }
  }

  async function guardarEstatusFinalEscalamiento(id: string) {
    if (!estatusFinalEdit) {
      setMsg('Selecciona el estatus final.');
      return;
    }
    setGuardandoEstatusFinal(true);
    setMsg('');
    try {
      await dataService.actualizarEstatusFinalEscalamiento(id, estatusFinalEdit);
      await cargar();
      setEstatusFinalEditId('');
      setMsg('Estatus final actualizado.');
    } catch (error) {
      setMsg(error instanceof Error ? error.message : 'No se pudo actualizar el estatus final.');
    } finally {
      setGuardandoEstatusFinal(false);
    }
  }

  return (
    <>
      <div className="card" style={{ marginBottom: 14 }}>
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(320px, 1fr))', gap: 16, alignItems: 'start' }}>
          <div style={{ minWidth: 0 }}>
            <div style={{ display: 'flex', gap: 12, flexWrap: 'wrap', alignItems: 'center' }}>
              <div style={{ flex: 1, minWidth: 220 }}>
                <h3 style={{ fontSize: 18, color: 'var(--navy)' }}>
                  {limpiarNombreOperador(op.nombre) || op.nombre}
                </h3>
                <div style={{ fontSize: 12, color: 'var(--muted)' }}>ID {op.id}</div>
              </div>
            </div>
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit,minmax(150px,1fr))', gap: 10, marginTop: 14 }}>
              <div className="kpi"><small>Teléfono</small><b style={{ fontSize: 16 }}>{op.telefono || '—'}</b></div>
              <div className="kpi"><small>Contacto de emergencia</small><b style={{ fontSize: 16 }}>{op.contacto || '—'}</b></div>
              <div className="kpi"><small>Parentesco</small><b style={{ fontSize: 16 }}>{op.parentesco || '—'}</b></div>
            </div>
            {op.extras && op.extras.length > 0 && (
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit,minmax(150px,1fr))', gap: 10, marginTop: 10 }}>
                {op.extras.map(({ campo, valor }) => (
                  <div key={campo} className="kpi">
                    <small>{campo}</small>
                    <b style={{ fontSize: 16 }}>{valor || '—'}</b>
                  </div>
                ))}
              </div>
            )}
          </div>

          <div style={{ minWidth: 0 }}>
            <h3 style={{ marginBottom: 4 }}>Scorecard de 30 días</h3>
            <small style={{ color: 'var(--muted)' }}>Mostrando datos del mes en curso.</small>
            <PieChart items={pie} titulo="Scorecard de 30 días" />
          </div>
        </div>
      </div>

      {abrirForm && permisos.puede_editar && (
        <form className="card" style={{ marginBottom: 14 }} onSubmit={guardar}>
          <h3>Nuevo seguimiento (solo se agrega)</h3>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit,minmax(180px,1fr))', gap: 10 }}>
            <label className="field"><select value={form.canal} onChange={(e) => setForm({ ...form, canal: e.target.value })}>
              <option>Llamada</option><option>Whatsapp</option></select></label>
            <label className="field"><input type="checkbox" checked={form.contesto}
              onChange={(e) => setForm({ ...form, contesto: e.target.checked })} /> ¿Contestó?</label>
            <label className="field"><input value={form.paso} onChange={(e) => setForm({ ...form, paso: e.target.value })} /></label>
            <label className="field"><input type="checkbox" checked={form.cumple}
              onChange={(e) => setForm({ ...form, cumple: e.target.checked })} /> ¿Cumple protocolo?</label>
            <label className="field"><select value={form.validacion}
              onChange={(e) => setForm({ ...form, validacion: e.target.value as Seguimiento['validacion'] })}>
              <option value="coincide">Coincide</option>
              <option value="no_coincide">No coincide</option>
              <option value="no_verificable">No verificable</option></select></label>
            <label className="field"><input type="date" value={form.limite}
              onChange={(e) => setForm({ ...form, limite: e.target.value })} /></label>
            <label className="field" style={{ gridColumn: '1/-1' }}><input placeholder="Versión textual del operador"
              value={form.version} onChange={(e) => setForm({ ...form, version: e.target.value })} /></label>
            <label className="field" style={{ gridColumn: '1/-1' }}><input placeholder="Siguiente paso y responsable"
              value={form.siguiente} onChange={(e) => setForm({ ...form, siguiente: e.target.value })} /></label>
          </div>
          <div style={{ marginTop: 10, display: 'flex', gap: 10, alignItems: 'center' }}>
            <button className="btn primary" type="submit">Guardar seguimiento</button>
            <small style={{ color: 'var(--muted)' }}>{msg}</small>
          </div>
        </form>
      )}

      <div className="card" style={{ marginBottom: 14 }}>
        <h3>Indicadores de los últimos 90 días</h3>
        <small style={{ color: 'var(--muted)' }}>
          Del mes pasado hacia atrás (tres meses completos).
        </small>
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit,minmax(150px,1fr))', gap: 10, marginTop: 12 }}>
          <div className="kpi"><small>Cámaras</small><b>{indicadores.camaras}</b></div>
          <div className="kpi"><small>Velocidad</small><b>{indicadores.velocidad}</b></div>
          <div className="kpi"><small>Estadías</small><b>{indicadores.estadias}</b></div>
          <div className="kpi"><small>Incidencias</small><b>{indicadores.incidencias}</b></div>
        </div>
      </div>

      <div className="card" style={{ marginBottom: 14 }}>
        <h3>Préstamo de material</h3>
        {prestamos.length > 0 ? (
          <div className="tbl-wrap"><table className="tbl">
            <thead><tr>
              <th>Operador</th><th>No. Empleado</th><th>Fecha del préstamo</th>
              <th>Condiciones del préstamo</th><th>Fecha de entrega</th>
              <th>Condiciones de la entrega</th><th>Estatus</th><th>Comentario</th>
            </tr></thead>
            <tbody>
              {prestamos.map((p) => (
                <tr key={p.id}>
                  <td>{p.operador || '—'}</td>
                  <td>{p.no_empleado || '—'}</td>
                  <td>{p.fecha_prestamo || '—'}</td>
                  <td>{p.condiciones_prestamo || '—'}</td>
                  <td>{p.fecha_entrega || '—'}</td>
                  <td>{p.condiciones_entrega || '—'}</td>
                  <td><span className={p.estatus === 'Entregado' ? 'badge g' : p.estatus === 'Reposicion' ? 'badge r' : 'badge a'}>{p.estatus}</span></td>
                  <td>{p.comentario || '—'}</td>
                </tr>
              ))}
            </tbody>
          </table></div>
        ) : (
          <div className="empty">Sin préstamos registrados para este operador.</div>
        )}
      </div>

      <div className="card">
        <h3>Bitácora y línea de tiempo (más reciente arriba)</h3>
        {incidenciasRecientes.length === 0 && <div className="empty">Sin incidencias registradas.</div>}
        <div style={{ display: 'grid', gap: 10 }}>
          {incidenciasRecientes.map((inc) => {
            const usuarioCaptura = (inc.creado_por && perfiles[inc.creado_por]) || inc.quien_detecta || '—';
            const faltaSiniestro = !(inc.no_siniestro || '').trim();
            const faltaAjustador = !(inc.ajustador || '').trim();
            const faltanDatosSiniestro = requiereSiniestro(inc.tipo) && (faltaSiniestro || faltaAjustador);
            const escalada = Boolean(inc.area_escalamiento)
              && Number.isFinite(Date.parse(inc.escalada_en || ''));
            return (
              <div key={inc.id} style={{ borderLeft: '3px solid var(--accent)', paddingLeft: 12, paddingBottom: 2 }}>
                <div style={{ fontSize: 12, color: 'var(--muted)', marginBottom: 4 }}>
                  {fechaHoraMX(inc.fecha)}
                </div>
                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit,minmax(180px,1fr))', gap: '4px 14px', fontSize: 13 }}>
                  <div><small style={{ color: 'var(--muted)' }}>Usuario que captura: </small><b>{usuarioCaptura}</b></div>
                  <div><small style={{ color: 'var(--muted)' }}>Tipo de incidencia: </small><b>{inc.tipo || '—'}</b></div>
                  <div><small style={{ color: 'var(--muted)' }}>Tracto: </small><b>{inc.unidad || '—'}</b></div>
                  <div><small style={{ color: 'var(--muted)' }}>Remolques: </small><b>{remolquesDe(inc)}</b></div>
                </div>
                <div style={{ marginTop: 4, fontSize: 13 }}>
                  <small style={{ color: 'var(--muted)' }}>Comentarios: </small>
                  <span>{(inc.comentarios || '').trim() || '—'}</span>
                </div>

                {escalada && (
                  <div style={{ marginTop: 8, display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center' }}>
                    <span className="area-chip">Escalada a {inc.area_escalamiento}</span>
                    <span className="state-chip done">Estatus final: {inc.estatus_final || 'Pendiente'}</span>
                    {permisos.puede_editar && (
                      <button className="btn ghost sm" type="button" onClick={() => {
                        setEstatusFinalEditId(estatusFinalEditId === inc.id ? '' : inc.id);
                        setEstatusFinalEdit(inc.estatus_final || '');
                        setMsg('');
                      }}>
                        Estatus final
                      </button>
                    )}
                  </div>
                )}

                {escalada && permisos.puede_editar && estatusFinalEditId === inc.id && (
                  <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center', marginTop: 8 }}>
                    <label className="field close-field" style={{ minWidth: 220 }}>
                      <span>Estatus final</span>
                      <select value={estatusFinalEdit} disabled={guardandoEstatusFinal}
                        onChange={(e) => setEstatusFinalEdit(e.target.value)}>
                        <option value="">Selecciona un estatus</option>
                        {estatusFinales.map((e) => <option key={e} value={e}>{e}</option>)}
                      </select>
                    </label>
                    <button className="btn primary sm" type="button" disabled={guardandoEstatusFinal}
                      onClick={() => void guardarEstatusFinalEscalamiento(inc.id)}>
                      {guardandoEstatusFinal ? 'Guardando…' : 'Guardar'}
                    </button>
                    <button className="btn ghost sm" type="button" disabled={guardandoEstatusFinal}
                      onClick={() => setEstatusFinalEditId('')}>Cancelar</button>
                  </div>
                )}

                {(inc.estatus === 'abierta' || faltanDatosSiniestro) && permisos.puede_editar && (
                  <div style={{ marginTop: 8, display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center' }}>
                    {inc.estatus === 'abierta' && (
                      <button className="btn ghost" type="button" onClick={() => iniciarCierre(inc)}>
                        Cerrar incidencia
                      </button>
                    )}
                    {faltanDatosSiniestro && (
                      <button className="btn ghost" type="button" onClick={() => {
                        setSiniestroId(inc.id);
                        setSiniestroForm({ no_siniestro: '', ajustador: '', guardando: false });
                      }}>
                        Completar siniestro
                      </button>
                    )}
                  </div>
                )}

                {inc.estatus === 'abierta' && cerrarId === inc.id && (
                  <div style={{ display: 'grid', gap: 8, marginTop: 8, maxWidth: 520 }}>
                    {requiereSiniestro(inc.tipo) ? (
                      <>
                        <label className="field close-field">
                          <span>No. de Siniestro</span>
                          <input value={cierre.noSiniestro} disabled={cierre.guardando}
                            onChange={(e) => setCierre({ ...cierre, noSiniestro: e.target.value })} />
                        </label>
                        <label className="field close-field">
                          <span>Ajustador</span>
                          <input value={cierre.ajustador} disabled={cierre.guardando}
                            onChange={(e) => setCierre({ ...cierre, ajustador: e.target.value })} />
                        </label>
                        <label className="field close-field">
                          <span>Generó costo</span>
                          <select value={cierre.costo} disabled={cierre.guardando}
                            onChange={(e) => setCierre({ ...cierre, costo: e.target.value })}>
                            <option value="Sin costo">Sin costo</option>
                            <option value="Con costo">Con costo</option>
                          </select>
                        </label>
                      </>
                    ) : (
                      <>
                        <label className="field close-field">
                          <span>Estatus final</span>
                          <input value={cierre.estatus} disabled={cierre.guardando}
                            onChange={(e) => setCierre({ ...cierre, estatus: e.target.value })} />
                        </label>
                        <label className="field close-field">
                          <span>Comentarios adicionales</span>
                          <input value={cierre.comentarios} disabled={cierre.guardando}
                            onChange={(e) => setCierre({ ...cierre, comentarios: e.target.value })} />
                        </label>
                        <label className="field close-field">
                          <span>Área de escalamiento</span>
                          <select value={cierre.area} disabled={cierre.guardando}
                            onChange={(e) => setCierre({ ...cierre, area: e.target.value, estatusFinal: '' })}>
                            <option value="">Sin escalamiento</option>
                            {areas.map((a) => <option key={a} value={a}>{a}</option>)}
                          </select>
                        </label>
                        {cierre.area && (
                          <label className="field close-field">
                            <span>Estatus final del escalamiento</span>
                            <select value={cierre.estatusFinal} disabled={cierre.guardando}
                              onChange={(e) => setCierre({ ...cierre, estatusFinal: e.target.value })}>
                              <option value="">Selecciona un estatus</option>
                              {estatusFinales.map((e) => <option key={e} value={e}>{e}</option>)}
                            </select>
                            <small>Se habilita porque la incidencia se transfiere a {cierre.area}.</small>
                          </label>
                        )}
                      </>
                    )}
                    <div style={{ display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap' }}>
                      <button className="btn primary" type="button" onClick={cerrar} disabled={cierre.guardando}>
                        {cierre.guardando ? 'Guardando...' : 'Confirmar cierre'}
                      </button>
                      <button className="btn ghost" type="button" disabled={cierre.guardando}
                        onClick={() => setCerrarId('')}>Cancelar</button>
                      <small style={{ color: 'var(--muted)' }}>{msg}</small>
                    </div>
                  </div>
                )}

                {faltanDatosSiniestro && siniestroId === inc.id && (
                  <div style={{ display: 'grid', gap: 8, marginTop: 8, maxWidth: 520 }}>
                    {faltaSiniestro && (
                      <label className="field">
                        <span style={{ color: 'var(--muted)', fontSize: 12 }}>No. de Siniestro</span>
                        <input value={siniestroForm.no_siniestro} placeholder="No. de Siniestro"
                          onChange={(e) => setSiniestroForm({ ...siniestroForm, no_siniestro: e.target.value })} />
                      </label>
                    )}
                    {faltaAjustador && (
                      <label className="field">
                        <span style={{ color: 'var(--muted)', fontSize: 12 }}>Ajustador</span>
                        <input value={siniestroForm.ajustador} placeholder="Ajustador"
                          onChange={(e) => setSiniestroForm({ ...siniestroForm, ajustador: e.target.value })} />
                      </label>
                    )}
                    <div style={{ display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap' }}>
                      <button className="btn primary" type="button" disabled={siniestroForm.guardando}
                        onClick={() => void guardarSiniestro(inc)}>
                        {siniestroForm.guardando ? 'Guardando...' : 'Guardar datos'}
                      </button>
                      <button className="btn ghost" type="button" onClick={() => setSiniestroId('')}>Cancelar</button>
                      <small style={{ color: 'var(--muted)' }}>{msg}</small>
                    </div>
                  </div>
                )}
              </div>
            );
          })}
        </div>
      </div>
    </>
  );
}
