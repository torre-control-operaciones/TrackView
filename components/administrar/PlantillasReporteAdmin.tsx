'use client';

import { useId, useState } from 'react';
import { LoaderCircle, Pencil, Plus, Trash2 } from 'lucide-react';
import { accionActivarPlantilla, accionEliminarPlantilla, accionGuardarPlantilla } from '@/app/(app)/administrar/acciones';
import type { TipoIncidencia } from '@/lib/services/catalogos-reglas';
import {
  BLOQUES_REPORTE, PLANTILLA_ESTANDAR, bloquesActivos, type ClaveCampo, type DatosPlantilla, type PlantillaReporte
} from '@/lib/reportes/plantillas';
import {
  EncabezadoTarjeta, Etiqueta, Interruptor, MensajeError, Modal, Pildora, Tarjeta, Vacio, claseBotonFila, claseBotonPrimario,
  claseBotonSecundario, claseCampo, claseTd, claseTh, useAccionAdmin
} from './comunes';

const TODOS_LOS_TIPOS = 'Todos los tipos de incidencia (Por defecto)';
const claseCasilla = 'size-4 shrink-0 accent-[var(--color-marca-500)]';

/** Pestaña "Plantillas de reporte": diseño del PDF que se descarga desde cada incidencia. */
export function PlantillasReporteAdmin({ plantillas, tipos }: { plantillas: PlantillaReporte[] | null; tipos: TipoIncidencia[] }) {
  const [editando, setEditando] = useState<PlantillaReporte | 'nueva' | null>(null);
  const { error, pendiente, ejecutar } = useAccionAdmin();
  const nombreTipo = (codigo: string) => tipos.find((t) => t.codigo === codigo)?.descripcion ?? `${codigo} (tipo eliminado)`;

  function eliminar(p: PlantillaReporte) {
    if (!window.confirm(`¿Eliminar la plantilla "${p.nombre}"? Esta acción no se puede deshacer.`)) return;
    ejecutar(() => accionEliminarPlantilla(p.id));
  }

  return (
    <Tarjeta>
      <EncabezadoTarjeta
        titulo="Plantillas de reporte"
        descripcion="Definen el contenido del PDF que se genera desde cada incidencia. La plantilla de un tipo específico tiene preferencia sobre la general."
      >
        {plantillas && (
          <button type="button" onClick={() => setEditando('nueva')} className={claseBotonPrimario}>
            <Plus className="size-4" aria-hidden /> Nueva plantilla
          </button>
        )}
      </EncabezadoTarjeta>
      <div className="px-5 pt-3"><MensajeError error={error} /></div>
      {!plantillas ? (
        <Vacio>
          Falta ejecutar supabase/plantillas_reporte.sql en la base de Operación. Mientras tanto, los reportes usan la plantilla ejecutiva estándar.
        </Vacio>
      ) : !plantillas.length ? <Vacio>No hay plantillas registradas.</Vacio> : (
        <div className="overflow-x-auto">
          <table className="w-full min-w-[860px]">
            <thead className="border-b border-borde bg-superficie-suave">
              <tr>
                <th className={claseTh}>Plantilla</th>
                <th className={claseTh}>Aplica a</th>
                <th className={claseTh}>Contenido</th>
                <th className={claseTh}>Activa</th>
                <th className={`${claseTh} text-right`}>Acciones</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-borde">
              {plantillas.map((p) => (
                <tr key={p.id}>
                  <td className={claseTd}>
                    <p className="font-semibold">{p.nombre}</p>
                    <p className="text-[13px] text-tinta-suave">{p.titulo}</p>
                  </td>
                  <td className={claseTd}>
                    <Pildora tono={p.tipoCodigo ? 'marca' : 'neutro'}>{p.tipoCodigo ? nombreTipo(p.tipoCodigo) : 'Todos (por defecto)'}</Pildora>
                  </td>
                  <td className={`${claseTd} text-[13.5px] text-tinta-suave`}>
                    {[
                      ...bloquesActivos(p.campos).map((b) => b.titulo),
                      p.mostrarSeguimientos && 'Seguimientos', p.incluirFirma && 'Firma'
                    ].filter(Boolean).join(' · ')}
                  </td>
                  <td className={claseTd}>
                    <Interruptor
                      activo={p.activa}
                      alCambiar={(v) => ejecutar(() => accionActivarPlantilla(p.id, v))}
                      etiqueta={`Plantilla ${p.nombre} activa`}
                      deshabilitado={pendiente}
                    />
                  </td>
                  <td className={`${claseTd} text-right`}>
                    <div className="inline-flex gap-2">
                      <button type="button" onClick={() => setEditando(p)} className={claseBotonFila}>
                        <Pencil className="mr-1.5 size-3.5" aria-hidden /> Editar
                      </button>
                      <button type="button" onClick={() => eliminar(p)} disabled={pendiente} aria-label={`Eliminar ${p.nombre}`}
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
      <p className="border-t border-borde px-5 py-3 text-[12.5px] text-tinta-suave">
        Si hay varias plantillas activas para la misma incidencia, al generar el PDF se elige cuál usar. Si ninguna aplica, se usa la ejecutiva estándar.
      </p>
      <Modal
        abierto={!!editando}
        titulo={editando === 'nueva' ? 'Nueva plantilla de reporte' : 'Editar plantilla de reporte'}
        onCerrar={() => setEditando(null)}
        ancho="max-w-5xl"
      >
        {editando && <FormularioPlantilla plantilla={editando === 'nueva' ? null : editando} tipos={tipos} onCerrar={() => setEditando(null)} />}
      </Modal>
    </Tarjeta>
  );
}

function FormularioPlantilla({ plantilla, tipos, onCerrar }: {
  plantilla: PlantillaReporte | null; tipos: TipoIncidencia[]; onCerrar: () => void;
}) {
  const ids = useId();
  const { error, pendiente, ejecutar } = useAccionAdmin();
  const [d, setD] = useState<DatosPlantilla>(() => {
    const { id: _, ...datos } = plantilla ?? { ...PLANTILLA_ESTANDAR, nombre: '' };
    return datos;
  });
  const cambiar = (c: Partial<DatosPlantilla>) => setD((v) => ({ ...v, ...c }));
  const alternar = (claves: ClaveCampo[], activo: boolean) =>
    setD((v) => ({ ...v, campos: activo ? [...new Set([...v.campos, ...claves])] : v.campos.filter((c) => !claves.includes(c)) }));

  function guardar(e: React.FormEvent) {
    e.preventDefault();
    ejecutar(() => accionGuardarPlantilla(plantilla?.id ?? null, d), onCerrar);
  }

  const texto = (clave: 'nombre' | 'titulo' | 'subtitulo', etiqueta: string, max: number, requerido: boolean, ejemplo: string) => (
    <div>
      <Etiqueta htmlFor={`${ids}-${clave}`} requerido={requerido}>{etiqueta}</Etiqueta>
      <input id={`${ids}-${clave}`} required={requerido} minLength={requerido ? 2 : undefined} maxLength={max} value={d[clave]} placeholder={ejemplo}
        onChange={(e) => cambiar({ [clave]: e.target.value })} className={claseCampo} />
    </div>
  );
  const opcion = (clave: 'mostrarSeguimientos' | 'incluirFirma' | 'activa', etiqueta: string) => (
    <label className="flex items-center gap-2.5 text-[14.5px]">
      <input type="checkbox" checked={d[clave]} onChange={(e) => cambiar({ [clave]: e.target.checked })} className={claseCasilla} />
      {etiqueta}
    </label>
  );

  return (
    <form onSubmit={guardar} className="flex min-h-0 flex-col">
      <div className="grid gap-6 overflow-y-auto px-6 pb-5 lg:grid-cols-[minmax(0,1fr)_340px]">
        <div className="grid content-start gap-4">
          {texto('nombre', 'Nombre de la plantilla', 80, true, 'Ej. Percance con aseguradora')}
          <div>
            <Etiqueta htmlFor={`${ids}-tipo`} requerido>Aplica a</Etiqueta>
            <select id={`${ids}-tipo`} value={d.tipoCodigo ?? ''} onChange={(e) => cambiar({ tipoCodigo: e.target.value || null })} className={claseCampo}>
              <option value="">{TODOS_LOS_TIPOS}</option>
              {d.tipoCodigo && !tipos.some((t) => t.codigo === d.tipoCodigo) && <option value={d.tipoCodigo}>{d.tipoCodigo} (tipo eliminado)</option>}
              {tipos.map((t) => <option key={t.codigo} value={t.codigo}>{t.descripcion}</option>)}
            </select>
          </div>
          {texto('titulo', 'Título del documento', 90, true, 'Reporte de incidencia')}
          {texto('subtitulo', 'Subtítulo / empresa', 120, false, 'Opcional')}

          <fieldset>
            <legend className="mb-1.5 text-sm font-semibold">Información inicial</legend>
            <div className="grid gap-2 sm:grid-cols-2">
              {BLOQUES_REPORTE.map((b) => {
                const claves = b.campos.map((c) => c.clave);
                const activos = claves.filter((c) => d.campos.includes(c)).length;
                return (
                  <div key={b.titulo} className="rounded-lg border border-borde bg-superficie-suave px-3 py-2.5">
                    <label className="flex items-center gap-2.5 text-[14.5px] font-semibold">
                      <input
                        type="checkbox"
                        checked={activos === claves.length}
                        ref={(el) => { if (el) el.indeterminate = activos > 0 && activos < claves.length; }}
                        onChange={(e) => alternar(claves, e.target.checked)}
                        className={claseCasilla}
                      />
                      {b.titulo}
                    </label>
                    {claves.length > 1 && (
                      <div className="mt-1.5 grid gap-1 pl-[26px]">
                        {b.campos.map((c) => (
                          <label key={c.clave} className="flex items-center gap-2 text-[13.5px]">
                            <input type="checkbox" checked={d.campos.includes(c.clave)} onChange={(e) => alternar([c.clave], e.target.checked)} className={claseCasilla} />
                            {c.nombre}
                          </label>
                        ))}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          </fieldset>

          <div>
            <Etiqueta htmlFor={`${ids}-pie`}>Texto de pie de página</Etiqueta>
            <textarea id={`${ids}-pie`} rows={2} maxLength={300} value={d.textoPie} placeholder="Opcional"
              onChange={(e) => cambiar({ textoPie: e.target.value })} className={`${claseCampo} h-auto py-2`} />
          </div>
          <div className="grid gap-2">
            {opcion('mostrarSeguimientos', 'Incluir la cronología de seguimientos')}
            {opcion('incluirFirma', 'Incluir espacio para firma al final')}
            {opcion('activa', 'Plantilla activa')}
          </div>
        </div>

        <div className="lg:sticky lg:top-0 lg:self-start">
          <p className="mb-1.5 text-sm font-semibold">Vista previa</p>
          <VistaPrevia d={d} />
          <p className="mt-1.5 text-[12.5px] text-tinta-suave">Estructura con datos de ejemplo.</p>
        </div>
      </div>
      {error && <div className="px-6 pb-4"><MensajeError error={error} /></div>}
      <footer className="flex justify-end gap-3 border-t border-borde px-6 py-4">
        <button type="button" onClick={onCerrar} className={claseBotonSecundario}>Cancelar</button>
        <button type="submit" disabled={pendiente} className={claseBotonPrimario}>
          {pendiente && <LoaderCircle className="size-4 animate-spin" aria-hidden />}
          {plantilla ? 'Guardar cambios' : 'Crear plantilla'}
        </button>
      </footer>
    </form>
  );
}

const EJEMPLO: Record<ClaveCampo, string> = {
  tipo: 'Percance', fecha_hora: '8 dic 2026, 03:30', prioridad: 'Crítica', area: 'Seguridad', reporta: 'Operador', contesto: 'Sí',
  operador: 'NOMBRE DEL OPERADOR', no_empleado: '0000', tracto: 'T-000', remolques: 'R-0000',
  ubicacion: 'Carretera, municipio', coordenadas: '19.0000, -99.0000',
  no_siniestro: 'KA00L000000', ajustador: 'Nombre del ajustador', responsabilidad: 'Afectado', genero_costo: 'Sin costo',
  comentarios: 'Descripción inicial de lo ocurrido.'
};

/** Hoja en miniatura con la misma estructura que lib/reportes/pdf-incidencia.ts. */
function VistaPrevia({ d }: { d: DatosPlantilla }) {
  return (
    <div className="flex min-h-[430px] flex-col overflow-hidden border border-borde bg-white text-[8px] leading-tight text-[#0F172A] shadow-md">
      <div className="flex items-start justify-between gap-2 bg-[#0F172A] px-3 py-2.5 text-white">
        <div className="min-w-0">
          <p className="break-words text-[13px] font-bold">{d.titulo || 'Título del documento'}</p>
          {d.subtitulo && <p className="mt-0.5 break-words text-[#BFCDEB]">{d.subtitulo}</p>}
        </div>
        <p className="shrink-0 rounded bg-white px-2 py-1 text-center text-[11px] font-bold text-[#1E3A8A]">
          <span className="block text-[6px] font-normal text-tinta-suave">FOLIO</span>INC-0000
        </p>
      </div>
      <div className="flex justify-between bg-[#1E3A8A] px-3 py-1 text-white"><b>Estado actual: Cerrada</b><span>Emitido: 8 dic 2026, 12:00</span></div>
      <div className="grid gap-1.5 px-3 py-2">
        {bloquesActivos(d.campos).map((b) => (
          <div key={b.titulo} className="border border-borde">
            <p className="bg-[#1E3A8A] px-1.5 py-0.5 font-bold uppercase text-white">{b.titulo}</p>
            <dl className="grid grid-cols-2 gap-x-2 gap-y-0.5 px-1.5 py-1">
              {b.campos.map((c) => (
                <div key={c.clave} className={c.ancho ? 'col-span-2' : ''}>
                  <dt className="inline text-tinta-suave">{c.nombre}: </dt><dd className="inline font-semibold">{EJEMPLO[c.clave]}</dd>
                </div>
              ))}
            </dl>
          </div>
        ))}
        {d.mostrarSeguimientos && (
          <div>
            <p className="mb-0.5 text-[9.5px] font-bold">Cronología de seguimientos</p>
            <table className="w-full border border-borde text-left">
              <thead className="bg-[#0F172A] text-white">
                <tr>{['#', 'Fecha y hora', 'Estado', 'Usuario', 'Detalle'].map((t) => <th key={t} className="px-1 py-0.5">{t}</th>)}</tr>
              </thead>
              <tbody>
                <tr><td className="px-1 py-0.5">1</td><td className="px-1">8 dic, 03:40</td><td className="px-1">En sitio</td><td className="px-1">Coordinador</td><td className="px-1">Primer contacto</td></tr>
                <tr className="bg-superficie-suave"><td className="px-1 py-0.5">2</td><td className="px-1">8 dic, 06:10</td><td className="px-1">Cerrada</td><td className="px-1">Coordinador</td><td className="px-1">Cierre</td></tr>
              </tbody>
            </table>
          </div>
        )}
      </div>
      {d.incluirFirma && <p className="mx-auto mb-2 mt-6 w-32 border-t border-[#0F172A] pt-0.5 text-center text-tinta-suave">Nombre y firma</p>}
      <div className="mt-auto flex justify-between gap-2 border-t border-borde px-3 py-1.5 text-[6.5px] text-tinta-suave">
        <span className="min-w-0 break-words">{d.textoPie}</span><span className="shrink-0">INC-0000 · Página 1 de 1</span>
      </div>
    </div>
  );
}
