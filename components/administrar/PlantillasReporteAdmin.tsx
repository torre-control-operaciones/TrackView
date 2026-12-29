'use client';

import { useId, useState } from 'react';
import { LoaderCircle, Pencil, Plus, Trash2 } from 'lucide-react';
import { accionActivarPlantilla, accionEliminarPlantilla, accionGuardarPlantilla } from '@/app/(app)/administrar/acciones';
import type { TipoIncidencia } from '@/lib/services/catalogos-reglas';
import {
  BLOQUES_OPERADOR, BLOQUES_REPORTE, FIRMANTES_SANCION, PLANTILLA_ESTANDAR, PLANTILLA_OPERADOR, PLANTILLA_SANCION, bloquesActivos, bloquesTabla, type AlcancePlantilla, type BloqueOperador, type ClaveCampo, type DatosPlantilla, type PlantillaReporte
} from '@/lib/reportes/plantillas';
import {
  EncabezadoTarjeta, Etiqueta, Interruptor, MensajeError, Modal, Pildora, Tarjeta, Vacio, claseBotonFila, claseBotonPrimario,
  claseBotonSecundario, claseCampo, claseTd, claseTh, useAccionAdmin
} from './comunes';

const TODOS_LOS_TIPOS = 'Todos los tipos de incidencia (Por defecto)';
const bloquesOperador = (claves: BloqueOperador[]) => BLOQUES_OPERADOR.filter((b) => claves.includes(b.clave));
const BASES: Record<AlcancePlantilla, PlantillaReporte> = { incidencia: PLANTILLA_ESTANDAR, operador: PLANTILLA_OPERADOR, sancion: PLANTILLA_SANCION };
const claseCasilla = 'size-4 shrink-0 accent-[var(--color-marca-500)]';

