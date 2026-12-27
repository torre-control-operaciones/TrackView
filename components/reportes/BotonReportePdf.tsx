'use client';

import { useState } from 'react';
import { createPortal } from 'react-dom';
import { FileDown, FileSpreadsheet, LoaderCircle } from 'lucide-react';
import { reporteEvento, reporteIncidencia } from '@/app/(app)/acciones';
import { Modal } from '@/components/ficha-360/Modales';
import { nombreArchivo, type DatosReporte, type PlantillaReporte } from '@/lib/reportes/plantillas';

type Consulta = { datos: DatosReporte; plantillas: PlantillaReporte[] };

/**
 * Descarga el reporte PDF de la incidencia con datos recién consultados. Si
 * hay varias plantillas activas para su tipo, pregunta cuál usar. El segundo
 * botón descarga el formato de evento en Excel, editable.
 */
export function BotonReportePdf({ incidenciaId, folio }: { incidenciaId: string; folio: string | null }) {
  const [ocupado, setOcupado] = useState<'pdf' | 'excel' | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [eleccion, setEleccion] = useState<Consulta | null>(null);

  async function descargar(datos: DatosReporte, plantilla: PlantillaReporte) {
    const { crearPdfIncidencia } = await import('@/lib/reportes/pdf-incidencia');
    crearPdfIncidencia(datos, plantilla).save(nombreArchivo(datos.folio, datos.operador));
  }

  async function ejecutar(tarea: () => Promise<void>, formato: 'pdf' | 'excel' = 'pdf') {
    setOcupado(formato);
    setError(null);
    try {
      await tarea();
    } catch (e) {
      console.error(`[reporte ${formato}]`, e);
      setError('No se pudo generar el reporte. Revisa tu conexión e intenta de nuevo.');
    } finally {
      setOcupado(null);
    }
  }

  const generar = () => ejecutar(async () => {
    const r = await reporteIncidencia(incidenciaId);
    if (!r.ok) setError(r.error);
    else if (r.datos.plantillas.length > 1) setEleccion(r.datos);
    else await descargar(r.datos.datos, r.datos.plantillas[0]);
  });

  const generarExcel = () => ejecutar(async () => {
    const logo = async (nombre: string) => {
      const r = await fetch(`/reportes/${nombre}.png`);
      if (!r.ok) throw new Error(`Logotipo ${nombre}: ${r.status}`);
      return r.arrayBuffer();
    };
    const [r, { crearExcelEvento }, sodisa, kimberly] = await Promise.all([
      reporteEvento(incidenciaId), import('@/lib/reportes/excel-evento'), logo('sodisa'), logo('kimberly-clark')
    ]);
    if (!r.ok) return setError(r.error);
    const url = URL.createObjectURL(new Blob([await crearExcelEvento(r.datos, { sodisa, kimberly })], {
      type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'
    }));
    const enlace = document.createElement('a');
    enlace.href = url;
    enlace.download = nombreArchivo(r.datos.folio, r.datos.operador.nombre).replace(/pdf$/, 'xlsx');
    enlace.click();
    setTimeout(() => URL.revokeObjectURL(url), 60_000);
  }, 'excel');

  const cerrar = () => { setEleccion(null); setError(null); };

  return (
    // La fila de la tabla también responde a clic, Enter y espacio: aquí no debe seleccionarse.
    <span className="inline-flex shrink-0 gap-1.5" onClick={(e) => e.stopPropagation()} onKeyDown={(e) => { if (e.key !== 'Escape') e.stopPropagation(); }}>
      <button
        type="button"
        onClick={generar}
        disabled={!!ocupado}
        title="Generar reporte PDF"
        aria-label={`Generar reporte PDF${folio ? ` de ${folio}` : ''}`}
        aria-busy={ocupado === 'pdf'}
        className="grid size-9 place-items-center rounded-lg border border-borde bg-superficie text-marca-500 hover:bg-marca-50 disabled:opacity-60"
      >
        {ocupado === 'pdf' ? <LoaderCircle className="size-4 animate-spin" aria-hidden /> : <FileDown className="size-4" aria-hidden />}
      </button>
      <button
        type="button"
        onClick={generarExcel}
        disabled={!!ocupado}
        title="Descargar reporte en Excel"
        aria-label={`Descargar reporte en Excel${folio ? ` de ${folio}` : ''}`}
        aria-busy={ocupado === 'excel'}
        className="grid size-9 place-items-center rounded-lg border border-borde bg-superficie text-exito-texto hover:bg-marca-50 disabled:opacity-60"
      >
        {ocupado === 'excel' ? <LoaderCircle className="size-4 animate-spin" aria-hidden /> : <FileSpreadsheet className="size-4" aria-hidden />}
      </button>
      {(eleccion || error) && createPortal(
        <Modal abierto titulo="Generar reporte" onCerrar={cerrar} ancho="max-w-md">
          <div className="overflow-y-auto px-6 pb-6">
            {error && <p role="alert" className="mb-3 rounded-lg bg-critico-fondo px-3 py-2 text-sm text-critico-texto">{error}</p>}
            {eleccion && (
              <>
                <p className="text-[14.5px] text-tinta-suave">Hay varias plantillas activas para esta incidencia. Elige cuál usar:</p>
                <div className="mt-3 grid gap-2">
                  {eleccion.plantillas.map((p) => (
                    <button
                      key={p.id}
                      type="button"
                      data-foco
                      disabled={!!ocupado}
                      onClick={() => ejecutar(async () => { await descargar(eleccion.datos, p); setEleccion(null); })}
                      className="flex items-center gap-3 rounded-lg border border-borde bg-superficie px-3.5 py-2.5 text-left hover:border-marca-500 hover:bg-marca-50 disabled:opacity-60"
                    >
                      <FileDown className="size-5 shrink-0 text-marca-500" aria-hidden />
                      <span className="min-w-0">
                        <span className="block text-[15px] font-semibold">{p.nombre}</span>
                        <span className="block truncate text-[13px] text-tinta-suave">{p.titulo}</span>
                      </span>
                    </button>
                  ))}
                </div>
              </>
            )}
          </div>
        </Modal>,
        document.body
      )}
    </span>
  );
}
