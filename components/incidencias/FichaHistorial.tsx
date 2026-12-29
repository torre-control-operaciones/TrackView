'use client';

import { useEffect, useState } from 'react';
import { historialSeguimientos, opcionesPanelSeguimiento } from '@/app/(app)/acciones';
import { Pildora } from '@/components/centro-control/Pildoras';
import { Modal } from '@/components/ficha-360/Modales';
import { fechaHoraCompletaOperacion } from '@/lib/utils/formato';
import { formatearNombreOperador } from '@/lib/utils/nombres';
import {
  SIN_REGISTRO, cronologiaHistorial, fechaCierre, fechaHoraHistorial, type EventoHistorial, type IncidenciaHistorial
} from '@/lib/utils/historial-incidencias';
import { EnlaceMapa, tonoHistorial } from './HistorialIncidencias';

function Seccion({ titulo, children }: { titulo: string; children: React.ReactNode }) {
  return (
    <section className="border-t border-borde py-4">
      <h3 className="text-[16px] font-bold">{titulo}</h3>
      {children}
    </section>
  );
}

function Datos({ filas }: { filas: [etiqueta: string, valor: React.ReactNode][] }) {
  return (
    <dl className="mt-2.5 grid grid-cols-1 gap-x-6 gap-y-2.5 text-[14px] sm:grid-cols-2">
      {filas.map(([etiqueta, valor]) => (
        <div key={etiqueta} className="min-w-0">
          <dt className="text-[13px] text-tinta-suave">{etiqueta}</dt>
          <dd className="break-words font-medium">{valor || SIN_REGISTRO}</dd>
        </div>
      ))}
    </dl>
  );
}

function Nota({ cabeza, estado, children }: { cabeza: string; estado?: string | null; children: React.ReactNode }) {
  return (
    <li className="rounded-lg border border-borde bg-superficie-suave px-3.5 py-2.5 text-[14px]">
      <p className="flex flex-wrap items-center gap-2 text-[13px] text-tinta-suave">
        {cabeza}
        {estado && <Pildora tono="neutro">{estado}</Pildora>}
      </p>
      <p className="mt-1 whitespace-pre-wrap break-words">{children}</p>
    </li>
  );
}

/** Consulta de una incidencia del historial. Solo lectura: no tiene ningún control de captura. */
export function FichaHistorial({ incidencia: i, versionDatos, alCerrar }: {
  incidencia: IncidenciaHistorial; versionDatos: number; alCerrar: () => void;
}) {
  const [eventos, setEventos] = useState<EventoHistorial[] | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let vigente = true;
    Promise.all([historialSeguimientos(i.id), opcionesPanelSeguimiento(i.id)])
      .then(([notas, panel]) => {
        if (!vigente) return;
        if (notas.ok && panel.ok) setEventos(cronologiaHistorial(notas.datos, panel.datos.avances));
        setError(!notas.ok ? notas.error : !panel.ok ? panel.error : null);
      })
      .catch(() => vigente && setError('No se pudo cargar el seguimiento. Revisa tu conexión.'));
    return () => { vigente = false; };
  }, [i.id, versionDatos]);

  const cierre = i.soloRegistro ? 'No aplica (solo registro)'
    : eventos || i.cerradaEn ? fechaHoraCompletaOperacion(fechaCierre(i, eventos ?? [])) : error ? 'No disponible' : 'Cargando…';

  return (
    <Modal abierto titulo={i.folio ?? 'Sin folio'} onCerrar={alCerrar} ancho="max-w-3xl">
      <div tabIndex={0} role="region" aria-label="Detalle de la incidencia" className="overflow-y-auto px-6 pb-4 outline-none">
        <h3 className="text-[16px] font-bold">Datos generales</h3>
        <Datos filas={[
          ['Número de incidencia', i.folio],
          ['Tipo de incidencia', i.tipoCompleto],
          ['Fecha y hora del reporte', fechaHoraHistorial(i)],
          ['Alta en la plataforma', fechaHoraCompletaOperacion(i.creadoEn)],
          ['Estado actual', <Pildora key="e" tono={tonoHistorial[i.estado]}>{i.estado}</Pildora>],
          ...(i.estado === 'Cerrada' ? [['Fecha y hora de cierre', cierre] as [string, React.ReactNode]] : []),
          ['Reportado por', i.reporta],
          ['Nombre de quien reporta', i.reportaNombre],
          ['Operador', formatearNombreOperador(i.operador)]
        ]} />
        <div className="h-4" />
        <Seccion titulo="Datos de la unidad">
          <Datos filas={[
            ['Tracto', i.tracto], ['Remolques', i.remolques.join(', ')], ['Origen', i.origen], ['Destino', i.destino], ['Viaje', i.viajeCodigo]
          ]} />
        </Seccion>
        <Seccion titulo="Datos de ubicación">
          <Datos filas={[['Ubicación reportada', i.ubicacion], ['Coordenadas (abrir en Google Maps)', <EnlaceMapa key="m" incidencia={i} />]]} />
        </Seccion>
        <Seccion titulo="Comentarios y seguimiento">
          <ol className="mt-2.5 grid gap-2">
            <Nota cabeza={`Comentario original · ${fechaHoraHistorial(i)} · Reportado por: ${[i.reporta, i.reportaNombre].filter(Boolean).join(' · ') || SIN_REGISTRO}`}>
              {i.comentarios ?? SIN_REGISTRO}
            </Nota>
            {eventos?.map((e) => (
              <Nota key={e.id} estado={e.estado} cabeza={`${e.origen} · ${fechaHoraCompletaOperacion(e.fecha) ?? SIN_REGISTRO} · ${e.persona ?? SIN_REGISTRO}`}>
                {e.detalle ?? SIN_REGISTRO}
              </Nota>
            ))}
          </ol>
          {error ? <p role="alert" className="mt-2 text-[14px] text-critico-texto">{error}</p>
            : !eventos ? <p className="mt-2 text-[14px] text-tinta-suave">Cargando seguimiento…</p>
              : !eventos.length && <p className="mt-2 text-[14px] text-tinta-suave">Sin seguimientos registrados.</p>}
        </Seccion>
        <Seccion titulo="Observaciones adicionales">
          <Datos filas={[
            ['Prioridad', i.prioridad], ['Área asignada', i.area], ['¿El operador contestó?', i.contesto],
            ['No. de siniestro', i.noSiniestro], ['Ajustador', i.ajustador],
            ['Responsabilidad', i.responsabilidad], ['Generó costo', i.generoCosto]
          ]} />
        </Seccion>
      </div>
    </Modal>
  );
}
