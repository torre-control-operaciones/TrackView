'use client';

import { useState } from 'react';
import { createPortal } from 'react-dom';
import { FileDown, Info, LoaderCircle } from 'lucide-react';
import { reporteOperador } from '@/app/(app)/acciones';
import { Modal } from '@/components/ficha-360/Modales';
import { Etiqueta, claseBotonPrimario, claseBotonSecundario, claseCampo } from '@/components/ficha-360/comunes';
import { nombreArchivoOperador, type DatosExpediente, type PlantillaReporte } from '@/lib/reportes/plantillas';
import { PERIODO_INICIAL } from '@/lib/utils/evaluacion-operador';

const claseCasilla = 'size-4 shrink-0 accent-[var(--color-marca-500)]';

/** "Exportar PDF" del operador: consulta sus datos, pide plantilla y tipos de incidencia, y descarga el expediente. */
export function BotonExpedientePdf({ noEmpleado, nombre, dias = PERIODO_INICIAL, compacto = false }: {
  noEmpleado: string; nombre: string | null;
  /** Período de Evaluación elegido en la Ficha 360. */
  dias?: number;
  /** Solo el icono (filas de Bitácoras). */
  compacto?: boolean;
}) {
  const [abierto, setAbierto] = useState(false);
  const [consulta, setConsulta] = useState<{ datos: DatosExpediente; plantillas: PlantillaReporte[] } | null>(null);
  const [error, setError] = useState<string | null>(null);

  async function abrir() {
    setAbierto(true);
    setConsulta(null);
    setError(null);
    try {
      const r = await reporteOperador(noEmpleado, dias);
      if (r.ok) setConsulta(r.datos);
      else setError(r.error);
    } catch (e) {
      console.error('[expediente pdf]', e);
      setError('No se pudieron consultar los datos del operador. Revisa tu conexión e intenta de nuevo.');
    }
  }

  return (
    <>
      <button
        type="button"
        onClick={abrir}
        title={compacto ? 'Exportar expediente PDF' : undefined}
        aria-label={compacto ? `Exportar expediente PDF de ${nombre ?? noEmpleado}` : undefined}
        className={compacto
          ? 'grid size-9 shrink-0 place-items-center rounded-lg border border-borde bg-superficie text-marca-500 hover:border-marca-500 hover:bg-marca-50'
          : 'inline-flex h-11 items-center gap-2 rounded-xl bg-marca-500 px-4 text-[16px] font-semibold text-white shadow-sm hover:bg-marca-600'}
      >
        <FileDown className={compacto ? 'size-4' : 'size-5'} aria-hidden /> {!compacto && 'Exportar PDF'}
      </button>
      {abierto && createPortal(
        <Modal abierto titulo="Exportar expediente del operador" onCerrar={() => setAbierto(false)}>
          <p className="px-6 pb-3 text-[14.5px] text-tinta-suave">{nombre ?? 'Sin nombre'}</p>
          {error && <p role="alert" className="mx-6 mb-6 rounded-lg bg-critico-fondo px-3 py-2 text-sm text-critico-texto">{error}</p>}
          {!error && !consulta && (
            <p role="status" className="flex items-center gap-2 px-6 pb-6 text-[15px] text-tinta-suave">
              <LoaderCircle className="size-5 animate-spin" aria-hidden /> Consultando datos del operador…
            </p>
          )}
          {consulta && <Opciones {...consulta} onCerrar={() => setAbierto(false)} />}
        </Modal>,
        document.body
      )}
    </>
  );
}

