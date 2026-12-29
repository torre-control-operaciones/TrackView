'use client';

import { useMemo, useState } from 'react';
import { Clock, FileText, Pencil, Plus, Trash2 } from 'lucide-react';
import { accionEliminarTipo, accionGuardarAreaTipo, accionGuardarReglaTransferencia } from '@/app/(app)/administrar/acciones';
import {
  TEXTO_SIN_SEGUIMIENTO, esSinSeguimiento, textoRegla, type SituacionIncidencia, type TipoIncidencia
} from '@/lib/services/catalogos-reglas';
import { FormularioTipo, NOMBRE_SEVERIDAD } from './FormularioTipo';
import { ModalSituacionesTipo } from './SituacionesTipo';
import {
  CampoMeta, EncabezadoTarjeta, Interruptor, MensajeError, Pildora, SelectorArea, Tarjeta, Vacio, claseBotonFila, claseBotonPrimario,
  metaDe, minutosDe, useAccionAdmin, type MetaCapturada
} from './comunes';

const TONO_SEVERIDAD = { critico: 'critico', alto: 'alerta', medio: 'alerta', bajo: 'neutro' } as const;
const CHIPS_VISIBLES = 2;

const claseTh = 'px-3 py-2.5 text-left text-[12px] font-semibold uppercase tracking-wide text-tinta-suave';
const claseTd = 'px-3 py-2.5 align-middle text-[14px]';
const claseCampoFila =
  'h-9 rounded-lg border border-borde bg-superficie-suave px-2.5 text-[14px] text-tinta outline-none transition focus:border-marca-500 focus:bg-superficie focus:ring-2 focus:ring-marca-100';

/** Catálogo de tipos con todo lo que se configura por tipo: área, regla de tiempo, situaciones y transferencia automática. */
export function TiposIncidenciaAdmin({ tipos, situaciones, areas }: {
  tipos: TipoIncidencia[]; situaciones: SituacionIncidencia[]; areas: string[];
}) {
  const [editando, setEditando] = useState<TipoIncidencia | 'nuevo' | null>(null);
  const [conSituaciones, setConSituaciones] = useState<TipoIncidencia | null>(null);
  // Orden por regla (más urgente primero); los "solo registro" van al final.
  const peso = (t: TipoIncidencia) => (esSinSeguimiento(t.tiempoSeguimientoMinutos) ? Number.MAX_SAFE_INTEGER : t.tiempoSeguimientoMinutos);
  const ordenados = [...tipos].sort((a, b) => peso(a) - peso(b) || a.descripcion.localeCompare(b.descripcion, 'es'));

  return (
    <Tarjeta>
      <EncabezadoTarjeta
        titulo="Tipos de incidencia y reglas"
        descripcion="Configura el área, el seguimiento, las situaciones y la transferencia automática de cada tipo. Los cambios en la fila se guardan al momento."
      >
        <button type="button" onClick={() => setEditando('nuevo')} className={claseBotonPrimario}>
          <Plus className="size-4" aria-hidden /> Nuevo tipo
        </button>
      </EncabezadoTarjeta>
      {!ordenados.length ? <Vacio>No hay tipos de incidencia registrados.</Vacio> : (
        <div className="overflow-x-auto">
          <table className="w-full min-w-[1480px]">
            <thead className="border-b border-borde bg-superficie-suave">
              <tr>
                <th className={claseTh}>Área</th>
                <th className={claseTh}>Tipo de incidencia</th>
                <th className={claseTh}>Severidad</th>
                <th className={claseTh}>Regla de seguimiento</th>
                <th className={claseTh}>Situaciones</th>
                <th className={claseTh}>Transferencia automática</th>
                <th className={claseTh}>Área destino</th>
                <th className={claseTh}>Meta de respuesta del área</th>
                <th className={`${claseTh} text-right`}>Acciones</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-borde">
              {ordenados.map((t) => (
                <FilaTipo
                  key={t.codigo}
                  tipo={t}
                  situaciones={situaciones.filter((s) => s.tiposCodigos.includes(t.codigo))}
                  areas={areas}
                  alEditar={() => setEditando(t)}
                  alAbrirSituaciones={() => setConSituaciones(t)}
                />
              ))}
            </tbody>
          </table>
        </div>
      )}
      <p className="border-t border-borde px-5 py-3 text-[12.5px] text-tinta-suave">
        La meta cuenta desde la asignación al área, las 24 horas, hasta «En proceso». La meta de resolución se configura en Editar.
        Un cambio de meta aplica a las incidencias nuevas. Resultados en Análisis › Seguimiento.
      </p>
      {editando && (
        <FormularioTipo tipo={editando} situaciones={situaciones} areas={areas} onCerrar={() => setEditando(null)} />
      )}
      {conSituaciones && (
        <ModalSituacionesTipo tipo={conSituaciones} tipos={tipos} situaciones={situaciones} onCerrar={() => setConSituaciones(null)} />
      )}
    </Tarjeta>
  );
}

