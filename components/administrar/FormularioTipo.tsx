'use client';

import { useId, useState } from 'react';
import { LoaderCircle, Plus, X } from 'lucide-react';
import { accionCrearTipo, accionEditarTipo } from '@/app/(app)/administrar/acciones';
import { MINUTOS_SIN_SEGUIMIENTO, SEVERIDADES, esSinSeguimiento, type SituacionIncidencia, type TipoIncidencia } from '@/lib/services/catalogos-reglas';
import {
  CampoMeta, Etiqueta, Interruptor, MensajeError, Modal, SelectorArea, claseBotonPrimario, claseBotonSecundario, claseCampo, metaDe,
  minutosDe, useAccionAdmin
} from './comunes';

export const NOMBRE_SEVERIDAD: Record<string, string> = { critico: 'Crítico', alto: 'Alto', medio: 'Medio', bajo: 'Bajo' };

/** "Robo con violencia" -> "robo_con_violencia". */
function aCodigo(texto: string): string {
  return texto.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '_').replace(/^_|_$/g, '').slice(0, 40);
}

/** Alta y edición de un tipo con toda su configuración. Se monta al abrirse. */
export function FormularioTipo({ tipo, situaciones, areas, onCerrar }: {
  tipo: TipoIncidencia | 'nuevo'; situaciones: SituacionIncidencia[]; areas: string[]; onCerrar: () => void;
}) {
  const ids = useId();
  const actual = tipo !== 'nuevo' ? tipo : null;
  const { error, pendiente, ejecutar } = useAccionAdmin();
  const [descripcion, setDescripcion] = useState(actual?.descripcion ?? '');
  const [codigo, setCodigo] = useState(actual?.codigo ?? '');
  const [codigoTocado, setCodigoTocado] = useState(false);
  const [unidad, setUnidad] = useState<'min' | 'h'>(metaDe(actual?.tiempoSeguimientoMinutos ?? null).unidad);
  const [sinSeguimiento, setSinSeguimiento] = useState(!!actual && esSinSeguimiento(actual.tiempoSeguimientoMinutos));
  const [area, setArea] = useState(actual?.area ?? '');
  const [activa, setActiva] = useState(actual?.transferenciaAutomatica ?? false);
  const [destino, setDestino] = useState(actual?.areaTransferenciaAuto ?? '');
  const [respuesta, setRespuesta] = useState(metaDe(actual?.metaRespuestaAreaMinutos ?? null));
  const [resolucion, setResolucion] = useState(metaDe(actual?.metaResolucionAreaMinutos ?? null));
  const [vinculadas] = useState(() => situaciones.filter((s) => actual && s.tiposCodigos.includes(actual.codigo)).map((s) => s.id));
  const [elegidas, setElegidas] = useState(vinculadas);
  const [nuevas, setNuevas] = useState<string[]>([]);
  const [porAgregar, setPorAgregar] = useState('');

  /** Una que ya existe solo se marca; las demás se crean al guardar. */
  function conSituacionEscrita() {
    const valor = porAgregar.trim().replace(/\s+/g, ' ');
    const igual = (v: string) => v.toLowerCase() === valor.toLowerCase();
    const existente = situaciones.find((s) => igual(s.valor));
    return {
      elegidas: existente && !elegidas.includes(existente.id) ? [...elegidas, existente.id] : elegidas,
      nuevas: valor && !existente && !nuevas.some(igual) ? [...nuevas, valor] : nuevas
    };
  }

  function agregarSituacion() {
    const r = conSituacionEscrita();
    setElegidas(r.elegidas);
    setNuevas(r.nuevas);
    setPorAgregar('');
  }

  // Un tipo "solo registro" (0) propone 60 min si se le vuelve a dar regla.
  const minutosActuales = actual && !esSinSeguimiento(actual.tiempoSeguimientoMinutos) ? actual.tiempoSeguimientoMinutos : null;
  const valorInicial = minutosActuales != null
    ? (unidad === 'h' ? minutosActuales / 60 : minutosActuales)
    : (unidad === 'h' ? 1 : 60);

  function guardar(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const f = new FormData(e.currentTarget);
    const cantidad = Number(f.get('tiempo'));
    const minutos = sinSeguimiento ? MINUTOS_SIN_SEGUIMIENTO : Math.round(unidad === 'h' ? cantidad * 60 : cantidad);
    // Incluye la situación escrita aunque no se haya pulsado Agregar.
    const sit = conSituacionEscrita();
    const datos = {
      descripcion,
      critica: f.get('critica') === 'on',
      severidad: String(f.get('severidad') ?? 'medio'),
      tiempoSeguimientoMinutos: minutos,
      area: area || null,
      transferencia: {
        transferenciaAutomatica: activa, areaDestino: destino || null,
        metaMinutos: minutosDe(respuesta), metaResolucionMinutos: minutosDe(resolucion)
      },
      situaciones: {
        agregar: sit.elegidas.filter((x) => !vinculadas.includes(x)), quitar: vinculadas.filter((x) => !sit.elegidas.includes(x)), nuevas: sit.nuevas
      }
    };
    ejecutar(() => (actual ? accionEditarTipo(actual.codigo, datos) : accionCrearTipo({ ...datos, codigo })), onCerrar);
  }

  return (
    <Modal abierto titulo={actual ? 'Editar tipo de incidencia' : 'Nuevo tipo de incidencia'} onCerrar={onCerrar} ancho="max-w-2xl">
      <form onSubmit={guardar} className="flex min-h-0 flex-col">
        <div className="grid gap-4 overflow-y-auto px-6 pb-5 sm:grid-cols-2">
          <div className="sm:col-span-2">
            <Etiqueta htmlFor={`${ids}-desc`} requerido>Nombre</Etiqueta>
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
            <Etiqueta htmlFor={`${ids}-area`}>Área</Etiqueta>
            <SelectorArea id={`${ids}-area`} areas={areas} valor={area} vacio="Sin área" alCambiar={setArea} className={claseCampo} />
          </div>
          <div>
            <Etiqueta htmlFor={`${ids}-sev`} requerido>Severidad</Etiqueta>
            <select id={`${ids}-sev`} name="severidad" defaultValue={actual?.severidad ?? 'medio'} className={claseCampo}>
              {SEVERIDADES.map((s) => <option key={s} value={s}>{NOMBRE_SEVERIDAD[s]}</option>)}
            </select>
          </div>
          <div className="sm:col-span-2">
            <Etiqueta htmlFor={`${ids}-tiempo`} requerido={!sinSeguimiento}>Regla de tiempo de seguimiento</Etiqueta>
            <div className={`flex gap-2 transition-opacity ${sinSeguimiento ? 'opacity-50' : ''}`}>
              <input id={`${ids}-tiempo`} name="tiempo" type="number" required={!sinSeguimiento} disabled={sinSeguimiento}
                min={unidad === 'h' ? 0.25 : 1} max={unidad === 'h' ? 720 : 43200} step={unidad === 'h' ? 0.25 : 1}
                defaultValue={valorInicial} key={unidad} aria-describedby={`${ids}-tiempo-nota`}
                className={`${claseCampo} disabled:cursor-not-allowed`} />
              <select aria-label="Unidad" value={unidad} disabled={sinSeguimiento}
                onChange={(e) => setUnidad(e.target.value as 'min' | 'h')}
                className={`${claseCampo} w-36 disabled:cursor-not-allowed`}>
                <option value="min">minutos</option>
                <option value="h">horas</option>
              </select>
            </div>
            <p id={`${ids}-tiempo-nota`} className="mt-1 text-[12.5px] text-tinta-suave">
              {sinSeguimiento
                ? 'Las incidencias de este tipo no tienen hora límite ni alertas Por vencer / Vencida: se muestran como "Solo registro (sin SLA)".'
                : 'Ej. 15 min para Robo / Pánico, 30 min para Percance, 60 min para Falla mecánica.'}
            </p>
            <label className="mt-2.5 flex items-start gap-2.5 rounded-lg border border-borde bg-superficie-suave px-3 py-2.5 text-[14.5px]">
              <input type="checkbox" checked={sinSeguimiento} onChange={(e) => setSinSeguimiento(e.target.checked)}
                className="mt-0.5 size-4 shrink-0 accent-[var(--color-marca-500)]" />
              <span>
                <span className="font-semibold">Sin tiempo de seguimiento (solo registro informativo)</span>
                <span className="block text-[12.5px] text-tinta-suave">No calcula próximo seguimiento ni cuenta en vencidas.</span>
              </span>
            </label>
          </div>
          <label className="flex items-center gap-2.5 text-[14.5px] sm:col-span-2">
            <input type="checkbox" name="critica" defaultChecked={actual?.critica ?? false} className="size-4 accent-[var(--color-marca-500)]" />
            Crítica (las nuevas incidencias de este tipo se registran con prioridad Crítica)
          </label>
          <fieldset className="sm:col-span-2">
            <legend className="mb-1.5 text-sm font-semibold">Situaciones permitidas</legend>
            <div className="max-h-44 overflow-y-auto rounded-lg border border-borde p-2 sm:columns-2">
              {situaciones.map((s) => (
                <label key={s.id} className="flex break-inside-avoid items-center gap-2.5 rounded-md px-2 py-1.5 text-[14.5px] hover:bg-superficie-suave">
                  <input type="checkbox" checked={elegidas.includes(s.id)}
                    onChange={(e) => setElegidas(e.target.checked ? [...elegidas, s.id] : elegidas.filter((x) => x !== s.id))}
                    className="size-4 shrink-0 accent-[var(--color-marca-500)]" />
                  {s.valor}{!s.activo && ' (inactiva)'}
                </label>
              ))}
              {nuevas.map((v) => (
                <div key={v} className="flex break-inside-avoid items-center gap-2 rounded-md px-2 py-1 text-[14.5px]">
                  <button type="button" onClick={() => setNuevas(nuevas.filter((x) => x !== v))} aria-label={`Quitar ${v}`}
                    className="grid size-6 shrink-0 place-items-center rounded-md text-critico-texto hover:bg-critico-fondo">
                    <X className="size-4" aria-hidden />
                  </button>
                  {v} <span className="text-[12.5px] text-tinta-suave">(nueva)</span>
                </div>
              ))}
              {!situaciones.length && !nuevas.length && <p className="px-2 py-1.5 text-sm text-tinta-suave">Sin situaciones registradas.</p>}
            </div>
            <div className="mt-2 flex gap-2">
              <input aria-label="Agregar otra situación" maxLength={80} value={porAgregar} placeholder="Agregar otra, ej. Toma de alimentos"
                onChange={(e) => setPorAgregar(e.target.value)}
                onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); agregarSituacion(); } }} className={claseCampo} />
              <button type="button" onClick={agregarSituacion} disabled={porAgregar.trim().length < 2} className={claseBotonSecundario}>
                <Plus className="size-4" aria-hidden /> Agregar
              </button>
            </div>
            <p className="mt-1 text-[12.5px] text-tinta-suave">
              Las nuevas usan la regla de tiempo del tipo. Para darles una propia, renombrarlas o eliminarlas, usa la columna Situaciones de la tabla.
            </p>
          </fieldset>
          <fieldset className="grid gap-4 rounded-lg border border-borde p-4 sm:col-span-2 sm:grid-cols-2">
            <legend className="px-1 text-sm font-semibold">Transferencia automática</legend>
            <div className="flex items-center gap-2.5 text-[14.5px] sm:col-span-2">
              <Interruptor activo={activa} alCambiar={setActiva} etiqueta="Transferencia automática" />
              {activa ? 'Activa: al registrarse se asigna sola al área destino' : 'Inactiva'}
            </div>
            <div className="sm:col-span-2">
              <Etiqueta htmlFor={`${ids}-destino`} requerido={activa}>Área destino</Etiqueta>
              <SelectorArea id={`${ids}-destino`} areas={areas} valor={destino} vacio={activa ? 'Selecciona un área' : 'Sin área destino'}
                alCambiar={setDestino} required={activa} className={claseCampo} />
            </div>
            <div>
              <Etiqueta htmlFor={`${ids}-respuesta`}>Meta de respuesta</Etiqueta>
              <CampoMeta id={`${ids}-respuesta`} meta={respuesta} alCambiar={setRespuesta} etiqueta="Meta de respuesta" clase={claseCampo} />
            </div>
            <div>
              <Etiqueta htmlFor={`${ids}-resolucion`}>Meta de resolución</Etiqueta>
              <CampoMeta id={`${ids}-resolucion`} meta={resolucion} alCambiar={setResolucion} etiqueta="Meta de resolución" clase={claseCampo} />
            </div>
          </fieldset>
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
    </Modal>
  );
}
