'use client';

import { useState } from 'react';
import { ArrowRight, Clock, FileText, Settings, User } from 'lucide-react';
import { horaOperacion } from '@/lib/utils/formato';
import type { TipoAlerta } from '@/lib/types/dominio';
import { Pildora, tonoAlerta, tonoEstado } from './Pildoras';
import { PanelSeguimiento } from './PanelSeguimiento';
import { CajaTiempoArea } from './TiempoArea';
import { BotonEstado } from './BotonEstado';
import { OtrasAlertas } from './OtrasAlertas';
import type { IncidenciaConAlerta } from './CentroControl';
import { BotonReportePdf } from '@/components/reportes/BotonReportePdf';
import { formatearNombreOperador } from '@/lib/utils/nombres';

const CAJA_ALERTA: Record<TipoAlerta, { caja: string; titulo: string; texto: string; encabezado: string }> = {
  por_vencer: {
    caja: 'border-[#efd38f] bg-alerta-fondo', titulo: 'text-alerta-texto', texto: 'text-tinta',
    encabezado: 'Seguimiento por vencer'
  },
  vencido: {
    caja: 'border-critico-borde bg-critico-fondo', titulo: 'text-critico-texto', texto: 'text-tinta',
    encabezado: 'Seguimiento vencido'
  },
  critica_sin_area: {
    caja: 'border-critico-borde bg-critico-fondo', titulo: 'text-critico-texto', texto: 'text-tinta',
    encabezado: 'Crítica sin área asignada'
  },
  en_plazo: {
    caja: 'border-borde bg-superficie-suave', titulo: 'text-tinta', texto: 'text-tinta',
    encabezado: 'Seguimiento en plazo'
  },
  solo_registro: {
    caja: 'border-borde bg-superficie-suave', titulo: 'text-tinta-suave', texto: 'text-tinta',
    encabezado: 'Sin tiempo de seguimiento'
  }
};

function Siniestro({ i }: { i: IncidenciaConAlerta }) {
  const campos = [
    ['No. de siniestro', i.noSiniestro],
    ['Ajustador', i.ajustador],
    ['Responsabilidad', i.responsabilidad],
    ['Generó costo', i.generoCosto]
  ].filter(([, v]) => v) as [string, string][];
  if (!campos.length) return null;
  return (
    <section className="mt-3 rounded-[10px] border border-borde bg-superficie-suave px-3 py-2.5" aria-label="Siniestro y aseguradora">
      <p className="flex items-center gap-2 text-[13.5px] font-semibold">
        <FileText className="size-4 text-tinta-suave" aria-hidden />
        Siniestro / aseguradora
      </p>
      <dl className="mt-1.5 grid grid-cols-2 gap-x-3 gap-y-1 text-[12.5px]">
        {campos.map(([k, v]) => (
          <div key={k} className="min-w-0">
            <dt className="text-tinta-suave">{k}</dt>
            <dd className="truncate font-medium" title={v}>{v}</dd>
          </div>
        ))}
      </dl>
    </section>
  );
}

const VACIO_OTRAS = 'No hay otras incidencias vencidas o críticas abiertas.';

