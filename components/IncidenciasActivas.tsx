'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import { DATOS_CAMBIADOS, dataService } from '@/lib/dataService';
import { claveOperador, indexarOperadores, nombreClave, resolverOperadorIncidencia } from '@/lib/vinculacion';
import type { Incidencia, Operador } from '@/lib/types';

type Grupo = { clave: string; nombre: string; id: string; incidencias: Incidencia[] };

type Cierre = {
  causa: string;
  accion: string;
  validacion: string;
  guardando: boolean;
  error: string;
};

const CIERRE_VACIO: Cierre = { causa: '', accion: '', validacion: '', guardando: false, error: '' };

function fechaCorta(valor: string) {
  const d = new Date(valor);
  if (Number.isNaN(d.getTime())) return (valor || '').slice(0, 10);
  return d.toLocaleDateString('es-MX', { day: '2-digit', month: '2-digit', year: 'numeric' });
}

/**
 * Incidencias sin cerrar agrupadas por operador. Se muestra en la barra lateral,
 * dentro de la sección Corredores críticos, y permite cerrar la incidencia con el
 * mismo flujo que el botón "Cerrar incidencia" de la Ficha 360.
 */
export default function IncidenciasActivas({ puedeEditar }: { puedeEditar: boolean }) {
  const [operadores, setOperadores] = useState<Operador[]>([]);
  const [incidencias, setIncidencias] = useState<Incidencia[]>([]);
  const [error, setError] = useState('');
  const [sel, setSel] = useState<Grupo | null>(null);
  const [incSel, setIncSel] = useState('');
  const [cierre, setCierre] = useState<Cierre>(CIERRE_VACIO);

  const cargar = useCallback(async (vivo: () => boolean = () => true) => {
    try {
      const [ops, incs] = await Promise.all([
        dataService.getOperadores(),
        dataService.getIncidencias()
      ]);
      if (!vivo()) return;
      setOperadores(ops);
      setIncidencias(incs);
      setError('');
    } catch (err) {
      if (vivo()) setError(err instanceof Error ? err.message : String(err));
    }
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

  const grupos = useMemo(() => {
    const indice = indexarOperadores(operadores);
    const mapa = new Map<string, Grupo>();
    incidencias
      .filter((i) => i.estatus !== 'cerrada' && i.estatus !== 'cancelada')
      .forEach((inc) => {
        const operador = resolverOperadorIncidencia(inc, indice);
        const clave = operador
          ? 'op:' + operador.id
          : inc.no_empleado
            ? 'emp:' + claveOperador(inc.no_empleado)
            : inc.operador
              ? 'nom:' + nombreClave(inc.operador)
              : 'inc:' + inc.id;
        const nombre = operador?.nombre
          || (inc.operador || '').trim()
          || (inc.no_empleado ? 'No. empleado ' + inc.no_empleado : 'Sin operador');
        const id = operador?.id || inc.no_empleado || '';
        const actual = mapa.get(clave);
        if (actual) actual.incidencias.push(inc);
        else mapa.set(clave, { clave, nombre, id, incidencias: [inc] });
      });
    return [...mapa.values()].sort((a, b) =>
      b.incidencias.length - a.incidencias.length
      || a.nombre.localeCompare(b.nombre));
  }, [operadores, incidencias]);

  const total = grupos.reduce((s, g) => s + g.incidencias.length, 0);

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
    if (!cierre.causa.trim() || !cierre.accion.trim() || !cierre.validacion.trim()) {
      setCierre((c) => ({
        ...c,
        error: 'Captura causa raíz, acción correctiva y validación del coordinador.'
      }));
      return;
    }
    setCierre((c) => ({ ...c, error: '', guardando: true }));
    try {
      await dataService.cerrarIncidencia(
        incSel,
        cierre.causa.trim(),
        cierre.accion.trim(),
        cierre.validacion.trim()
      );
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
      <div style={{ display: 'grid', gap: 6, maxHeight: 210, overflowY: 'auto', paddingRight: 2 }}>
        {grupos.length === 0 ? (
          <small style={{ color: 'var(--text-dim)', padding: '2px 6px' }}>
            {error ? 'No se pudieron cargar las incidencias.' : 'Sin incidencias sin cerrar.'}
          </small>
        ) : grupos.map((g) => (
          <button
            key={g.clave}
            type="button"
            className="corr glass"
            style={{ border: 'none', width: '100%', textAlign: 'left', color: 'inherit', font: 'inherit' }}
            title={'Ver incidencias sin cerrar de ' + g.nombre}
            onClick={() => abrir(g)}
          >
            <span className="dot" style={{ background: 'var(--orange)' }} />
            <span className="lbl">{g.nombre}</span>
            <span className="n">{g.incidencias.length}</span>
          </button>
        ))}
      </div>

      {sel && (
        <div className="modal-overlay" onMouseDown={(e) => { if (e.target === e.currentTarget) cerrarModal(); }}>
          <div className="modal-card" role="dialog" aria-label="Cerrar incidencia">
            <div className="modal-head">
              <div>
                <h3>Cerrar incidencia</h3>
                <p>{sel.nombre}{sel.id ? ' · Numero de empleado ' + sel.id : ''}</p>
              </div>
              <button type="button" className="modal-close" aria-label="Cerrar" onClick={cerrarModal}>×</button>
            </div>

            <div className="modal-grid">
              <div className="modal-field modal-full">
                <label>Incidencias sin cerrar</label>
                <div style={{ display: 'grid', gap: 6 }}>
                  {sel.incidencias.map((inc) => (
                    <label
                      key={inc.id}
                      style={{
                        display: 'flex', gap: 8, alignItems: 'flex-start', fontSize: 13,
                        border: '1px solid var(--line)', borderRadius: 10, padding: '8px 10px'
                      }}
                    >
                      <input
                        type="radio"
                        name="incidenciaActiva"
                        checked={incSel === inc.id}
                        onChange={() => setIncSel(inc.id)}
                        disabled={cierre.guardando}
                      />
                      <span>
                        <b>{inc.tipo || 'Sin tipo'}</b>
                        {' · '}{fechaCorta(inc.fecha)}
                        {inc.unidad ? ' · Unidad ' + inc.unidad : ''}
                        {inc.ubicacion ? <><br /><small style={{ color: 'var(--muted)' }}>{inc.ubicacion}</small></> : null}
                      </span>
                    </label>
                  ))}
                </div>
              </div>

              {puedeEditar ? (
                <>
                  <div className="modal-field modal-full">
                    <label htmlFor="actCausa">Causa raíz</label>
                    <input id="actCausa" value={cierre.causa} disabled={cierre.guardando}
                      onChange={(e) => setCierre((c) => ({ ...c, causa: e.target.value, error: '' }))} />
                  </div>
                  <div className="modal-field modal-full">
                    <label htmlFor="actAccion">Acción correctiva</label>
                    <input id="actAccion" value={cierre.accion} disabled={cierre.guardando}
                      onChange={(e) => setCierre((c) => ({ ...c, accion: e.target.value, error: '' }))} />
                  </div>
                  <div className="modal-field modal-full">
                    <label htmlFor="actValidacion">Validación del coordinador</label>
                    <input id="actValidacion" value={cierre.validacion} disabled={cierre.guardando}
                      onChange={(e) => setCierre((c) => ({ ...c, validacion: e.target.value, error: '' }))} />
                  </div>
                  {cierre.error && <div className="modal-error">{cierre.error}</div>}
                </>
              ) : (
                <div className="modal-field modal-full">
                  <small style={{ color: 'var(--muted)' }}>
                    Tu perfil es de solo lectura; no puede cerrar incidencias.
                  </small>
                </div>
              )}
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