/** Pestaña "Plantillas de reporte": diseño de los PDF de incidencia, del expediente del operador y de la sanción laboral. */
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
        descripcion="Definen el contenido de los PDF que se generan desde cada incidencia y desde la Ficha 360 del operador. En incidencias, la plantilla de un tipo específico tiene preferencia sobre la general."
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
                    {p.alcance !== 'incidencia'
                      ? <Pildora tono={p.alcance === 'operador' ? 'exito' : 'critico'}>{p.alcance === 'operador' ? 'Operador' : 'Sanción laboral'}</Pildora>
                      : <Pildora tono={p.tipoCodigo ? 'marca' : 'neutro'}>{p.tipoCodigo ? nombreTipo(p.tipoCodigo) : 'Todos (por defecto)'}</Pildora>}
                  </td>
                  <td className={`${claseTd} text-[13.5px] text-tinta-suave`}>
                    {[
                      ...bloquesActivos(p.campos).map((b) => b.titulo),
                      ...bloquesOperador(p.bloques).map((b) => b.titulo),
                      p.alcance === 'sancion' && 'Datos de la sanción · Nota',
                      p.mostrarSeguimientos && 'Seguimientos', p.incluirFirma && (p.alcance === 'sancion' ? 'Firmas' : 'Firma')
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
        Si hay varias plantillas activas para la misma incidencia, para operadores o para sanciones, al generar el PDF se elige cuál usar. Si ninguna aplica, se usa la estándar.
        {plantillas && (['operador', 'sancion'] as const).some((a) => !plantillas.some((p) => p.alcance === a)) && (
          <> Falta guardar la plantilla de operador o la de sanción laboral; para precargarlas, ejecuta supabase/plantillas_reporte.sql en la base de Operación.</>
        )}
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
  const operador = d.alcance === 'operador';
  const sancion = d.alcance === 'sancion';
  /** Al crear, cambiar el documento parte de su plantilla estándar y conserva el nombre escrito. */
  function cambiarAlcance(alcance: AlcancePlantilla) {
    const { id: _, ...datos } = BASES[alcance];
    setD((v) => ({ ...datos, nombre: v.nombre }));
  }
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
          {texto('nombre', 'Nombre de la plantilla', 80, true, operador ? 'Ej. Expediente para Recursos Humanos' : 'Ej. Percance con aseguradora')}
          <div>
            <Etiqueta htmlFor={`${ids}-alcance`} requerido>Documento</Etiqueta>
            <select id={`${ids}-alcance`} value={d.alcance} disabled={!!plantilla} onChange={(e) => cambiarAlcance(e.target.value as AlcancePlantilla)} className={claseCampo}>
              <option value="incidencia">Reporte de incidencia</option>
              <option value="operador">Expediente de operador</option>
              <option value="sancion">Sanción laboral</option>
            </select>
          </div>
          {d.alcance === 'incidencia' && <div>
            <Etiqueta htmlFor={`${ids}-tipo`} requerido>Aplica a</Etiqueta>
            <select id={`${ids}-tipo`} value={d.tipoCodigo ?? ''} onChange={(e) => cambiar({ tipoCodigo: e.target.value || null })} className={claseCampo}>
              <option value="">{TODOS_LOS_TIPOS}</option>
              {d.tipoCodigo && !tipos.some((t) => t.codigo === d.tipoCodigo) && <option value={d.tipoCodigo}>{d.tipoCodigo} (tipo eliminado)</option>}
              {tipos.map((t) => <option key={t.codigo} value={t.codigo}>{t.descripcion}</option>)}
            </select>
          </div>}
          {texto('titulo', 'Título del documento', 90, true, BASES[d.alcance].titulo)}
          {texto('subtitulo', 'Subtítulo / empresa', 120, false, 'Opcional')}

          {sancion ? <fieldset>
            <legend className="mb-1.5 text-sm font-semibold">Personas que firman</legend>
            <div className="grid gap-3 rounded-lg border border-borde bg-superficie-suave p-3 sm:grid-cols-2">
              {FIRMANTES_SANCION.map((f) => (
                <div key={f.clave}>
                  <Etiqueta htmlFor={`${ids}-${f.clave}`}>{f.puesto}</Etiqueta>
                  <input id={`${ids}-${f.clave}`} maxLength={60} value={d.firmantes[f.clave]} placeholder="Nombre completo"
                    onChange={(e) => cambiar({ firmantes: { ...d.firmantes, [f.clave]: e.target.value } })} className={claseCampo} />
                </div>
              ))}
            </div>
            <p className="mt-1.5 text-[12.5px] text-tinta-suave">
              El nombre del trabajador se toma del operador. El jefe inmediato también aparece como “Nombre del jefe”.
            </p>
          </fieldset> : <fieldset>
            <legend className="mb-1.5 text-sm font-semibold">{operador ? 'Bloques a incluir' : 'Información inicial'}</legend>
            <div className="grid gap-2 sm:grid-cols-2">
              {operador ? BLOQUES_OPERADOR.map((b) => (
                <label key={b.clave} className="flex items-center gap-2.5 rounded-lg border border-borde bg-superficie-suave px-3 py-2.5 text-[14.5px] font-semibold">
                  <input
                    type="checkbox"
                    checked={d.bloques.includes(b.clave)}
                    onChange={(e) => cambiar({ bloques: e.target.checked ? [...d.bloques, b.clave] : d.bloques.filter((c) => c !== b.clave) })}
                    className={claseCasilla}
                  />
                  {b.titulo}
                </label>
              )) : BLOQUES_REPORTE.map((b) => {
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
          </fieldset>}

          <div>
            <Etiqueta htmlFor={`${ids}-pie`}>{sancion ? 'Nota al final del documento' : 'Texto de pie de página'}</Etiqueta>
            <textarea id={`${ids}-pie`} rows={2} maxLength={300} value={d.textoPie} placeholder="Opcional"
              onChange={(e) => cambiar({ textoPie: e.target.value })} className={`${claseCampo} h-auto py-2`} />
          </div>
          <div className="grid gap-2">
            {d.alcance === 'incidencia' && opcion('mostrarSeguimientos', 'Incluir la cronología de seguimientos')}
            {!sancion && opcion('incluirFirma', operador ? 'Incluir espacio para firma del operador y del coordinador' : 'Incluir espacio para firma al final')}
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

const EJEMPLO_OPERADOR: Record<BloqueOperador, string> = {
  generales: 'Teléfono · Nacimiento · Edad · Ingreso · Antigüedad',
  licencia: 'Licencia federal · Vigencia · NSS',
  emergencia: 'Contacto · Parentesco · Teléfono',
  sanciones: 'Folio · Fecha y hora · Motivo',
  evaluacion: 'Incidencias · Seguimientos registrados · Viajes finalizados · 8 KPIs operativos y de telemetría',
  incidencias: 'Folio · Tipo · Fecha y hora · Tracto / Remolques · Ubicación · Prioridad · Estado · No. Siniestro / Costo'
};

const EJEMPLO_SANCION = [
  ['Nombre', 'NOMBRE DEL OPERADOR'], ['Unidad asignada', '000'], ['Número de empleado', '00000'], ['Fecha de ingreso', '22/08/2021'],
  ['Puesto', 'Operador Tractocamión Full'], ['Departamento', 'Transportación'], ['Fecha de evaluación', 'Agosto 06 2026'],
  ['Fecha de inicio', 'Agosto 06 2026'], ['Fecha de término', 'Agosto 09 2026'], ['Número de días', 'Tres'], ['Motivo', 'Motivo de la sanción']
];

/** Hoja en miniatura con la misma estructura que lib/reportes/pdf-incidencia.ts, pdf-operador.ts y pdf-sancion.ts. */
function VistaPrevia({ d }: { d: DatosPlantilla }) {
  const operador = d.alcance === 'operador';
  const sancion = d.alcance === 'sancion';
  const cronologia = [
    ...(d.campos.includes('comentarios') ? [[EJEMPLO.fecha_hora, 'Comentario inicial', '—', EJEMPLO.comentarios]] : []),
    ...(d.mostrarSeguimientos ? [['8 dic, 03:40', 'En sitio', 'Coordinador', 'Primer contacto'], ['8 dic, 06:10', 'Cerrada', 'Coordinador', 'Cierre']] : [])
  ];
  const referencia = operador ? 'OP-000' : 'INC-0000';
  return (
    <div className="flex min-h-[430px] flex-col overflow-hidden border border-borde bg-white text-[8px] leading-tight text-[#0F172A] shadow-md">
      <div className="flex items-start justify-between gap-2 bg-[#0F172A] px-3 py-2.5 text-white">
        <div className="min-w-0">
          <p className="break-words text-[13px] font-bold">{d.titulo || 'Título del documento'}</p>
          {d.subtitulo && <p className="mt-0.5 break-words text-[#BFCDEB]">{d.subtitulo}</p>}
        </div>
        {sancion ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img src="/reportes/sodisa.png" alt="Sodisa" width={64} height={20} className="shrink-0 rounded bg-white p-0.5" />
        ) : <p className="shrink-0 rounded bg-white px-2 py-1 text-center text-[11px] font-bold text-[#1E3A8A]">
          <span className="block text-[6px] font-normal text-tinta-suave">{operador ? 'NO. DE EMPLEADO' : 'FOLIO'}</span>{referencia}
        </p>}
      </div>
      <div className="flex justify-between bg-[#1E3A8A] px-3 py-1 text-white"><b>{d.alcance !== 'incidencia' ? 'NOMBRE DEL OPERADOR' : 'Estado actual: Cerrada'}</b><span>Emitido: 8 dic 2026, 12:00</span></div>
      <div className="grid gap-1.5 px-3 py-2">
        {sancion && (
          <div className="border border-borde">
            <p className="bg-[#1E3A8A] px-1.5 py-0.5 font-bold uppercase text-white">Datos de la sanción</p>
            <dl className="grid gap-y-0.5 px-1.5 py-1">
              {[...EJEMPLO_SANCION, ['Nombre del jefe', d.firmantes.jefe || '—']].map(([nombre, v]) => (
                <div key={nombre} className="grid grid-cols-[90px_1fr]"><dt className="text-tinta-suave">{nombre}</dt><dd className="font-semibold">{v}</dd></div>
              ))}
            </dl>
          </div>
        )}
        {bloquesOperador(d.bloques).map((b) => (
          <div key={b.clave} className="border border-borde">
            <p className="bg-[#1E3A8A] px-1.5 py-0.5 font-bold uppercase text-white">{b.titulo}</p>
            <p className="px-1.5 py-1 text-tinta-suave">{EJEMPLO_OPERADOR[b.clave]}</p>
          </div>
        ))}
        {bloquesTabla(d.campos).map((b) => (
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
        {cronologia.length > 0 && (
          <div>
            <p className="mb-0.5 text-[9.5px] font-bold">Cronología de seguimientos</p>
            <table className="w-full border border-borde text-left">
              <thead className="bg-[#0F172A] text-white">
                <tr>{['#', 'Fecha y hora', 'Estado', 'Usuario', 'Detalle'].map((t) => <th key={t} className="px-1 py-0.5">{t}</th>)}</tr>
              </thead>
              <tbody>
                {cronologia.map((fila, i) => (
                  <tr key={fila[1]} className={i % 2 ? 'bg-superficie-suave' : ''}>
                    {[i + 1, ...fila].map((v, j) => <td key={j} className="px-1 py-0.5">{v}</td>)}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
      {sancion && (
        <>
          <div className="mb-2 flex flex-wrap justify-around gap-x-3 px-3 text-center text-tinta-suave">
            {[['NOMBRE DEL OPERADOR', 'Trabajador'], ...FIRMANTES_SANCION.map((f) => [d.firmantes[f.clave], f.puesto])].map(([nombre, puesto]) => (
              <p key={puesto} className="mt-5 w-32 border-t border-[#0F172A] pt-0.5">{nombre && <span className="block break-words">{nombre}</span>}{puesto}</p>
            ))}
          </div>
          {d.textoPie && <p className="break-words px-3 pb-2">Nota: {d.textoPie}</p>}
        </>
      )}
      {!sancion && d.incluirFirma && (
        <div className="mb-2 mt-6 flex justify-around gap-3 px-3 text-center text-tinta-suave">
          {(operador ? ['Nombre y firma del operador', 'Nombre y firma del coordinador'] : ['Nombre y firma']).map((t) => (
            <p key={t} className="w-32 border-t border-[#0F172A] pt-0.5">{t}</p>
          ))}
        </div>
      )}
      <div className="mt-auto flex justify-between gap-2 border-t border-borde px-3 py-1.5 text-[6.5px] text-tinta-suave">
        <span className="min-w-0 break-words">{!sancion && d.textoPie}</span><span className="shrink-0">{referencia}{d.alcance !== 'incidencia' && ' · Documento generado por TrackView'} · Página 1 de 1</span>
      </div>
    </div>
  );
}
