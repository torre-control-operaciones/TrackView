'use client';

import { useMemo, useState } from 'react';
import { ArrowRightLeft, LoaderCircle, Save, Undo2 } from 'lucide-react';
import { accionGuardarReglaTransferencia } from '@/app/(app)/administrar/acciones';
import type { TipoIncidencia } from '@/lib/services/catalogos-reglas';
import { textoDuracion } from '@/lib/services/transferencia-reglas';
import {
  EncabezadoTarjeta, Interruptor, MensajeError, Pildora, Tarjeta, Vacio, claseBotonFila, claseCampo, claseTd, claseTh,
  useAccionAdmin
} from './comunes';

type Unidad = 'min' | 'h';

interface MetaCapturada {
  /** Texto del campo ('' = sin meta). */
  valor: string;
  unidad: Unidad;
}

interface Borrador {
  activa: boolean;
  area: string;
  respuesta: MetaCapturada;
  resolucion: MetaCapturada;
}

function metaDe(m: number | null): MetaCapturada {
  const enHoras = !!m && m >= 60 && m % 60 === 0;
  return { valor: m ? String(enHoras ? m / 60 : m) : '', unidad: enHoras ? 'h' : 'min' };
}

function borradorDe(t: TipoIncidencia): Borrador {
  return {
    activa: t.transferenciaAutomatica,
    area: t.areaTransferenciaAuto ?? '',
    respuesta: metaDe(t.metaRespuestaAreaMinutos),
    resolucion: metaDe(t.metaResolucionAreaMinutos)
  };
}

/** Meta capturada -> minutos (null = sin meta; NaN = valor no válido). */
function minutosDe(m: MetaCapturada): number | null {
  if (!m.valor.trim()) return null;
  const n = Number(m.valor);
  if (!Number.isFinite(n) || n <= 0) return Number.NaN;
  return Math.round(m.unidad === 'h' ? n * 60 : n);
}

function igual(a: Borrador, b: Borrador): boolean {
  return a.activa === b.activa && a.area === b.area
    && minutosDe(a.respuesta) === minutosDe(b.respuesta) && minutosDe(a.resolucion) === minutosDe(b.resolucion);
}

function CampoMeta({ meta, alCambiar, etiqueta, deshabilitado }: {
  meta: MetaCapturada; alCambiar: (m: MetaCapturada) => void; etiqueta: string; deshabilitado: boolean;
}) {
  const minutos = minutosDe(meta);
  const invalida = Number.isNaN(minutos);
  const horas = meta.unidad === 'h';
  return (
    <>
      <div className="flex items-center gap-2">
        <input
          type="number"
          inputMode="decimal"
          min={horas ? 0.25 : 1}
          step={horas ? 0.25 : 1}
          max={horas ? 720 : 43200}
          placeholder="Opcional"
          aria-label={etiqueta}
          value={meta.valor}
          disabled={deshabilitado}
          onChange={(e) => alCambiar({ ...meta, valor: e.target.value })}
          className={`${claseCampo} w-24 ${invalida ? 'border-critico-borde' : ''}`}
        />
        <select
          aria-label={`Unidad: ${etiqueta}`}
          value={meta.unidad}
          disabled={deshabilitado}
          onChange={(e) => alCambiar({ ...meta, unidad: e.target.value as Unidad })}
          className={`${claseCampo} w-28`}
        >
          <option value="min">minutos</option>
          <option value="h">horas</option>
        </select>
      </div>
      {minutos !== null && !invalida && !horas && minutos >= 60 && (
        <p className="mt-1 text-[12px] text-tinta-suave">= {textoDuracion(minutos)}</p>
      )}
    </>
  );
}

/**
 * Pestaña "Reglas de transferencia": por tipo de incidencia, si se transfiere
 * sola al registrarse, a qué área (INCIDENCIAS.area_escalamiento) y las metas
 * de esa área para empezar a atenderla y para resolverla.
 */
export function ReglasTransferenciaAdmin({ tipos, areas }: { tipos: TipoIncidencia[]; areas: string[] }) {
  const activas = tipos.filter((t) => t.transferenciaAutomatica).length;
  return (
    <Tarjeta>
      <EncabezadoTarjeta
        titulo="Reglas de transferencia"
        descripcion="Al registrar una incidencia de un tipo con transferencia automática se asigna sola a su área destino y empiezan a medirse sus tiempos de respuesta y resolución."
      >
        <Pildora tono={activas ? 'marca' : 'neutro'}>
          <ArrowRightLeft className="mr-1 size-3.5" aria-hidden />
          {activas} de {tipos.length} con transferencia automática
        </Pildora>
      </EncabezadoTarjeta>
      {!tipos.length ? <Vacio>No hay tipos de incidencia registrados.</Vacio> : (
        <div className="overflow-x-auto">
          <table className="w-full min-w-[1120px]">
            <thead className="border-b border-borde bg-superficie-suave">
              <tr>
                <th className={claseTh}>Tipo de incidencia</th>
                <th className={claseTh}>Transferencia automática</th>
                <th className={claseTh}>Área destino</th>
                <th className={claseTh}>Meta de respuesta</th>
                <th className={claseTh}>Meta de resolución</th>
                <th className={`${claseTh} text-right`}>Acciones</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-borde">
              {tipos.map((t) => <FilaRegla key={t.codigo} tipo={t} areas={areas} />)}
            </tbody>
          </table>
        </div>
      )}
      <p className="border-t border-borde px-5 py-3 text-[12.5px] text-tinta-suave">
        Las dos metas cuentan desde la asignación, las 24 horas: respuesta hasta «En proceso» y resolución hasta «Resuelta».
        Un cambio de meta aplica a las incidencias nuevas; las ya asignadas conservan la suya. Resultados en Análisis › Tiempos por área.
      </p>
    </Tarjeta>
  );
}

