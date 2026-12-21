'use client';

import { useState, useTransition } from 'react';
import { Download, FileSpreadsheet, Upload } from 'lucide-react';
import { Modal } from '@/components/ficha-360/Modales';
import { importarOperadoresAccion, registrarOperadorAccion } from '@/lib/acciones/operadores';
import { mapearFilasArchivo, type ResumenImportacion } from '@/lib/utils/operadores-import';

export type PestanaOperadores = 'nuevo' | 'importar';

const ESTILO_CAMPO = 'mt-1 h-11 w-full rounded-lg border border-borde bg-superficie px-3 text-[15px] outline-none focus:border-marca-500 focus:ring-2 focus:ring-marca-100';
const BOTON_PRIMARIO = 'inline-flex h-10 items-center gap-1.5 rounded-lg bg-marca-500 px-4 text-sm font-semibold text-white hover:bg-marca-600 disabled:opacity-60';
const BOTON_SECUNDARIO = 'inline-flex h-10 items-center gap-1.5 rounded-lg border border-borde bg-superficie px-4 text-sm font-semibold text-marca-500 hover:border-marca-500 disabled:opacity-60';

/** Modal "Nuevo operador / Importar archivo" de Bitácoras. */
export function ModalOperadores({ pestana, onPestana, onCerrar, onAviso }: {
  pestana: PestanaOperadores | null;
  onPestana: (p: PestanaOperadores) => void;
  onCerrar: () => void;
  onAviso: (texto: string) => void;
}) {
  return (
    <Modal abierto={!!pestana} titulo="Operadores" onCerrar={onCerrar} ancho="max-w-xl">
      <div role="tablist" aria-label="Forma de registro" className="mx-6 flex gap-1 rounded-lg bg-superficie-suave p-1">
        {([['nuevo', 'Nuevo operador'], ['importar', 'Importar archivo']] as const).map(([id, texto]) => (
          <button
            key={id}
            type="button"
            role="tab"
            aria-selected={pestana === id}
            onClick={() => onPestana(id)}
            className={`h-9 flex-1 rounded-md text-sm font-semibold ${pestana === id ? 'bg-superficie text-marca-600 shadow-sm' : 'text-tinta-suave hover:text-tinta'}`}
          >
            {texto}
          </button>
        ))}
      </div>
      {pestana === 'nuevo' && <NuevoOperador onCerrar={onCerrar} onAviso={onAviso} />}
      {pestana === 'importar' && <ImportarArchivo onAviso={onAviso} />}
    </Modal>
  );
}

function NuevoOperador({ onCerrar, onAviso }: { onCerrar: () => void; onAviso: (t: string) => void }) {
  const [nombre, setNombre] = useState('');
  const [noEmpleado, setNoEmpleado] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [guardando, iniciar] = useTransition();

  const guardar = (e: React.FormEvent) => {
    e.preventDefault();
    if (!nombre.trim()) return setError('El nombre del operador es obligatorio.');
    setError(null);
    iniciar(async () => {
      const r = await registrarOperadorAccion(nombre, noEmpleado.trim() || null);
      if (!r.ok) return setError(r.error);
      onAviso('Operador registrado');
      onCerrar();
    });
  };

  return (
    <form onSubmit={guardar} className="space-y-4 px-6 pb-6 pt-4" noValidate>
      <label className="block text-sm font-semibold text-tinta">
        Nombre del operador <span className="text-critico-texto" aria-hidden>*</span>
        <input value={nombre} onChange={(e) => setNombre(e.target.value)} required maxLength={120}
          aria-invalid={!!error && !nombre.trim()} placeholder="Ej. GARCIA RIOS DANIEL" className={ESTILO_CAMPO} />
      </label>
      <label className="block text-sm font-semibold text-tinta">
        No. de empleado <span className="font-normal text-tinta-suave">(opcional)</span>
        <input value={noEmpleado} onChange={(e) => setNoEmpleado(e.target.value)} inputMode="numeric" maxLength={9}
          placeholder="Ej. 74355" className={ESTILO_CAMPO} />
      </label>
      {error && <p role="alert" className="text-sm font-semibold text-critico-texto">{error}</p>}
      <div className="flex justify-end gap-2">
        <button type="button" onClick={onCerrar} className={BOTON_SECUNDARIO}>Cancelar</button>
        <button type="submit" disabled={guardando} className={BOTON_PRIMARIO}>{guardando ? 'Guardando…' : 'Guardar operador'}</button>
      </div>
    </form>
  );
}

/** Primera hoja del archivo -> filas (encabezado -> valor). Las fechas llegan como Date. */
async function leerArchivo(archivo: File): Promise<Record<string, unknown>[]> {
  const XLSX = await import('xlsx');
  const libro = /\.csv$/i.test(archivo.name)
    ? XLSX.read(await archivo.text(), { type: 'string', raw: true })
    : XLSX.read(await archivo.arrayBuffer(), { type: 'array', cellDates: true });
  const hoja = libro.Sheets[libro.SheetNames[0]];
  return hoja ? XLSX.utils.sheet_to_json<Record<string, unknown>>(hoja, { raw: true, defval: '' }) : [];
}

