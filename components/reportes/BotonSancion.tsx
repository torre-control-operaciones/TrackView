'use client';

import { useId, useState } from 'react';
import { createPortal } from 'react-dom';
import { FileDown, Gavel, LoaderCircle } from 'lucide-react';
import { plantillasSancionFicha, registrarSancionFicha } from '@/lib/acciones/ficha360';
import { Modal } from '@/components/ficha-360/Modales';
import { Etiqueta, claseBotonFila, claseBotonPrimario, claseBotonSecundario, claseCampo, hoyLocal } from '@/components/ficha-360/comunes';
import {
  MAX_DIAS_SANCION, fechaSancion, fechaTermino, nombreArchivoSancion, type DatosSancion, type PlantillaReporte
} from '@/lib/reportes/plantillas';

/** "Generar sanción" de la Ficha 360: captura los datos, registra la sanción y descarga el documento. */
export function BotonSancion({ noEmpleado, nombre, unidad }: { noEmpleado: string; nombre: string | null; unidad: string | null }) {
  const [abierto, setAbierto] = useState(false);
  const [plantillas, setPlantillas] = useState<PlantillaReporte[] | null>(null);
  const [error, setError] = useState<string | null>(null);

  async function abrir() {
    setAbierto(true);
    setPlantillas(null);
    setError(null);
    try {
      const r = await plantillasSancionFicha();
      if (r.ok) setPlantillas(r.datos);
      else setError(r.error);
    } catch (e) {
      console.error('[sancion]', e);
      setError('No se pudo consultar la plantilla. Revisa tu conexión e intenta de nuevo.');
    }
  }

  return (
    <>
      <button type="button" onClick={abrir} className={claseBotonFila}>
        <Gavel className="mr-1.5 size-4" aria-hidden /> Generar sanción
      </button>
      {abierto && createPortal(
        <Modal abierto titulo="Generar sanción laboral" onCerrar={() => setAbierto(false)}>
          <p className="px-6 pb-3 text-[14.5px] text-tinta-suave">{nombre ?? 'Sin nombre'} · No. {noEmpleado}</p>
          {error && <p role="alert" className="mx-6 mb-6 rounded-lg bg-critico-fondo px-3 py-2 text-sm text-critico-texto">{error}</p>}
          {!error && !plantillas && (
            <p role="status" className="flex items-center gap-2 px-6 pb-6 text-[15px] text-tinta-suave">
              <LoaderCircle className="size-5 animate-spin" aria-hidden /> Consultando plantilla…
            </p>
          )}
          {plantillas && <Formulario noEmpleado={noEmpleado} unidad={unidad} plantillas={plantillas} onCerrar={() => setAbierto(false)} />}
        </Modal>,
        document.body
      )}
    </>
  );
}