function Opciones({ datos, plantillas, onCerrar }: { datos: DatosExpediente; plantillas: PlantillaReporte[]; onCerrar: () => void }) {
  const [plantillaId, setPlantillaId] = useState(plantillas[0].id);
  /** null = todas las incidencias. */
  const [tipos, setTipos] = useState<string[] | null>(null);
  const [ocupado, setOcupado] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const plantilla = plantillas.find((p) => p.id === plantillaId) ?? plantillas[0];
  const conIncidencias = plantilla.bloques.includes('incidencias');
  const conteo = new Map<string, number>();
  for (const i of datos.incidencias) conteo.set(i.tipo, (conteo.get(i.tipo) ?? 0) + 1);
  const opciones = [...conteo].sort(([a], [b]) => a.localeCompare(b, 'es'));
  const faltaTipo = conIncidencias && tipos?.length === 0;

  const alternar = (tipo: string, incluir: boolean) =>
    setTipos((t) => (incluir ? [...(t ?? []), tipo] : (t ?? []).filter((x) => x !== tipo)));

  async function generar(e: React.FormEvent) {
    e.preventDefault();
    setOcupado(true);
    setError(null);
    try {
      const { crearPdfOperador } = await import('@/lib/reportes/pdf-operador');
      crearPdfOperador(datos, plantilla, tipos).save(nombreArchivoOperador(datos.noEmpleado, datos.nombre));
      onCerrar();
    } catch (err) {
      console.error('[expediente pdf]', err);
      setError('No se pudo generar el PDF. Revisa tu conexión e intenta de nuevo.');
      setOcupado(false);
    }
  }

  return (
    <form onSubmit={generar} className="flex min-h-0 flex-col">
      <div className="grid gap-4 overflow-y-auto px-6 pb-5">
        {plantillas.length > 1 && (
          <div>
            <Etiqueta htmlFor="plantilla-expediente">Plantilla</Etiqueta>
            <select id="plantilla-expediente" value={plantilla.id} onChange={(e) => setPlantillaId(e.target.value)} className={claseCampo}>
              {plantillas.map((p) => <option key={p.id} value={p.id}>{p.nombre}</option>)}
            </select>
          </div>
        )}

        {conIncidencias ? (
          <fieldset>
            <legend className="mb-1.5 text-sm font-semibold">Incidencias a incluir</legend>
            <div className="max-h-60 divide-y divide-borde overflow-y-auto rounded-lg border border-borde">
              <Casilla nombre="Todas las incidencias" total={datos.incidencias.length} marcada={tipos === null} onCambiar={(v) => setTipos(v ? null : [])} fuerte />
              {opciones.map(([tipo, n]) => (
                <Casilla key={tipo} nombre={tipo} total={n} marcada={!!tipos?.includes(tipo)} onCambiar={(v) => alternar(tipo, v)} />
              ))}
            </div>
            {faltaTipo && <p role="status" className="mt-1.5 text-sm font-semibold text-alerta-texto">Elige al menos un tipo de incidencia.</p>}
          </fieldset>
        ) : <p className="text-[14.5px] text-tinta-suave">Esta plantilla no incluye el historial de incidencias.</p>}

        {plantilla.bloques.includes('evaluacion') && (
          <p className="flex gap-2 rounded-lg bg-marca-50 px-3 py-2.5 text-sm text-tinta-suave">
            <Info className="mt-0.5 size-4 shrink-0 text-marca-500" aria-hidden />
            <span>
              <b className="text-tinta">Evaluación y KPIs operativos</b> se exportan completos, como en la Ficha 360
              ({datos.evaluacion.periodo.toLowerCase()}). El filtro de incidencias no los modifica.
            </span>
          </p>
        )}
        {error && <p role="alert" className="rounded-lg bg-critico-fondo px-3 py-2 text-sm text-critico-texto">{error}</p>}
      </div>
      <footer className="flex justify-end gap-3 border-t border-borde px-6 py-4">
        <button type="button" onClick={onCerrar} className={claseBotonSecundario}>Cancelar</button>
        <button type="submit" disabled={ocupado || faltaTipo} className={claseBotonPrimario}>
          {ocupado ? <LoaderCircle className="size-4 animate-spin" aria-hidden /> : <FileDown className="size-4" aria-hidden />} Descargar PDF
        </button>
      </footer>
    </form>
  );
}

function Casilla({ nombre, total, marcada, onCambiar, fuerte }: {
  nombre: string; total: number; marcada: boolean; onCambiar: (v: boolean) => void; fuerte?: boolean;
}) {
  return (
    <label className={`flex items-center gap-2.5 px-3 py-2 text-[14.5px] ${fuerte ? 'bg-superficie-suave font-semibold' : ''}`}>
      <input type="checkbox" checked={marcada} onChange={(e) => onCambiar(e.target.checked)} className={claseCasilla} />
      <span className="min-w-0 flex-1">{nombre}</span>
      <span className="text-[13px] tabular-nums text-tinta-suave">{total}</span>
    </label>
  );
}