async function descargarReporte(resumen: ResumenImportacion, formato: 'xlsx' | 'csv') {
  const XLSX = await import('xlsx');
  const hoja = XLSX.utils.json_to_sheet(resumen.ausentes.map((a) => ({
    'No. Empleado': a.noEmpleado, Operador: a.operador, Estatus: a.estatus, 'Fecha de ingreso': a.fechaIngreso ?? ''
  })), { header: ['No. Empleado', 'Operador', 'Estatus', 'Fecha de ingreso'] });
  const libro = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(libro, hoja, 'Ausentes en archivo');
  XLSX.writeFile(libro, `operadores-en-base-no-en-archivo-${new Date().toISOString().slice(0, 10)}.${formato}`, { bookType: formato });
}

function ImportarArchivo({ onAviso }: { onAviso: (t: string) => void }) {
  const [archivo, setArchivo] = useState<File | null>(null);
  const [resumen, setResumen] = useState<ResumenImportacion | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [procesando, iniciar] = useTransition();

  const procesar = () => {
    if (!archivo) return setError('Elige un archivo .csv, .xlsx o .xls.');
    setError(null);
    setResumen(null);
    iniciar(async () => {
      let filas;
      try {
        filas = mapearFilasArchivo(await leerArchivo(archivo));
      } catch {
        return setError('No se pudo leer el archivo. Verifica que sea .csv, .xlsx o .xls.');
      }
      if (!filas.some((f) => f.OPERADOR)) return setError('No se encontró la columna OPERADOR / Nombre en la primera hoja.');
      const r = await importarOperadoresAccion(filas);
      if (!r.ok) return setError(r.error);
      setResumen(r.datos);
      onAviso(`${r.datos.agregados} operadores agregados`);
    });
  };

  return (
    <div className="space-y-4 px-6 pb-6 pt-4">
      <p className="text-sm text-tinta-suave">
        Columnas reconocidas: <b>No. Empleado</b> y <b>Operador / Nombre</b>, más las opcionales del catálogo (teléfono, fecha de ingreso,
        licencia, NSS…). Solo se agregan operadores nuevos: si el nombre o el No. de empleado ya existen, la fila se omite.
      </p>
      <label className="flex cursor-pointer items-center gap-3 rounded-lg border border-dashed border-borde px-4 py-4 hover:border-marca-500">
        <FileSpreadsheet className="size-6 shrink-0 text-marca-500" aria-hidden />
        <span className="min-w-0 flex-1 truncate text-sm font-semibold">{archivo?.name ?? 'Elegir archivo .csv, .xlsx o .xls'}</span>
        <input type="file" className="sr-only" accept=".csv,.xlsx,.xls"
          onChange={(e) => { setArchivo(e.target.files?.[0] ?? null); setResumen(null); setError(null); }} />
      </label>
      {error && <p role="alert" className="text-sm font-semibold text-critico-texto">{error}</p>}
      <div className="flex justify-end">
        <button type="button" onClick={procesar} disabled={procesando || !archivo} className={BOTON_PRIMARIO}>
          <Upload className="size-4" aria-hidden /> {procesando ? 'Procesando…' : 'Importar'}
        </button>
      </div>

      {resumen && (
        <section aria-live="polite" className="space-y-3 border-t border-borde pt-4">
          <dl className="grid grid-cols-3 gap-2 text-center">
            <Dato titulo="Nuevos agregados" valor={resumen.agregados} clase="bg-exito-fondo text-exito-texto" />
            <Dato titulo="Omitidos por ya existir" valor={resumen.omitidos.length} clase="bg-alerta-fondo text-alerta-texto" />
            <Dato titulo="En base, ausentes en el archivo" valor={resumen.ausentes.length} clase="bg-superficie-suave text-tinta" />
          </dl>
          {resumen.ausentes.length > 0 && (
            <details className="text-sm">
              <summary className="cursor-pointer font-semibold text-tinta-suave">
                Ver ausentes en el archivo ({resumen.ausentes.length.toLocaleString('es-MX')})
              </summary>
              <ul className="mt-2 max-h-40 divide-y divide-borde-suave overflow-y-auto">
                {resumen.ausentes.map((a) => (
                  <li key={`${a.noEmpleado}:${a.operador}`} className="flex items-center justify-between gap-3 py-1.5">
                    <span className="min-w-0">
                      <span className="font-semibold text-tinta">{a.operador || 'Sin nombre'}</span>
                      {a.noEmpleado && <span className="text-tinta-suave"> · No. {a.noEmpleado}</span>}
                    </span>
                    <span className="shrink-0 text-xs font-semibold text-tinta-suave">{a.estatus}</span>
                  </li>
                ))}
              </ul>
            </details>
          )}
          {resumen.ausentes.length > 0 && (
            <div className="flex flex-wrap justify-end gap-2">
              <button type="button" onClick={() => descargarReporte(resumen, 'csv')} className={BOTON_SECUNDARIO}>
                <Download className="size-4" aria-hidden /> .csv
              </button>
              <button type="button" onClick={() => descargarReporte(resumen, 'xlsx')} className={BOTON_PRIMARIO}>
                <Download className="size-4" aria-hidden /> Descargar reporte (.xlsx)
              </button>
            </div>
          )}
        </section>
      )}
    </div>
  );
}

function Dato({ titulo, valor, clase }: { titulo: string; valor: number; clase: string }) {
  return (
    <div className={`rounded-lg px-2 py-3 ${clase}`}>
      <dt className="text-xs font-semibold">{titulo}</dt>
      <dd className="text-2xl font-bold tabular-nums">{valor.toLocaleString('es-MX')}</dd>
    </div>
  );
}