function FilaRegla({ tipo, areas }: { tipo: TipoIncidencia; areas: string[] }) {
  const original = useMemo(() => borradorDe(tipo), [tipo]);
  const [b, setB] = useState<Borrador>(original);
  const { error, setError, pendiente, ejecutar } = useAccionAdmin();

  // Si el servidor devuelve otro valor (otro usuario guardó), se reinicia el borrador.
  const [previo, setPrevio] = useState(original);
  if (previo !== original) { setPrevio(original); setB(original); }

  const cambiado = !igual(b, original);
  const respuesta = minutosDe(b.respuesta);
  const resolucion = minutosDe(b.resolucion);
  // Área guardada que ya no está en la lista: se conserva como opción.
  const opciones = b.area && !areas.includes(b.area) ? [b.area, ...areas] : areas;

  function guardar() {
    if (b.activa && !b.area) { setError('Elige el área destino para activar la transferencia automática.'); return; }
    if (Number.isNaN(respuesta) || Number.isNaN(resolucion)) { setError('Las metas deben ser números mayores a cero.'); return; }
    ejecutar(() => accionGuardarReglaTransferencia(tipo.codigo, {
      transferenciaAutomatica: b.activa, areaDestino: b.area || null, metaMinutos: respuesta, metaResolucionMinutos: resolucion
    }));
  }

  return (
    <>
      <tr className={cambiado ? 'bg-marca-50/40' : undefined}>
        <td className={claseTd}>
          <p className="font-semibold">{tipo.descripcion}</p>
          <p className="font-mono text-[12.5px] text-tinta-suave">{tipo.codigo}</p>
        </td>
        <td className={claseTd}>
          <div className="flex items-center gap-2.5">
            <Interruptor
              activo={b.activa}
              alCambiar={(v) => { setError(null); setB({ ...b, activa: v }); }}
              etiqueta={`Transferencia automática de ${tipo.descripcion}`}
              deshabilitado={pendiente}
            />
            <span className={`text-[13.5px] font-medium ${b.activa ? 'text-marca-600' : 'text-tinta-suave'}`}>
              {b.activa ? 'Activa' : 'Inactiva'}
            </span>
          </div>
        </td>
        <td className={claseTd}>
          <select
            aria-label={`Área destino de ${tipo.descripcion}`}
            value={b.area}
            disabled={pendiente}
            onChange={(e) => { setError(null); setB({ ...b, area: e.target.value }); }}
            className={`${claseCampo} min-w-[180px] ${b.activa && !b.area ? 'border-critico-borde' : ''}`}
          >
            <option value="">{b.activa ? 'Selecciona un área' : 'Sin área destino'}</option>
            {opciones.map((a) => <option key={a} value={a}>{a}</option>)}
          </select>
        </td>
        <td className={claseTd}>
          <CampoMeta meta={b.respuesta} deshabilitado={pendiente} etiqueta={`Meta de respuesta de ${tipo.descripcion}`}
            alCambiar={(respuesta) => { setError(null); setB({ ...b, respuesta }); }} />
        </td>
        <td className={claseTd}>
          <CampoMeta meta={b.resolucion} deshabilitado={pendiente} etiqueta={`Meta de resolución de ${tipo.descripcion}`}
            alCambiar={(resolucion) => { setError(null); setB({ ...b, resolucion }); }} />
        </td>
        <td className={`${claseTd} text-right`}>
          <div className="inline-flex gap-2">
            {cambiado && (
              <button type="button" onClick={() => { setError(null); setB(original); }} disabled={pendiente}
                aria-label={`Descartar cambios de ${tipo.descripcion}`}
                className="grid size-9 place-items-center rounded-lg border border-borde bg-superficie text-tinta-suave hover:bg-fondo disabled:opacity-50">
                <Undo2 className="size-4" aria-hidden />
              </button>
            )}
            <button type="button" onClick={guardar} disabled={!cambiado || pendiente} className={`${claseBotonFila} disabled:opacity-50`}>
              {pendiente
                ? <LoaderCircle className="mr-1.5 size-3.5 animate-spin" aria-hidden />
                : <Save className="mr-1.5 size-3.5" aria-hidden />}
              Guardar
            </button>
          </div>
        </td>
      </tr>
      {error && (
        <tr>
          <td colSpan={6} className="px-4 pb-3 pt-0"><MensajeError error={error} /></td>
        </tr>
      )}
    </>
  );
}
