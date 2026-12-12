'use client';

import { useId, useState } from 'react';
import { Clock, LoaderCircle, Pencil, Plus, Trash2 } from 'lucide-react';
import { accionCrearTipo, accionEditarTipo, accionEliminarTipo } from '@/app/(app)/administrar/acciones';
import { SEVERIDADES, textoRegla, type TipoIncidencia } from '@/lib/services/catalogos-reglas';
import {
  EncabezadoTarjeta, Etiqueta, MensajeError, Modal, Pildora, Tarjeta, Vacio, claseBotonFila, claseBotonPrimario,
  claseBotonSecundario, claseCampo, claseTd, claseTh, useAccionAdmin
} from './comunes';

const NOMBRE_SEVERIDAD: Record<string, string> = { critico: 'Crítico', alto: 'Alto', medio: 'Medio', bajo: 'Bajo' };
const TONO_SEVERIDAD = { critico: 'critico', alto: 'alerta', medio: 'alerta', bajo: 'neutro' } as const;

/** "Robo con violencia" -> "robo_con_violencia". */
function aCodigo(texto: string): string {
  return texto.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '_').replace(/^_|_$/g, '').slice(0, 40);
}

export function TiposIncidenciaAdmin({ tipos }: { tipos: TipoIncidencia[] }) {
  const [editando, setEditando] = useState<TipoIncidencia | 'nuevo' | null>(null);
  const { error, pendiente, ejecutar } = useAccionAdmin();
  const ordenados = [...tipos].sort((a, b) => a.tiempoSeguimientoMinutos - b.tiempoSeguimientoMinutos || a.descripcion.localeCompare(b.descripcion, 'es'));

  function eliminar(t: TipoIncidencia) {
    if (!window.confirm(`¿Eliminar el tipo "${t.descripcion}"? Las incidencias ya registradas conservan su tipo; se eliminan también sus estados propios.`)) return;
    ejecutar(() => accionEliminarTipo(t.codigo));
  }

  return (
    <Tarjeta>
      <EncabezadoTarjeta
        titulo="Tipos de incidencia y reglas de tiempo"
        descripcion="La regla define cada cuánto se debe dar seguimiento. Alimenta la hora límite y las alertas Por vencer / Vencidas."
      >
        <button type="button" onClick={() => setEditando('nuevo')} className={claseBotonPrimario}>
          <Plus className="size-4" aria-hidden /> Nuevo tipo
        </button>
      </EncabezadoTarjeta>
      <div className="px-5 pt-3"><MensajeError error={error} /></div>
      {!ordenados.length ? <Vacio>No hay tipos de incidencia registrados.</Vacio> : (
        <div className="overflow-x-auto">
          <table className="w-full min-w-[760px]">
            <thead className="border-b border-borde bg-superficie-suave">
              <tr>
                <th className={claseTh}>Tipo</th>
                <th className={claseTh}>Código</th>
                <th className={claseTh}>Severidad</th>
                <th className={claseTh}>Crítica</th>
                <th className={claseTh}>Regla de seguimiento</th>
                <th className={`${claseTh} text-right`}>Acciones</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-borde">
              {ordenados.map((t) => (
                <tr key={t.codigo}>
                  <td className={`${claseTd} font-semibold`}>{t.descripcion}</td>
                  <td className={`${claseTd} font-mono text-[13px] text-tinta-suave`}>{t.codigo}</td>
                  <td className={claseTd}>
                    <Pildora tono={TONO_SEVERIDAD[t.severidad as keyof typeof TONO_SEVERIDAD] ?? 'neutro'}>
                      {NOMBRE_SEVERIDAD[t.severidad] ?? t.severidad}
                    </Pildora>
                  </td>
                  <td className={claseTd}>{t.critica ? 'Sí' : 'No'}</td>
                  <td className={claseTd}>
                    <span className="inline-flex items-center gap-1.5 rounded-lg border border-marca-100 bg-marca-50 px-2.5 py-1 text-[13.5px] font-semibold text-marca-600">
                      <Clock className="size-3.5" aria-hidden /> {textoRegla(t.tiempoSeguimientoMinutos)}
                    </span>
                  </td>
                  <td className={`${claseTd} text-right`}>
                    <div className="inline-flex gap-2">
                      <button type="button" onClick={() => setEditando(t)} className={claseBotonFila}>
                        <Pencil className="mr-1.5 size-3.5" aria-hidden /> Editar
                      </button>
                      <button type="button" onClick={() => eliminar(t)} disabled={pendiente} aria-label={`Eliminar ${t.descripcion}`}
                        className="grid size-9 place-items-center rounded-lg border border-critico-borde bg-superficie text-critico-texto hover:bg-critico-fondo disabled:opacity-50">
                        <Trash2 className="size-4" aria-hidden />
                      </button>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      <FormularioTipo tipo={editando} onCerrar={() => setEditando(null)} />
    </Tarjeta>
  );
}

function FormularioTipo({ tipo, onCerrar }: { tipo: TipoIncidencia | 'nuevo' | null; onCerrar: () => void }) {
  const ids = useId();
  const actual = tipo && tipo !== 'nuevo' ? tipo : null;
  const { error, setError, pendiente, ejecutar } = useAccionAdmin();
  const [descripcion, setDescripcion] = useState('');
  const [codigo, setCodigo] = useState('');
  const [codigoTocado, setCodigoTocado] = useState(false);
  const [unidad, setUnidad] = useState<'min' | 'h'>('min');

  const [previo, setPrevio] = useState(tipo);
  if (tipo !== previo) {
    setPrevio(tipo);
    setError(null);
    setDescripcion(actual?.descripcion ?? '');
    setCodigo(actual?.codigo ?? '');
    setCodigoTocado(false);
    setUnidad(actual && actual.tiempoSeguimientoMinutos >= 60 && actual.tiempoSeguimientoMinutos % 60 === 0 ? 'h' : 'min');
  }

  const valorInicial = actual
    ? (unidad === 'h' ? actual.tiempoSeguimientoMinutos / 60 : actual.tiempoSeguimientoMinutos)
    : (unidad === 'h' ? 1 : 60);

  function guardar(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const f = new FormData(e.currentTarget);
    const cantidad = Number(f.get('tiempo'));
    const minutos = Math.round(unidad === 'h' ? cantidad * 60 : cantidad);
    const datos = {
      descripcion,
      critica: f.get('critica') === 'on',
      severidad: String(f.get('severidad') ?? 'medio'),
      tiempoSeguimientoMinutos: minutos
    };
    ejecutar(() => (actual ? accionEditarTipo(actual.codigo, datos) : accionCrearTipo({ ...datos, codigo })), onCerrar);
  }

  return (
    <Modal abierto={!!tipo} titulo={actual ? 'Editar tipo de incidencia' : 'Nuevo tipo de incidencia'} onCerrar={onCerrar}>
      {tipo && (
        <form onSubmit={guardar} className="flex min-h-0 flex-col" key={actual?.codigo ?? 'nuevo'}>
          <div className="grid gap-4 overflow-y-auto px-6 pb-5 sm:grid-cols-2">
            <div className="sm:col-span-2">
              <Etiqueta htmlFor={`${ids}-desc`} requerido>Descripción</Etiqueta>
              <input id={`${ids}-desc`} required maxLength={120} value={descripcion} placeholder="Ej. Robo con violencia"
                onChange={(e) => { setDescripcion(e.target.value); if (!actual && !codigoTocado) setCodigo(aCodigo(e.target.value)); }}
                className={claseCampo} />
            </div>
            <div>
              <Etiqueta htmlFor={`${ids}-codigo`} requerido>Código</Etiqueta>
              <input id={`${ids}-codigo`} required maxLength={40} pattern="[a-z0-9_]{2,40}" value={codigo} disabled={!!actual}
                onChange={(e) => { setCodigo(e.target.value.toLowerCase()); setCodigoTocado(true); }}
                className={`${claseCampo} font-mono`} />
              {actual && <p className="mt-1 text-[12.5px] text-tinta-suave">El código no se modifica.</p>}
            </div>
            <div>
              <Etiqueta htmlFor={`${ids}-sev`} requerido>Severidad</Etiqueta>
              <select id={`${ids}-sev`} name="severidad" defaultValue={actual?.severidad ?? 'medio'} className={claseCampo}>
                {SEVERIDADES.map((s) => <option key={s} value={s}>{NOMBRE_SEVERIDAD[s]}</option>)}
              </select>
            </div>
            <div className="sm:col-span-2">
              <Etiqueta htmlFor={`${ids}-tiempo`} requerido>Regla de tiempo de seguimiento</Etiqueta>
              <div className="flex gap-2">
                <input id={`${ids}-tiempo`} name="tiempo" type="number" required min={unidad === 'h' ? 0.25 : 1}
                  max={unidad === 'h' ? 720 : 43200} step={unidad === 'h' ? 0.25 : 1}
                  defaultValue={valorInicial} key={unidad} className={claseCampo} />
                <select aria-label="Unidad" value={unidad} onChange={(e) => setUnidad(e.target.value as 'min' | 'h')}
                  className={`${claseCampo} w-36`}>
                  <option value="min">minutos</option>
                  <option value="h">horas</option>
                </select>
              </div>
              <p className="mt-1 text-[12.5px] text-tinta-suave">
                Ej. 15 min para Robo / Pánico, 30 min para Percance, 60 min para Falla mecánica.
              </p>
            </div>
            <label className="flex items-center gap-2.5 text-[14.5px] sm:col-span-2">
              <input type="checkbox" name="critica" defaultChecked={actual?.critica ?? false} className="size-4 accent-[var(--color-marca-500)]" />
              Crítica (las nuevas incidencias de este tipo se registran con prioridad Crítica)
            </label>
            <div className="sm:col-span-2"><MensajeError error={error} /></div>
          </div>
          <footer className="flex justify-end gap-3 border-t border-borde px-6 py-4">
            <button type="button" onClick={onCerrar} className={claseBotonSecundario}>Cancelar</button>
            <button type="submit" disabled={pendiente} className={claseBotonPrimario}>
              {pendiente && <LoaderCircle className="size-4 animate-spin" aria-hidden />}
              {actual ? 'Guardar cambios' : 'Crear tipo'}
            </button>
          </footer>
        </form>
      )}
    </Modal>
  );
}
