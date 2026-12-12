'use client';

import { useId, useMemo, useState } from 'react';
import { LoaderCircle, Pencil, Plus, Trash2 } from 'lucide-react';
import { accionCrearEstado, accionEditarEstado, accionEliminarEstado } from '@/app/(app)/administrar/acciones';
import { ESTADOS_POR_DEFECTO, type EstadoIncidencia, type TipoIncidencia } from '@/lib/services/catalogos-reglas';
import {
  EncabezadoTarjeta, Etiqueta, Interruptor, MensajeError, Modal, Pildora, Tarjeta, Vacio, claseBotonFila,
  claseBotonPrimario, claseBotonSecundario, claseCampo, claseTd, claseTh, useAccionAdmin
} from './comunes';

const GENERAL = '';

/**
 * Estados por tipo de incidencia (cat_opciones, catalogo 'estados_incidencia').
 * Los generales aplican a todos los tipos; los de un tipo se suman a los generales
 * en el selector de Estado del panel SEGUIMIENTO.
 */
export function EstadosIncidenciaAdmin({ tipos, estados }: { tipos: TipoIncidencia[]; estados: EstadoIncidencia[] }) {
  const [filtro, setFiltro] = useState<string>(GENERAL);
  const [editando, setEditando] = useState<EstadoIncidencia | 'nuevo' | null>(null);
  const { error, pendiente, ejecutar } = useAccionAdmin();
  const tiposOrdenados = useMemo(() => [...tipos].sort((a, b) => a.descripcion.localeCompare(b.descripcion, 'es')), [tipos]);
  const nombreTipo = (codigo: string | null) =>
    codigo ? (tipos.find((t) => t.codigo === codigo)?.descripcion ?? codigo) : 'Todos los tipos';

  const lista = estados.filter((e) => (e.tipoCodigo ?? GENERAL) === filtro);
  // Lo que verá el selector para el tipo filtrado: generales + propios.
  const efectivos = filtro === GENERAL ? null
    : estados.filter((e) => e.activo && (!e.tipoCodigo || e.tipoCodigo === filtro)).map((e) => e.valor);

  function activar(e: EstadoIncidencia, activo: boolean) {
    ejecutar(() => accionEditarEstado(e.id, { valor: e.valor, tipoCodigo: e.tipoCodigo, orden: e.orden, activo }));
  }

  function eliminar(e: EstadoIncidencia) {
    if (!window.confirm(`¿Eliminar el estado "${e.valor}"? Si solo quieres ocultarlo, desactívalo.`)) return;
    ejecutar(() => accionEliminarEstado(e.id));
  }

  return (
    <Tarjeta>
      <EncabezadoTarjeta
        titulo="Estados por tipo de incidencia"
        descripcion="Estados disponibles en el selector del panel SEGUIMIENTO. Desactiva un estado para ocultarlo sin borrarlo."
      >
        <button type="button" onClick={() => setEditando('nuevo')} className={claseBotonPrimario}>
          <Plus className="size-4" aria-hidden /> Nuevo estado
        </button>
      </EncabezadoTarjeta>

      <div className="flex flex-wrap items-end gap-4 px-5 pt-4">
        <label className="text-sm font-semibold">
          Tipo de incidencia
          <select value={filtro} onChange={(e) => setFiltro(e.target.value)} className={`${claseCampo} mt-1.5 w-72`}>
            <option value={GENERAL}>Generales (todos los tipos)</option>
            {tiposOrdenados.map((t) => <option key={t.codigo} value={t.codigo}>{t.descripcion}</option>)}
          </select>
        </label>
        {efectivos && (
          <p className="pb-2 text-[13.5px] text-tinta-suave">
            El selector mostrará: <span className="font-medium text-tinta">{efectivos.length ? efectivos.join(' · ') : 'sin estados'}</span>
          </p>
        )}
      </div>
      <div className="px-5 pt-3"><MensajeError error={error} /></div>

      {!estados.length && (
        <p className="mx-5 mt-3 rounded-lg border border-alerta-borde bg-alerta-fondo px-3 py-2 text-[13.5px] text-alerta-texto">
          Aún no hay estados configurados: el sistema usa los predeterminados ({ESTADOS_POR_DEFECTO.join(', ')}).
        </p>
      )}

      {!lista.length ? <Vacio>No hay estados {filtro === GENERAL ? 'generales' : `propios de ${nombreTipo(filtro)}`}.</Vacio> : (
        <div className="mt-3 overflow-x-auto">
          <table className="w-full min-w-[640px]">
            <thead className="border-y border-borde bg-superficie-suave">
              <tr>
                <th className={claseTh}>Orden</th>
                <th className={claseTh}>Estado</th>
                <th className={claseTh}>Aplica a</th>
                <th className={claseTh}>Activo</th>
                <th className={`${claseTh} text-right`}>Acciones</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-borde">
              {lista.map((e) => (
                <tr key={e.id} className={e.activo ? '' : 'text-tinta-suave'}>
                  <td className={`${claseTd} tabular-nums`}>{e.orden}</td>
                  <td className={`${claseTd} font-semibold`}>{e.valor}</td>
                  <td className={claseTd}><Pildora tono={e.tipoCodigo ? 'marca' : 'neutro'}>{nombreTipo(e.tipoCodigo)}</Pildora></td>
                  <td className={claseTd}>
                    <Interruptor activo={e.activo} deshabilitado={pendiente} alCambiar={(v) => activar(e, v)} etiqueta={`Activar ${e.valor}`} />
                  </td>
                  <td className={`${claseTd} text-right`}>
                    <div className="inline-flex gap-2">
                      <button type="button" onClick={() => setEditando(e)} className={claseBotonFila}>
                        <Pencil className="mr-1.5 size-3.5" aria-hidden /> Editar
                      </button>
                      <button type="button" onClick={() => eliminar(e)} disabled={pendiente} aria-label={`Eliminar ${e.valor}`}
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
      <div className="h-4" />
      <FormularioEstado
        estado={editando}
        tipos={tiposOrdenados}
        tipoInicial={filtro}
        ordenSugerido={Math.max(0, ...lista.map((e) => e.orden)) + 1}
        onCerrar={() => setEditando(null)}
      />
    </Tarjeta>
  );
}

function FormularioEstado({ estado, tipos, tipoInicial, ordenSugerido, onCerrar }: {
  estado: EstadoIncidencia | 'nuevo' | null; tipos: TipoIncidencia[]; tipoInicial: string; ordenSugerido: number;
  onCerrar: () => void;
}) {
  const ids = useId();
  const actual = estado && estado !== 'nuevo' ? estado : null;
  const { error, setError, pendiente, ejecutar } = useAccionAdmin();

  const [previo, setPrevio] = useState(estado);
  if (estado !== previo) { setPrevio(estado); setError(null); }

  function guardar(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const f = new FormData(e.currentTarget);
    const datos = {
      valor: String(f.get('valor') ?? ''),
      tipoCodigo: String(f.get('tipo') ?? '') || null,
      orden: Number(f.get('orden') ?? 0),
      activo: f.get('activo') === 'on'
    };
    ejecutar(() => (actual ? accionEditarEstado(actual.id, datos) : accionCrearEstado(datos)), onCerrar);
  }

  return (
    <Modal abierto={!!estado} titulo={actual ? 'Editar estado' : 'Nuevo estado'} onCerrar={onCerrar} ancho="max-w-md">
      {estado && (
        <form onSubmit={guardar} className="flex min-h-0 flex-col" key={actual?.id ?? 'nuevo'}>
          <div className="space-y-4 overflow-y-auto px-6 pb-5">
            <div>
              <Etiqueta htmlFor={`${ids}-valor`} requerido>Estado</Etiqueta>
              <input id={`${ids}-valor`} name="valor" required maxLength={80} defaultValue={actual?.valor ?? ''}
                placeholder="Ej. En espera de ajustador" className={claseCampo} />
            </div>
            <div>
              <Etiqueta htmlFor={`${ids}-tipo`}>Tipo de incidencia</Etiqueta>
              <select id={`${ids}-tipo`} name="tipo" defaultValue={actual ? (actual.tipoCodigo ?? '') : tipoInicial} className={claseCampo}>
                <option value="">Todos los tipos (general)</option>
                {tipos.map((t) => <option key={t.codigo} value={t.codigo}>{t.descripcion}</option>)}
              </select>
            </div>
            <div>
              <Etiqueta htmlFor={`${ids}-orden`}>Orden</Etiqueta>
              <input id={`${ids}-orden`} name="orden" type="number" min={0} max={999}
                defaultValue={actual?.orden ?? ordenSugerido} className={claseCampo} />
            </div>
            <label className="flex items-center gap-2.5 text-[14.5px]">
              <input type="checkbox" name="activo" defaultChecked={actual?.activo ?? true} className="size-4 accent-[var(--color-marca-500)]" />
              Activo (visible en los selectores)
            </label>
            <MensajeError error={error} />
          </div>
          <footer className="flex justify-end gap-3 border-t border-borde px-6 py-4">
            <button type="button" onClick={onCerrar} className={claseBotonSecundario}>Cancelar</button>
            <button type="submit" disabled={pendiente} className={claseBotonPrimario}>
              {pendiente && <LoaderCircle className="size-4 animate-spin" aria-hidden />}
              {actual ? 'Guardar cambios' : 'Crear estado'}
            </button>
          </footer>
        </form>
      )}
    </Modal>
  );
}