export function DetalleIncidencia({ incidencia: i, ahora, puedeEditar, versionDatos, otrasAlertas, alSeleccionar }: {
  incidencia: IncidenciaConAlerta | null;
  ahora: Date;
  puedeEditar: boolean;
  versionDatos: number;
  /** Otras incidencias abiertas vencidas o críticas (sin la seleccionada). */
  otrasAlertas: IncidenciaConAlerta[];
  alSeleccionar: (id: string) => void;
}) {
  const [verSeguimiento, setVerSeguimiento] = useState(false);

  if (!i) {
    return (
      <aside className="flex min-h-[240px] flex-col overflow-y-auto rounded-[12px] border border-borde bg-superficie p-4 shadow-[0_4px_16px_rgba(6,18,36,0.08)] lg:max-h-[calc(100vh-2rem)]">
        <p className="grid flex-1 place-items-center text-center text-[14px] text-tinta-suave">Selecciona una incidencia para ver su detalle.</p>
        <OtrasAlertas alertas={otrasAlertas} alSeleccionar={alSeleccionar} vacio={VACIO_OTRAS} />
      </aside>
    );
  }

  const caja = i.alerta ? CAJA_ALERTA[i.alerta.tipo] : null;
  const limite = horaOperacion(i.proximoSeguimiento, ahora);
  const ultimo = horaOperacion(i.ultimoSeguimientoFecha, ahora);

  return (
    <aside
      aria-label="Detalle de la incidencia"
      className="flex flex-col rounded-[12px] border border-borde bg-superficie shadow-[0_4px_16px_rgba(6,18,36,0.08)] lg:max-h-[calc(100vh-2rem)]"
    >
      {/* Contenido: se desplaza dentro de la tarjeta si no cabe; el botón queda siempre visible abajo. */}
      <div className="min-h-0 flex-1 overflow-y-auto px-3.5 pb-3 pt-4">
        <div className="flex items-start justify-between gap-2">
          <h2 className="min-w-0 text-[19px] font-bold leading-tight tracking-[-0.01em] xl:text-[21px]">
            {i.folio ?? 'Sin folio'}{i.tipo ? ` · ${i.tipo}` : ''}
          </h2>
          <BotonReportePdf key={i.id} incidenciaId={i.id} folio={i.folio} />
        </div>
        <div className="mt-1.5">
          <Pildora tono={tonoEstado[i.estadoVisual]} className="rounded-lg px-2 py-0.5 text-[13px]">{i.estadoVisual}</Pildora>
        </div>

        {i.situacion && <p className="mt-2 text-[13.5px]"><span className="text-tinta-suave">Situación: </span><span className="font-semibold">{i.situacion}</span></p>}

        <p className="mt-2 flex flex-wrap items-center gap-x-1.5 gap-y-0.5 text-[13.5px]">
          <User className="size-4 shrink-0 text-tinta-suave" strokeWidth={1.75} aria-hidden />
          <span>{formatearNombreOperador(i.operador) ?? 'Operador sin registrar'}</span>
          {i.unidad && <><span className="text-tinta-suave">·</span><span>{i.unidad}</span></>}
        </p>

        <p
          className={`mt-2.5 flex items-center gap-2.5 rounded-lg px-3 py-2 text-[14px] ${
            i.areaEscalamiento ? 'bg-neutro-pildora/70' : 'bg-critico-fondo text-critico-texto'
          }`}
        >
          <Settings className="size-4 shrink-0" strokeWidth={1.75} aria-hidden />
          {i.areaEscalamiento ? `Área asignada: ${i.areaEscalamiento}` : 'Sin área asignada'}
        </p>
        <CajaTiempoArea incidencia={i} ahora={ahora} className="mt-2" />
        <BotonEstado key={`estado-${i.id}`} incidencia={i} className="mt-2" />

        {i.alerta && caja && (
          <section className={`mt-3 rounded-[10px] border px-3 pb-3 pt-2.5 ${caja.caja}`} aria-label="Alerta de seguimiento">
            <p className={`flex items-center gap-2 text-[16px] font-bold leading-tight xl:text-[17px] ${caja.titulo}`}>
              <Clock className="size-5 shrink-0" strokeWidth={2} aria-hidden />
              {caja.encabezado}
            </p>
            <div className="mt-1.5 pl-7">
              <Pildora tono={tonoAlerta[i.alerta.tipo]} className={`rounded-lg px-2.5 py-0.5 text-[14px] ${
                i.alerta.tipo === 'por_vencer' ? '!bg-alerta-pildora' : i.alerta.tipo === 'en_plazo' || i.alerta.tipo === 'solo_registro' ? '' : '!bg-critico-borde/70'
              }`}>
                {i.alerta.texto}
              </Pildora>
            </div>
            <dl className={`mt-1.5 space-y-0.5 pl-7 text-[13.5px] ${caja.texto}`}>
              <div><dt className="inline">Hora límite: </dt><dd className="inline">{i.alerta.tipo === 'solo_registro' ? 'No aplica (solo registro)' : limite ?? 'Sin definir'}</dd></div>
              <div><dt className="inline">Último seguimiento: </dt><dd className="inline">{ultimo ?? 'Sin registro'}</dd></div>
            </dl>
            {i.ultimoSeguimientoTexto && (
              <p className="mt-1.5 line-clamp-2 pl-7 text-[12.5px] text-tinta-suave" title={i.ultimoSeguimientoTexto}>
                “{i.ultimoSeguimientoTexto}”
              </p>
            )}
          </section>
        )}

        <Siniestro i={i} />
        <OtrasAlertas alertas={otrasAlertas} alSeleccionar={alSeleccionar} vacio={VACIO_OTRAS} />
      </div>

      <div className="shrink-0 border-t border-borde-suave px-3.5 pb-3 pt-3">
        <button
          type="button"
          onClick={() => setVerSeguimiento(true)}
          className="flex h-11 w-full items-center justify-center gap-2.5 rounded-lg bg-marca-500 text-[16.5px] font-medium text-white shadow-[0_2px_8px_rgba(0,72,240,0.3)] transition-colors hover:bg-marca-600"
        >
          Ver seguimiento
          <ArrowRight className="size-5" strokeWidth={2.25} aria-hidden />
        </button>
        <p className="mt-2 text-center text-[12px] text-tinta-suave">Consulta el historial y registra una actualización.</p>
      </div>

      {verSeguimiento && (
        <PanelSeguimiento
          incidencia={i}
          puedeEditar={puedeEditar}
          versionDatos={versionDatos}
          alCerrar={() => setVerSeguimiento(false)}
        />
      )}
    </aside>
  );
}
