'use client';

import { useState } from 'react';
import { ArrowRight, Clock, FileText, Settings, User } from 'lucide-react';
import { horaOperacion } from '@/lib/utils/formato';
import type { TipoAlerta } from '@/lib/types/dominio';
import { Pildora, tonoAlerta, tonoEstado } from './Pildoras';
import { PanelSeguimiento } from './PanelSeguimiento';
import type { IncidenciaConAlerta } from './CentroControl';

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
  }
};

/** Datos de aseguradora / siniestro; no se muestra si la incidencia no tiene ninguno. */
export function Siniestro({ i }: {
  i: Pick<IncidenciaConAlerta, 'noSiniestro' | 'ajustador' | 'responsabilidad' | 'generoCosto'>;
}) {
  const campos = [
    ['No. de siniestro', i.noSiniestro],
    ['Ajustador', i.ajustador],
    ['Responsabilidad', i.responsabilidad],
    ['Generó costo', i.generoCosto]
  ].filter(([, v]) => v) as [string, string][];
  if (!campos.length) return null;
  return (
    <section className="mt-3 rounded-[10px] border border-borde bg-superficie-suave px-4 py-3" aria-label="Siniestro y aseguradora">
      <p className="flex items-center gap-2 text-[14px] font-semibold">
        <FileText className="size-4 text-tinta-suave" aria-hidden />
        Siniestro / aseguradora
      </p>
      <dl className="mt-2 grid grid-cols-2 gap-x-3 gap-y-1.5 text-[13.5px]">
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

export function DetalleIncidencia({ incidencia: i, ahora, puedeEditar, versionDatos }: {
  incidencia: IncidenciaConAlerta | null;
  ahora: Date;
  puedeEditar: boolean;
  versionDatos: number;
}) {
  const [verSeguimiento, setVerSeguimiento] = useState(false);

  if (!i) {
    return (
      <aside className="grid h-full min-h-[240px] place-items-center rounded-[12px] border border-borde bg-superficie p-6 text-center text-tinta-suave">
        Selecciona una incidencia para ver su detalle.
      </aside>
    );
  }

  const caja = i.alerta ? CAJA_ALERTA[i.alerta.tipo] : null;
  const limite = horaOperacion(i.proximoSeguimiento, ahora);
  const ultimo = horaOperacion(i.ultimoSeguimientoFecha, ahora);

  return (
    <aside
      aria-label="Detalle de la incidencia"
      className="flex h-full flex-col overflow-y-auto rounded-[12px] border border-borde bg-superficie px-3.5 pb-4 pt-5 xl:px-4 shadow-[0_1px_4px_rgba(6,18,36,0.06)]"
    >
      <h2 className="text-[22px] font-bold xl:text-[25px] leading-tight tracking-[-0.01em]">
        {i.folio ?? 'Sin folio'}{i.tipo ? ` · ${i.tipo}` : ''}
      </h2>
      <div className="mt-2">
        <Pildora tono={tonoEstado[i.estadoVisual]} className="rounded-lg px-2.5 py-1 text-[16px]">{i.estadoVisual}</Pildora>
      </div>

      <p className="mt-3 flex items-center gap-2 text-[16px]">
        <User className="mr-1 size-5 shrink-0 text-tinta-suave" strokeWidth={1.75} aria-hidden />
        <span>{i.operador ?? 'Operador sin registrar'}</span>
        {i.unidad && <><span className="text-tinta-suave">·</span><span>{i.unidad}</span></>}
      </p>

      <p
        className={`mt-3 flex items-center gap-3 rounded-lg px-3.5 py-2.5 text-[15px] xl:px-4 xl:text-[16px] ${
          i.areaEscalamiento ? 'bg-neutro-pildora/70' : 'bg-critico-fondo text-critico-texto'
        }`}
      >
        <Settings className="size-5 shrink-0" strokeWidth={1.75} aria-hidden />
        {i.areaEscalamiento ? `Área asignada: ${i.areaEscalamiento}` : 'Sin área asignada'}
      </p>

      {i.alerta && caja && (
        <section className={`mt-5 rounded-[10px] border px-4 pb-4 pt-3.5 ${caja.caja}`} aria-label="Alerta de seguimiento">
          <p className={`flex items-center gap-2.5 text-[18px] font-bold leading-tight xl:gap-3 xl:text-[21px] ${caja.titulo}`}>
            <Clock className="size-6 shrink-0 xl:size-7" strokeWidth={2} aria-hidden />
            {caja.encabezado}
          </p>
          <div className="mt-2.5 pl-1">
            <Pildora tono={tonoAlerta[i.alerta.tipo]} className={`rounded-lg px-3 py-1 text-[16px] ${
              i.alerta.tipo === 'por_vencer' ? '!bg-alerta-pildora' : i.alerta.tipo === 'en_plazo' ? '' : '!bg-critico-borde/70'
            }`}>
              {i.alerta.texto}
            </Pildora>
          </div>
          <dl className={`mt-2 space-y-1 pl-1 text-[16px] ${caja.texto}`}>
            <div><dt className="inline">Hora límite: </dt><dd className="inline">{limite ?? 'Sin definir'}</dd></div>
            <div><dt className="inline">Último seguimiento: </dt><dd className="inline">{ultimo ?? 'Sin registro'}</dd></div>
          </dl>
          {i.ultimoSeguimientoTexto && (
            <p className="mt-2 line-clamp-2 pl-1 text-[13.5px] text-tinta-suave" title={i.ultimoSeguimientoTexto}>
              “{i.ultimoSeguimientoTexto}”
            </p>
          )}
        </section>
      )}

      <Siniestro i={i} />

      <div className="mt-auto pt-6">
        <button
          type="button"
          onClick={() => setVerSeguimiento(true)}
          className="flex h-[50px] w-full items-center justify-center gap-3 rounded-lg bg-marca-500 text-[19px] font-medium text-white shadow-[0_2px_8px_rgba(0,72,240,0.3)] transition-colors hover:bg-marca-600"
        >
          Ver seguimiento
          <ArrowRight className="size-5" strokeWidth={2.25} aria-hidden />
        </button>
        <p className="mt-3 text-center text-[12.5px] text-tinta-suave">Consulta el historial y registra una actualización.</p>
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
