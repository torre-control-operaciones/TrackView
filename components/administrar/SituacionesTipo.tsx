'use client';

import { useId, useMemo, useState } from 'react';
import { LoaderCircle, Pencil, Plus, Trash2 } from 'lucide-react';
import { accionCrearSituacion, accionEditarSituacion, accionEliminarSituacion, accionSituacionesTipo } from '@/app/(app)/administrar/acciones';
import { textoRegla, type SituacionIncidencia, type TipoIncidencia } from '@/lib/services/catalogos-reglas';
import {
  Etiqueta, MensajeError, Modal, Vacio, claseBotonPrimario, claseBotonSecundario, claseCampo, useAccionAdmin
} from './comunes';

/**
 * Situaciones de un tipo (cat_opciones, catalogo 'situaciones_incidencia'): se
 * agregan o quitan con la casilla, y desde aquí también se crean, editan y
 * eliminan. El campo "Situación" de Nueva incidencia solo aparece en los tipos
 * vinculados a al menos una situación activa.
 */
export function ModalSituacionesTipo({ tipo, tipos, situaciones, onCerrar }: {
  tipo: TipoIncidencia; tipos: TipoIncidencia[]; situaciones: SituacionIncidencia[]; onCerrar: () => void;
}) {
  const [editando, setEditando] = useState<SituacionIncidencia | 'nueva' | null>(null);
  // Casilla recién marcada: se muestra su valor nuevo mientras se guarda.
  const [cambiando, setCambiando] = useState<string | null>(null);
  const { error, pendiente, ejecutar } = useAccionAdmin();
  const tiposOrdenados = useMemo(() => [...tipos].sort((a, b) => a.descripcion.localeCompare(b.descripcion, 'es')), [tipos]);

  function vincular(s: SituacionIncidencia, si: boolean) {
    setCambiando(s.id);
    ejecutar(() => accionSituacionesTipo(tipo.codigo, { agregar: si ? [s.id] : [], quitar: si ? [] : [s.id], nuevas: [] }));
  }

  function eliminar(s: SituacionIncidencia) {
    const otros = s.tiposCodigos.filter((c) => c !== tipo.codigo && tipos.some((t) => t.codigo === c)).length;
    if (!window.confirm(`¿Eliminar la situación "${s.valor}" del catálogo?${otros ? ` También se quitará de otros ${otros} tipo(s).` : ''} Las incidencias ya registradas la conservan. Si solo quieres quitarla de este tipo, desmárcala.`)) return;
    setCambiando(null);
    ejecutar(() => accionEliminarSituacion(s.id));
  }

  if (editando) {
    return (
      <FormularioSituacion
        situacion={editando}
        tipoInicial={tipo.codigo}
        tipos={tiposOrdenados}
        ordenSugerido={Math.max(0, ...situaciones.map((s) => s.orden)) + 1}
        onCerrar={() => setEditando(null)}
      />
    );
  }

  return (
    <Modal abierto titulo={`Situaciones de ${tipo.descripcion}`} onCerrar={onCerrar}>
      <div className="space-y-3 overflow-y-auto px-6 pb-5">
        <p className="text-sm text-tinta-suave">
          Marca las que aplican a este tipo; se guarda al momento. En Nueva incidencia, el campo Situación solo aparece, y es obligatorio, si hay al menos una activa.
        </p>
        <MensajeError error={error} />
        {!situaciones.length ? <Vacio>No hay situaciones registradas.</Vacio> : (
          <ul className="divide-y divide-borde rounded-lg border border-borde">
            {situaciones.map((s) => (
              <li key={s.id} className="flex items-center gap-2 px-3 py-2">
                <label className="flex min-w-0 flex-1 items-center gap-2.5 text-[14.5px]">
                  <input type="checkbox" checked={s.tiposCodigos.includes(tipo.codigo) !== (pendiente && cambiando === s.id)} disabled={pendiente}
                    onChange={(e) => vincular(s, e.target.checked)} className="size-4 shrink-0 accent-[var(--color-marca-500)]" />
                  <span className="min-w-0">
                    <span className={s.activo ? 'font-medium' : 'text-tinta-suave'}>{s.valor}{!s.activo && ' (inactiva)'}</span>
                    <span className="block text-[12.5px] text-tinta-suave">
                      {s.tiempoSeguimientoMinutos === null ? 'Regla de tiempo del tipo' : `Regla propia: ${textoRegla(s.tiempoSeguimientoMinutos)}`}
                    </span>
                  </span>
                </label>
                <button type="button" onClick={() => setEditando(s)} disabled={pendiente} aria-label={`Editar ${s.valor}`}
                  className="grid size-9 shrink-0 place-items-center rounded-lg border border-marca-500 bg-superficie text-marca-500 hover:bg-marca-50 disabled:opacity-50">
                  <Pencil className="size-4" aria-hidden />
                </button>
                <button type="button" onClick={() => eliminar(s)} disabled={pendiente} aria-label={`Eliminar ${s.valor}`}
                  className="grid size-9 shrink-0 place-items-center rounded-lg border border-critico-borde bg-superficie text-critico-texto hover:bg-critico-fondo disabled:opacity-50">
                  <Trash2 className="size-4" aria-hidden />
                </button>
              </li>
            ))}
          </ul>
        )}
      </div>
      <footer className="flex justify-between gap-3 border-t border-borde px-6 py-4">
        <button type="button" onClick={() => setEditando('nueva')} disabled={pendiente} className={claseBotonSecundario}>
          <Plus className="size-4" aria-hidden /> Nueva situación
        </button>
        <button type="button" onClick={onCerrar} className={claseBotonPrimario}>Listo</button>
      </footer>
    </Modal>
  );
}

function FormularioSituacion({ situacion, tipoInicial, tipos, ordenSugerido, onCerrar }: {
  situacion: SituacionIncidencia | 'nueva'; tipoInicial: string; tipos: TipoIncidencia[]; ordenSugerido: number; onCerrar: () => void;
}) {
  const ids = useId();
  const actual = situacion !== 'nueva' ? situacion : null;
  const { error, pendiente, ejecutar } = useAccionAdmin();
  const minutos = actual?.tiempoSeguimientoMinutos ?? null;
  const enHoras = minutos !== null && minutos % 60 === 0;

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
    <Modal abierto titulo={actual ? 'Editar situación' : 'Nueva situación'} onCerrar={onCerrar} ancho="max-w-md">
      <form onSubmit={guardar} className="flex min-h-0 flex-col">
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
                  <input type="checkbox" name="tipos" value={t.codigo} defaultChecked={(actual?.tiposCodigos ?? [tipoInicial]).includes(t.codigo)}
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
    </Modal>
  );
}
