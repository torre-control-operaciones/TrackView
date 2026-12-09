'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import { DATOS_CAMBIADOS, dataService } from '@/lib/dataService';
import { AREAS_ESCALAMIENTO, ESTATUS_FINAL_VALORES } from '@/lib/types';
import type { Incidencia } from '@/lib/types';

type Grupo = { clave: string; tipo: string; incidencias: Incidencia[] };

type Cierre = {
  estatus: string;
  comentarios: string;
  area: string;
  estatusFinal: string;
  noSiniestro: string;
  ajustador: string;
  costo: string;
  guardando: boolean;
  error: string;
};

const CIERRE_VACIO: Cierre = {
  estatus: '', comentarios: '', area: '', estatusFinal: '',
  noSiniestro: '', ajustador: '', costo: 'Sin costo', guardando: false, error: ''
};

const TIPOS_CON_SINIESTRO = new Set(
  ['Percance', 'Cristalazo', 'Volcadura', 'Vandalismo'].map((t) => normalizarTipo(t))
);

function normalizarTipo(tipo: string) {
  return (tipo || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .trim()
    .replace(/\s+/g, ' ');
}

function requiereSiniestro(tipo: string) {
  return TIPOS_CON_SINIESTRO.has(normalizarTipo(tipo));
}

function tipoVisible(tipo: string) {
  return (tipo || '').trim() || 'Sin tipo';
}

function tonoTipo(tipo: string) {
  const t = normalizarTipo(tipo);
  if (/robo|volcadura|percance/.test(t)) return 'critical';
  if (/cristalazo|vandalismo|siniestro/.test(t)) return 'high';
  return 'normal';
}

function fechaCorta(valor: string) {
  const d = new Date(valor);
  if (Number.isNaN(d.getTime())) return (valor || '').slice(0, 10);
  return d.toLocaleDateString('es-MX', { day: '2-digit', month: '2-digit', year: 'numeric' });
}

/**
 * Incidencias sin cerrar agrupadas por tipo. Al abrir un tipo se listan todas
 * sus incidencias y se usa el mismo cierre de la Ficha 360, con campos según el
 * tipo y el área de escalamiento elegida.
 */
export default function IncidenciasActivas({ puedeEditar }: { puedeEditar: boolean }) {
  const [incidencias, setIncidencias] = useState<Incidencia[]>([]);
  const [error, setError] = useState('');
  const [sel, setSel] = useState<Grupo | null>(null);
  const [incSel, setIncSel] = useState('');
  const [cierre, setCierre] = useState<Cierre>(CIERRE_VACIO);
  const [areas, setAreas] = useState<string[]>([...AREAS_ESCALAMIENTO]);
  const [estatusFinales, setEstatusFinales] = useState<string[]>([...ESTATUS_FINAL_VALORES]);

  const cargar = useCallback(async (vivo: () => boolean = () => true) => {
    try {
      const incs = await dataService.getIncidencias();
      if (!vivo()) return;
      setIncidencias(incs);
      setError('');
    } catch (err) {
      if (vivo()) setError(err instanceof Error ? err.message : String(err));
    }
  }, []);

  useEffect(() => {
    let vivo = true;
    void cargar(() => vivo);
    Promise.all([
      dataService.getOpcionesCatalogo('areas_escalamiento'),
      dataService.getOpcionesCatalogo('estatus_final')
    ]).then(([a, e]) => {
      if (!vivo) return;
      if (a.length) setAreas(a);
      if (e.length) setEstatusFinales(e);
    }).catch(() => { /* se conservan los valores por defecto */ });
    function actualizar() { void cargar(() => vivo); }
    window.addEventListener(DATOS_CAMBIADOS, actualizar);
    return () => {
      vivo = false;
      window.removeEventListener(DATOS_CAMBIADOS, actualizar);
    };
  }, [cargar]);

  const grupos = useMemo(() => {
    const mapa = new Map<string, Grupo>();
    incidencias
      .filter((i) => i.estatus !== 'cerrada' && i.estatus !== 'cancelada')
      .forEach((inc) => {
        const clave = normalizarTipo(inc.tipo) || 'sin tipo';
        const actual = mapa.get(clave);
        if (actual) actual.incidencias.push(inc);
        else mapa.set(clave, { clave, tipo: tipoVisible(inc.tipo), incidencias: [inc] });
      });
    return [...mapa.values()].sort((a, b) =>
      b.incidencias.length - a.incidencias.length
      || a.tipo.localeCompare(b.tipo));
  }, [incidencias]);

  const total = grupos.reduce((s, g) => s + g.incidencias.length, 0);
  const tipoSel = sel?.tipo || '';
  const conSiniestro = requiereSiniestro(tipoSel);

  function abrir(grupo: Grupo) {
    setSel(grupo);
    setIncSel(grupo.incidencias[0]?.id || '');
    setCierre(CIERRE_VACIO);
  }

  function cerrarModal() {
    if (cierre.guardando) return;
    setSel(null);
    setIncSel('');
    setCierre(CIERRE_VACIO);
  }

  async function confirmar() {
    if (!sel || !incSel) return;

    if (conSiniestro) {
      if (!cierre.noSiniestro.trim() || !cierre.ajustador.trim()) {
        setCierre((c) => ({ ...c, error: 'Captura el número de siniestro y el ajustador.' }));
        return;
      }
    } else if (!cierre.estatus.trim() || !cierre.comentarios.trim()) {
      setCierre((c) => ({ ...c, error: 'Captura el estatus final y los comentarios adicionales.' }));
      return;
    }
    if (!conSiniestro && cierre.area && !cierre.estatusFinal) {
      setCierre((c) => ({ ...c, error: 'Selecciona el estatus final del escalamiento.' }));
      return;
    }

    setCierre((c) => ({ ...c, error: '', guardando: true }));
    try {
      if (conSiniestro) {
        await dataService.cerrarIncidencia(incSel, '', '', '', {
          no_siniestro: cierre.noSiniestro.trim(),
          ajustador: cierre.ajustador.trim(),
          genera_costo: cierre.costo || 'Sin costo'
        });
      } else {
        await dataService.cerrarIncidencia(
          incSel,
          cierre.estatus.trim(),
          cierre.comentarios.trim(),
          cierre.area,
          {
            area_escalamiento: cierre.area || undefined,
            estatus_final: cierre.area ? cierre.estatusFinal || undefined : undefined
          }
        );
      }
      setSel(null);
      setIncSel('');
      setCierre(CIERRE_VACIO);
      await cargar();
    } catch (err) {
      setCierre((c) => ({
        ...c,
        guardando: false,
        error: err instanceof Error ? err.message : 'No se pudo cerrar la incidencia.'
      }));
    }
  }

  return (
    <>
      <div className="sec">
        <span>Incidencias activas</span>
        <span style={{ letterSpacing: 0 }}>{total}</span>
      </div>
      <div className="tipo-list">
        {grupos.length === 0 ? (
          <small style={{ color: 'var(--text-dim)', padding: '2px 6px' }}>
            {error ? 'No se pudieron cargar las incidencias.' : 'Sin incidencias sin cerrar.'}
          </small>
        ) : grupos.map((g) => (
          <button
            key={g.clave}
            type="button"
            className={'tipo-row ' + tonoTipo(g.tipo)}
            title={'Ver las ' + g.incidencias.length + ' incidencias de ' + g.tipo}
            onClick={() => abrir(g)}
          >
            <span className="tipo-row__dot" />
            <span className="tipo-row__name">{g.tipo}</span>
            <span className="tipo-row__count">{g.incidencias.length}</span>
          </button>
        ))}
      </div>

      {sel && (
        <div className="modal-overlay" onMouseDown={(e) => { if (e.target === e.currentTarget) cerrarModal(); }}>
          <div className="modal-card inc-modal" role="dialog" aria-label="Cerrar incidencias por tipo">
            <div className="modal-head">
              <div>
                <span className={'tipo-badge ' + tonoTipo(sel.tipo)}>{sel.tipo}</span>
                <h3>Cerrar incidencia</h3>
                <p>{sel.incidencias.length} incidencia{sel.incidencias.length === 1 ? '' : 's'} de este tipo sin cerrar.</p>
              </div>
              <button type="button" className="modal-close" aria-label="Cerrar" onClick={cerrarModal}>×</button>
            </div>

            <div className="modal-grid">
              <div className="modal-field modal-full">
                <label>Incidencias del tipo</label>
                <div className="inc-pick-list">
                  {sel.incidencias.map((inc) => (
                    <label key={inc.id} className={'inc-pick' + (incSel === inc.id ? ' selected' : '')}>
                      <input
                        type="radio"
                        name="incidenciaActiva"
                        checked={incSel === inc.id}
                        onChange={() => { setIncSel(inc.id); setCierre(CIERRE_VACIO); }}
                        disabled={cierre.guardando}
                      />
                      <span>
                        <b>{inc.operador || 'Sin operador'}</b>
                        <small>{fechaCorta(inc.fecha)} · {inc.unidad || 'Sin unidad'}</small>
                        {inc.ubicacion ? <small>{inc.ubicacion}</small> : null}
                      </span>
                      {inc.area_escalamiento ? (
                        <span className="area-chip">{inc.area_escalamiento}</span>
                      ) : null}
                    </label>
                  ))}
                </div>
              </div>

              {puedeEditar ? (
                conSiniestro ? (
                  <>
                    <div className="modal-field">
                      <label htmlFor="actSiniestro">No. de siniestro</label>
                      <input id="actSiniestro" value={cierre.noSiniestro} disabled={cierre.guardando}
                        onChange={(e) => setCierre((c) => ({ ...c, noSiniestro: e.target.value, error: '' }))} />
                    </div>
                    <div className="modal-field">
                      <label htmlFor="actAjustador">Ajustador</label>
                      <input id="actAjustador" value={cierre.ajustador} disabled={cierre.guardando}
                        onChange={(e) => setCierre((c) => ({ ...c, ajustador: e.target.value, error: '' }))} />
                    </div>
                    <div className="modal-field modal-full">
                      <label htmlFor="actCosto">Generó costo</label>
                      <select id="actCosto" value={cierre.costo} disabled={cierre.guardando}
                        onChange={(e) => setCierre((c) => ({ ...c, costo: e.target.value, error: '' }))}>
                        <option value="Sin costo">Sin costo</option>
                        <option value="Con costo">Con costo</option>
                      </select>
                    </div>
                  </>
                ) : (
                  <>
                    <div className="modal-field modal-full">
                      <label htmlFor="actEstatus">Estatus final</label>
                      <input id="actEstatus" value={cierre.estatus} disabled={cierre.guardando}
                        onChange={(e) => setCierre((c) => ({ ...c, estatus: e.target.value, error: '' }))} />
                    </div>
                    <div className="modal-field modal-full">
                      <label htmlFor="actComentarios">Comentarios adicionales</label>
                      <input id="actComentarios" value={cierre.comentarios} disabled={cierre.guardando}
                        onChange={(e) => setCierre((c) => ({ ...c, comentarios: e.target.value, error: '' }))} />
                    </div>
                    <div className="modal-field modal-full">
                      <label htmlFor="actArea">Área de escalamiento</label>
                      <select id="actArea" value={cierre.area} disabled={cierre.guardando}
                        onChange={(e) => setCierre((c) => ({ ...c, area: e.target.value, estatusFinal: '', error: '' }))}>
                        <option value="">Sin escalamiento</option>
                        {areas.map((a) => <option key={a} value={a}>{a}</option>)}
                      </select>
                    </div>
                    {cierre.area && (
                      <div className="modal-field modal-full">
                        <label htmlFor="actEstatusFinal">Estatus final del escalamiento</label>
                        <select id="actEstatusFinal" value={cierre.estatusFinal} disabled={cierre.guardando}
                          onChange={(e) => setCierre((c) => ({ ...c, estatusFinal: e.target.value, error: '' }))}>
                          <option value="">Selecciona un estatus</option>
                          {estatusFinales.map((e) => <option key={e} value={e}>{e}</option>)}
                        </select>
                        <small style={{ color: 'var(--muted)' }}>
                          Se habilita porque la incidencia se transfiere a {cierre.area}.
                        </small>
                      </div>
                    )}
                  </>
                )
              ) : (
                <div className="modal-field modal-full">
                  <small style={{ color: 'var(--muted)' }}>
                    Tu perfil es de solo lectura; no puede cerrar incidencias.
                  </small>
                </div>
              )}

              {cierre.error && <div className="modal-error">{cierre.error}</div>}
            </div>

            <div className="modal-actions">
              <button type="button" className="btn ghost" onClick={cerrarModal} disabled={cierre.guardando}>
                {puedeEditar ? 'Cancelar' : 'Cerrar'}
              </button>
              {puedeEditar && (
                <button type="button" className="btn primary" onClick={() => void confirmar()}
                  disabled={cierre.guardando || !incSel}>
                  {cierre.guardando ? 'Guardando...' : 'Confirmar cierre'}
                </button>
              )}
            </div>
          </div>
        </div>
      )}
    </>
  );
}
