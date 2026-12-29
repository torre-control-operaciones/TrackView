'use client';

import { useId, useMemo, useState } from 'react';
import { Clock, LoaderCircle, Pencil, Plus, Trash2 } from 'lucide-react';
import { accionCrearSituacion, accionEditarSituacion, accionEliminarSituacion } from '@/app/(app)/administrar/acciones';
import { textoRegla, type SituacionIncidencia, type TipoIncidencia } from '@/lib/services/catalogos-reglas';
import {
  EncabezadoTarjeta, Etiqueta, Interruptor, MensajeError, Modal, Pildora, Tarjeta, Vacio, claseBotonFila,
  claseBotonPrimario, claseBotonSecundario, claseCampo, claseTd, claseTh, useAccionAdmin
} from './comunes';

/**
 * Situaciones de incidencia (cat_opciones, catalogo 'situaciones_incidencia').
 * El campo "Situación" de Nueva incidencia solo aparece en los tipos vinculados
 * a al menos una situación activa.
 */
export function SituacionesAdmin({ tipos, situaciones }: { tipos: TipoIncidencia[]; situaciones: SituacionIncidencia[] }) {
  const [editando, setEditando] = useState<SituacionIncidencia | 'nueva' | null>(null);
  const { error, pendiente, ejecutar } = useAccionAdmin();
  const tiposOrdenados = useMemo(() => [...tipos].sort((a, b) => a.descripcion.localeCompare(b.descripcion, 'es')), [tipos]);

  function activar({ id, ...datos }: SituacionIncidencia, activo: boolean) {
    ejecutar(() => accionEditarSituacion(id, { ...datos, activo }));
  }

  function eliminar(s: SituacionIncidencia) {
    if (!window.confirm(`¿Eliminar la situación "${s.valor}"? Las incidencias ya registradas la conservan. Si solo quieres ocultarla, desactívala.`)) return;
    ejecutar(() => accionEliminarSituacion(s.id));
  }

  return (
    <Tarjeta>
      <EncabezadoTarjeta
        titulo="Situaciones de incidencia"
        descripcion="Opciones del campo Situación en Nueva incidencia. El campo solo aparece, y es obligatorio, en los tipos vinculados a una situación activa. La regla de tiempo define la hora límite y cada cuánto dar seguimiento."
      >
        <button type="button" onClick={() => setEditando('nueva')} className={claseBotonPrimario}>
          <Plus className="size-4" aria-hidden /> Nueva situación
        </button>
      </EncabezadoTarjeta>
      <div className="px-5 pt-3"><MensajeError error={error} /></div>
      {!situaciones.length ? <Vacio>No hay situaciones registradas: el campo Situación no se muestra en ningún tipo.</Vacio> : (
        <div className="overflow-x-auto">
          <table className="w-full min-w-[760px]">
            <thead className="border-b border-borde bg-superficie-suave">
              <tr>
                <th className={claseTh}>Orden</th>
                <th className={claseTh}>Situación</th>
                <th className={claseTh}>Tipos de incidencia</th>
                <th className={claseTh}>Regla de tiempo</th>
                <th className={claseTh}>Activa</th>
                <th className={`${claseTh} text-right`}>Acciones</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-borde">
              {situaciones.map((s) => {
                const vinculados = tiposOrdenados.filter((t) => s.tiposCodigos.includes(t.codigo));
                return (
                  <tr key={s.id} className={s.activo ? '' : 'text-tinta-suave'}>
                    <td className={`${claseTd} tabular-nums`}>{s.orden}</td>
                    <td className={`${claseTd} font-semibold`}>{s.valor}</td>
                    <td className={claseTd}>
                      <div className="flex flex-wrap gap-1.5">
                        {vinculados.length
                          ? vinculados.map((t) => <Pildora key={t.codigo} tono="marca">{t.descripcion}</Pildora>)
                          : <span className="text-tinta-suave">Sin tipos vinculados</span>}
                      </div>
                    </td>
                    <td className={claseTd}>
                      {s.tiempoSeguimientoMinutos === null ? <span className="text-tinta-suave">La del tipo</span> : (
                        <span className="inline-flex items-center gap-1.5 whitespace-nowrap rounded-lg border border-marca-100 bg-marca-50 px-2.5 py-1 text-[13.5px] font-semibold text-marca-600">
                          <Clock className="size-3.5" aria-hidden /> {textoRegla(s.tiempoSeguimientoMinutos)}
                        </span>
                      )}
                    </td>
                    <td className={claseTd}>
                      <Interruptor activo={s.activo} deshabilitado={pendiente} alCambiar={(v) => activar(s, v)} etiqueta={`Activar ${s.valor}`} />
                    </td>
                    <td className={`${claseTd} text-right`}>
                      <div className="inline-flex gap-2">
                        <button type="button" onClick={() => setEditando(s)} className={claseBotonFila}>
                          <Pencil className="mr-1.5 size-3.5" aria-hidden /> Editar
                        </button>
                        <button type="button" onClick={() => eliminar(s)} disabled={pendiente} aria-label={`Eliminar ${s.valor}`}
                          className="grid size-9 place-items-center rounded-lg border border-critico-borde bg-superficie text-critico-texto hover:bg-critico-fondo disabled:opacity-50">
                          <Trash2 className="size-4" aria-hidden />
                        </button>
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
      <FormularioSituacion
        situacion={editando}
        tipos={tiposOrdenados}
        ordenSugerido={Math.max(0, ...situaciones.map((s) => s.orden)) + 1}
        onCerrar={() => setEditando(null)}
      />
    </Tarjeta>
  );
}

function FormularioSituacion({ situacion, tipos, ordenSugerido, onCerrar }: {
  situacion: SituacionIncidencia | 'nueva' | null; tipos: TipoIncidencia[]; ordenSugerido: number; onCerrar: () => void;
}) {
  const ids = useId();
  const actual = situacion && situacion !== 'nueva' ? situacion : null;
  const { error, setError, pendiente, ejecutar } = useAccionAdmin();
  const minutos = actual?.tiempoSeguimientoMinutos ?? null;
  const enHoras = minutos !== null && minutos % 60 === 0;

  const [previo, setPrevio] = useState(situacion);
  if (situacion !== previo) { setPrevio(situacion); setError(null); }

  function guardar(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const f = new FormData(e.currentTarget);
    const tiempo = String(f.get('tiempo') ?? '').trim();
    const datos = {
      valor: String(f.get('valor') ?? ''),
      tiposCodigos: f.getAll('tipos').map(String),
      orden: Number(f.get('orden') ?? 0),
      tiempoSeguimientoMinutos: tiempo ? Math.round(Number(tiempo) * (f.get('unidad') === 'h' ? 60 : 1)) : null,
      activo: f.get('activo') === 'on'
    };
    ejecutar(() => (actual ? accionEditarSituacion(actual.id, datos) : accionCrearSituacion(datos)), onCerrar);
  }

  return (
    <Modal abierto={!!situacion} titulo={actual ? 'Editar situación' : 'Nueva situación'} onCerrar={onCerrar} ancho="max-w-md">
      {situacion && (
        <form onSubmit={guardar} className="flex min-h-0 flex-col" key={actual?.id ?? 'nueva'}>
          <div className="space-y-4 overflow-y-auto px-6 pb-5">
            <div>
              <Etiqueta htmlFor={`${ids}-valor`} requerido>Situación</Etiqueta>
              <input id={`${ids}-valor`} name="valor" required maxLength={80} defaultValue={actual?.valor ?? ''}
                placeholder="Ej. Toma de alimentos" className={claseCampo} />
            </div>
            <fieldset>
              <legend className="mb-1.5 text-sm font-semibold">
                Aparece en estos tipos de incidencia<span className="ml-0.5 text-critico-texto" aria-hidden> *</span>
              </legend>
              <div className="max-h-56 space-y-0.5 overflow-y-auto rounded-lg border border-borde p-2">
                {tipos.map((t) => (
                  <label key={t.codigo} className="flex items-center gap-2.5 rounded-md px-2 py-1.5 text-[14.5px] hover:bg-superficie-suave">
                    <input type="checkbox" name="tipos" value={t.codigo} defaultChecked={actual?.tiposCodigos.includes(t.codigo)}
                      className="size-4 shrink-0 accent-[var(--color-marca-500)]" />
                    {t.descripcion}
                  </label>
                ))}
                {!tipos.length && <p className="px-2 py-1.5 text-sm text-tinta-suave">No hay tipos de incidencia registrados.</p>}
              </div>
            </fieldset>
            <div>
              <Etiqueta htmlFor={`${ids}-tiempo`}>Regla de tiempo</Etiqueta>
              <div className="flex gap-2">
                <input id={`${ids}-tiempo`} name="tiempo" type="number" min={0} step="any" placeholder="La del tipo"
                  defaultValue={minutos === null ? '' : enHoras ? minutos / 60 : minutos}
                  aria-describedby={`${ids}-tiempo-nota`} className={claseCampo} />
                <select name="unidad" aria-label="Unidad de la regla de tiempo" defaultValue={enHoras ? 'h' : 'min'} className={`${claseCampo} w-36`}>
                  <option value="min">minutos</option>
                  <option value="h">horas</option>
                </select>
              </div>
              <p id={`${ids}-tiempo-nota`} className="mt-1 text-[12.5px] text-tinta-suave">
                Tiempo que tiene el operador antes del siguiente seguimiento; al cumplirse, la incidencia aparece como Vencida.
                Vacío: usa la regla del tipo de incidencia.
              </p>
            </div>
            <div>
              <Etiqueta htmlFor={`${ids}-orden`}>Orden</Etiqueta>
              <input id={`${ids}-orden`} name="orden" type="number" min={0} max={999}
                defaultValue={actual?.orden ?? ordenSugerido} className={claseCampo} />
            </div>
            <label className="flex items-center gap-2.5 text-[14.5px]">
              <input type="checkbox" name="activo" defaultChecked={actual?.activo ?? true} className="size-4 accent-[var(--color-marca-500)]" />
              Activa (visible en Nueva incidencia)
            </label>
            <MensajeError error={error} />
          </div>
          <footer className="flex justify-end gap-3 border-t border-borde px-6 py-4">
            <button type="button" onClick={onCerrar} className={claseBotonSecundario}>Cancelar</button>
            <button type="submit" disabled={pendiente} className={claseBotonPrimario}>
              {pendiente && <LoaderCircle className="size-4 animate-spin" aria-hidden />}
              {actual ? 'Guardar cambios' : 'Crear situación'}
            </button>
          </footer>
        </form>
      )}
    </Modal>
  );
}