interface Borrador {
  area: string;
  activa: boolean;
  destino: string;
  respuesta: MetaCapturada;
}

function borradorDe(t: TipoIncidencia): Borrador {
  return {
    area: t.area ?? '', activa: t.transferenciaAutomatica, destino: t.areaTransferenciaAuto ?? '', respuesta: metaDe(t.metaRespuestaAreaMinutos)
  };
}

const mismaMeta = (a: MetaCapturada, b: MetaCapturada) => Object.is(minutosDe(a), minutosDe(b));

/** Datos nuevos del servidor: reemplazan lo que no se ha tocado y respetan lo que se está capturando. */
function combinar(b: Borrador, previo: Borrador, nuevo: Borrador): Borrador {
  return {
    area: b.area === previo.area ? nuevo.area : b.area,
    activa: b.activa === previo.activa ? nuevo.activa : b.activa,
    destino: b.destino === previo.destino ? nuevo.destino : b.destino,
    respuesta: mismaMeta(b.respuesta, previo.respuesta) ? nuevo.respuesta : b.respuesta
  };
}

function FilaTipo({ tipo: t, situaciones, areas, alEditar, alAbrirSituaciones }: {
  tipo: TipoIncidencia; situaciones: SituacionIncidencia[]; areas: string[]; alEditar: () => void; alAbrirSituaciones: () => void;
}) {
  const original = useMemo(() => borradorDe(t), [t]);
  const [b, setB] = useState(original);
  const [previo, setPrevio] = useState(original);
  if (previo !== original) { setPrevio(original); setB(combinar(b, previo, original)); }
  const { error, setError, pendiente, ejecutar } = useAccionAdmin();

  function guardarArea(area: string) {
    setB({ ...b, area });
    ejecutar(() => accionGuardarAreaTipo(t.codigo, area || null), undefined, () => setB((x) => ({ ...x, area: original.area })));
  }

  function guardarRegla(n: Borrador) {
    setB(n);
    setError(null);
    if (n.activa === original.activa && n.destino === original.destino && mismaMeta(n.respuesta, original.respuesta)) return;
    const meta = minutosDe(n.respuesta);
    if (Number.isNaN(meta)) { setError('La meta debe ser un número mayor a cero.'); return; }
    if (n.activa && !n.destino) { setError('Elige el área destino para activar la transferencia automática.'); return; }
    ejecutar(() => accionGuardarReglaTransferencia(t.codigo, {
      transferenciaAutomatica: n.activa, areaDestino: n.destino || null, metaMinutos: meta, metaResolucionMinutos: t.metaResolucionAreaMinutos
    }), undefined, () => setB((x) => ({ ...original, area: x.area })));
  }

  function eliminar() {
    if (!window.confirm(`¿Eliminar el tipo "${t.descripcion}"? Las incidencias ya registradas conservan su tipo; se eliminan también sus estados propios.`)) return;
    ejecutar(() => accionEliminarTipo(t.codigo));
  }

  return (
    <>
      <tr aria-busy={pendiente}>
        <td className={claseTd}>
          <SelectorArea areas={areas} valor={b.area} vacio="Sin área" alCambiar={guardarArea}
            aria-label={`Área de ${t.descripcion}`} className={`${claseCampoFila} w-[140px]`} />
        </td>
        <td className={claseTd}>
          <p className="font-semibold">{t.descripcion}</p>
          <p className="font-mono text-[12.5px] text-tinta-suave">{t.codigo}</p>
        </td>
        <td className={claseTd}>
          <Pildora tono={TONO_SEVERIDAD[t.severidad as keyof typeof TONO_SEVERIDAD] ?? 'neutro'}>
            {NOMBRE_SEVERIDAD[t.severidad] ?? t.severidad}
          </Pildora>
        </td>
        <td className={claseTd}>
          {esSinSeguimiento(t.tiempoSeguimientoMinutos) ? (
            <span title={TEXTO_SIN_SEGUIMIENTO} className="inline-flex items-center gap-1.5 whitespace-nowrap rounded-lg border border-borde bg-neutro-pildora px-2.5 py-1 text-[13.5px] font-medium text-tinta-suave">
              <FileText className="size-3.5" aria-hidden /> Solo registro
            </span>
          ) : (
            <span className="inline-flex items-center gap-1.5 whitespace-nowrap rounded-lg border border-marca-100 bg-marca-50 px-2.5 py-1 text-[13.5px] font-semibold text-marca-600">
              <Clock className="size-3.5" aria-hidden /> {textoRegla(t.tiempoSeguimientoMinutos)}
            </span>
          )}
        </td>
        <td className={claseTd}>
          <button type="button" onClick={alAbrirSituaciones} title={situaciones.map((s) => s.valor).join(', ') || undefined}
            aria-label={`Situaciones de ${t.descripcion}: ${situaciones.map((s) => s.valor).join(', ') || 'ninguna'}. Agregar o quitar`}
            className="flex w-[200px] flex-wrap items-center gap-1 rounded-lg border border-dashed border-borde px-1.5 py-1 text-left text-[12.5px] hover:border-marca-500 hover:bg-marca-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-marca-100">
            {situaciones.slice(0, CHIPS_VISIBLES).map((s) => (
              <span key={s.id} className={`max-w-full truncate rounded-md px-1.5 py-0.5 font-medium ${
                s.activo ? 'bg-marca-50 text-marca-600' : 'bg-neutro-pildora text-tinta-suave line-through'}`}>{s.valor}</span>
            ))}
            {situaciones.length > CHIPS_VISIBLES && (
              <span className="rounded-md bg-neutro-pildora px-1.5 py-0.5 font-medium text-neutro-texto">+{situaciones.length - CHIPS_VISIBLES}</span>
            )}
            {!situaciones.length && <span className="px-1 text-tinta-suave">Sin situaciones</span>}
            <Plus className="ml-auto size-3.5 shrink-0 text-marca-500" aria-hidden />
          </button>
        </td>
        <td className={claseTd}>
          <div className="flex items-center gap-2">
            <Interruptor activo={b.activa} alCambiar={(activa) => guardarRegla({ ...b, activa })}
              etiqueta={`Transferencia automática de ${t.descripcion}`} />
            <span className={`text-[13.5px] font-medium ${b.activa ? 'text-marca-600' : 'text-tinta-suave'}`}>
              {b.activa ? 'Activa' : 'Inactiva'}
            </span>
          </div>
        </td>
        <td className={claseTd}>
          <SelectorArea areas={areas} valor={b.destino} vacio={b.activa ? 'Selecciona un área' : 'Sin área destino'}
            alCambiar={(destino) => guardarRegla({ ...b, destino })} aria-label={`Área destino de ${t.descripcion}`}
            aria-invalid={b.activa && !b.destino} className={`${claseCampoFila} w-[165px] aria-invalid:border-critico-borde`} />
        </td>
        <td className={claseTd}>
          <CampoMeta meta={b.respuesta} clase={claseCampoFila} etiqueta={`Meta de respuesta de ${t.descripcion}`}
            alCambiar={(respuesta) => setB({ ...b, respuesta })} alConfirmar={(respuesta) => guardarRegla({ ...b, respuesta })} />
        </td>
        <td className={`${claseTd} text-right`}>
          <div className="inline-flex gap-2">
            <button type="button" onClick={alEditar} className={claseBotonFila}>
              <Pencil className="mr-1.5 size-3.5" aria-hidden /> Editar
            </button>
            <button type="button" onClick={eliminar} disabled={pendiente} aria-label={`Eliminar ${t.descripcion}`}
              className="grid size-9 place-items-center rounded-lg border border-critico-borde bg-superficie text-critico-texto hover:bg-critico-fondo disabled:opacity-50">
              <Trash2 className="size-4" aria-hidden />
            </button>
          </div>
        </td>
      </tr>
      {error && (
        <tr>
          <td colSpan={9} className="px-3 pb-3 pt-0"><MensajeError error={error} /></td>
        </tr>
      )}
    </>
  );
}