function Formulario({ noEmpleado, unidad, plantillas, onCerrar }: {
  noEmpleado: string; unidad: string | null; plantillas: PlantillaReporte[]; onCerrar: () => void;
}) {
  const ids = useId();
  const [plantillaId, setPlantillaId] = useState(plantillas[0].id);
  const [d, setD] = useState({
    motivo: '', puesto: 'Operador Tractocamión Full', unidad: unidad ?? '', fechaEvaluacion: hoyLocal(), fechaInicio: hoyLocal(), dias: ''
  });
  /** Ya guardada: si falla la descarga, reintentar no la registra dos veces. */
  const [registrada, setRegistrada] = useState<DatosSancion | null>(null);
  const [ocupado, setOcupado] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const termino = fechaTermino(d.fechaInicio, Number(d.dias));

  async function generar(e: React.FormEvent) {
    e.preventDefault();
    setOcupado(true);
    setError(null);
    let datos = registrada;
    try {
      // Primero lo que puede fallar por conexión; al final se registra.
      const [{ crearPdfSancion }, logo] = await Promise.all([
        import('@/lib/reportes/pdf-sancion'),
        fetch('/reportes/sodisa.png').then((r) => {
          if (!r.ok) throw new Error(`Logo: ${r.status}`);
          return r.arrayBuffer();
        })
      ]);
      if (!datos) {
        const r = await registrarSancionFicha({ ...d, noEmpleado, dias: Number(d.dias) });
        if (!r.ok) {
          setError(r.error);
          setOcupado(false);
          return;
        }
        datos = r.datos;
        setRegistrada(datos);
      }
      const plantilla = plantillas.find((p) => p.id === plantillaId) ?? plantillas[0];
      crearPdfSancion(datos, plantilla, new Uint8Array(logo)).save(nombreArchivoSancion(datos.folio, datos.trabajador));
      onCerrar();
    } catch (err) {
      console.error('[sancion]', err);
      setError(datos
        ? `La sanción quedó registrada (${datos.folio}), pero no se pudo descargar el documento. Intenta la descarga de nuevo.`
        : 'No se pudo generar la sanción. Revisa tu conexión y, antes de reintentar, verifica que no aparezca ya en Sanción laboral.');
      setOcupado(false);
    }
  }

  const campo = (clave: keyof typeof d, etiqueta: string, props: React.InputHTMLAttributes<HTMLInputElement> = {}) => (
    <div>
      <Etiqueta htmlFor={`${ids}-${clave}`} requerido={props.required}>{etiqueta}</Etiqueta>
      <input id={`${ids}-${clave}`} value={d[clave]} onChange={(e) => setD((v) => ({ ...v, [clave]: e.target.value }))} className={claseCampo} {...props} />
    </div>
  );

  return (
    <form onSubmit={generar} className="flex min-h-0 flex-col">
      <div className="grid gap-4 overflow-y-auto px-6 pb-5">
        {plantillas.length > 1 && (
          <div>
            <Etiqueta htmlFor={`${ids}-plantilla`}>Plantilla</Etiqueta>
            <select id={`${ids}-plantilla`} value={plantillaId} onChange={(e) => setPlantillaId(e.target.value)} className={claseCampo}>
              {plantillas.map((p) => <option key={p.id} value={p.id}>{p.nombre}</option>)}
            </select>
          </div>
        )}
        <fieldset disabled={ocupado || !!registrada} className="grid min-w-0 gap-4">
          {campo('motivo', 'Motivo', { required: true, maxLength: 500, placeholder: 'Ej. Resultado positivo en evaluación toxicológica' })}
          <div className="grid gap-4 sm:grid-cols-2">
            {campo('puesto', 'Puesto', { required: true, maxLength: 80 })}
            {campo('unidad', 'Unidad asignada', { maxLength: 40, placeholder: 'Sin asignar' })}
            {campo('fechaEvaluacion', 'Fecha de evaluación', { type: 'date', required: true })}
            {campo('dias', 'Días de sanción', { type: 'number', required: true, min: 1, max: MAX_DIAS_SANCION, step: 1 })}
            {campo('fechaInicio', 'Fecha de inicio', { type: 'date', required: true })}
            <div>
              <p className="mb-1.5 text-sm font-semibold">Fecha de término</p>
              <output htmlFor={`${ids}-dias ${ids}-fechaInicio`} className="flex h-11 items-center rounded-lg border border-borde bg-fondo px-3 text-[15px] font-semibold">
                {termino ? fechaSancion(termino) : <span className="font-normal text-tinta-suave">Automática</span>}
              </output>
            </div>
          </div>
        </fieldset>
        {error && <p role="alert" className="rounded-lg bg-critico-fondo px-3 py-2 text-sm text-critico-texto">{error}</p>}
      </div>
      <footer className="flex justify-end gap-3 border-t border-borde px-6 py-4">
        <button type="button" onClick={onCerrar} disabled={ocupado} className={claseBotonSecundario}>{registrada ? 'Cerrar' : 'Cancelar'}</button>
        <button type="submit" disabled={ocupado} className={claseBotonPrimario}>
          {ocupado ? <LoaderCircle className="size-4 animate-spin" aria-hidden /> : <FileDown className="size-4" aria-hidden />}
          {registrada ? 'Descargar documento' : 'Generar sanción'}
        </button>
      </footer>
    </form>
  );
}
