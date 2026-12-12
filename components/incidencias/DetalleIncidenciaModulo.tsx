'use client';

import { useState } from 'react';
import {
  ArrowRight, ChevronRight, Clock, FileText, MapPin, Settings, ShieldCheck, TriangleAlert, Truck, UserRound
} from 'lucide-react';
import { Pildora, tonoAlerta } from '@/components/centro-control/Pildoras';
import { PanelSeguimiento } from '@/components/centro-control/PanelSeguimiento';
import { fechaHoraCompletaOperacion } from '@/lib/utils/formato';
import type { TipoAlerta } from '@/lib/types/dominio';
import { tonoEstadoModulo, type IncidenciaModulo } from './estado';

/** Caja "estado del tiempo de seguimiento" según la alerta calculada. */
const CAJA_TIEMPO: Record<TipoAlerta, { caja: string; titulo: string; encabezado: string; pildora: string }> = {
  por_vencer: {
    caja: 'border-[#efd38f] bg-alerta-fondo', titulo: 'text-alerta-texto',
    encabezado: 'Seguimiento por vencer', pildora: '!bg-alerta-pildora'
  },
  vencido: {
    caja: 'border-critico-borde bg-critico-fondo', titulo: 'text-critico-texto',
    encabezado: 'Seguimiento vencido', pildora: '!bg-critico-borde/70'
  },
  critica_sin_area: {
    caja: 'border-critico-borde bg-critico-fondo', titulo: 'text-critico-texto',
    encabezado: 'Crítica sin área asignada', pildora: '!bg-critico-borde/70'
  },
  en_plazo: {
    caja: 'border-borde bg-superficie-suave', titulo: 'text-tinta',
    encabezado: 'Seguimiento en plazo', pildora: ''
  }
};

function TiempoSeguimiento({ i }: { i: IncidenciaModulo }) {
  const limite = fechaHoraCompletaOperacion(i.proximoSeguimiento);
  const ultimo = fechaHoraCompletaOperacion(i.ultimoSeguimientoFecha);

  // Incidencias cerradas/canceladas: sin reloj de seguimiento.
  if (!i.alerta) {
    return (
      <section className="mt-4 rounded-[10px] border border-exito-borde bg-exito-fondo px-4 py-3.5" aria-label="Estado del seguimiento">
        <p className="flex items-center gap-2.5 text-[18px] font-bold text-exito-texto">
          <ShieldCheck className="size-6 shrink-0" aria-hidden />
          {i.estatus === 'cerrada' ? 'Incidencia atendida' : 'Incidencia cancelada'}
        </p>
        <p className="mt-1.5 text-[15px]">Último seguimiento: {ultimo ?? 'Sin registro'}</p>
      </section>
    );
  }

  const c = CAJA_TIEMPO[i.alerta.tipo];
  // "En plazo" con hora límite muestra cuánto falta; sin hora límite solo el estado.
  const texto = i.alerta.tipo === 'en_plazo' && i.alerta.minutos != null
    ? `Vence ${limite ? `el ${limite}` : 'más tarde'}`
    : i.alerta.texto;

  return (
    <section className={`mt-4 rounded-[10px] border px-4 pb-4 pt-3.5 ${c.caja}`} aria-label="Estado del seguimiento">
      <div className="flex gap-3">
        <Clock className={`mt-0.5 size-8 shrink-0 ${c.titulo}`} strokeWidth={1.75} aria-hidden />
        <div className="min-w-0 flex-1">
          <p className={`text-[20px] font-bold leading-tight xl:text-[22px] ${c.titulo}`}>{c.encabezado}</p>
          <Pildora tono={tonoAlerta[i.alerta.tipo]} className={`mt-2 rounded-lg px-3 py-1 text-[16px] font-semibold ${c.pildora}`}>
            {texto}
          </Pildora>
          <dl className="mt-2.5 space-y-1 text-[15px]">
            <div><dt className="inline">Fecha y hora límite: </dt><dd className="inline">{limite ?? 'Sin definir'}</dd></div>
            <div><dt className="inline">Último seguimiento: </dt><dd className="inline">{ultimo ?? 'Sin registro'}</dd></div>
          </dl>
          {i.ultimoSeguimientoTexto && (
            <p className="mt-2 line-clamp-2 text-[13.5px] text-tinta-suave" title={i.ultimoSeguimientoTexto}>
              “{i.ultimoSeguimientoTexto}”
            </p>
          )}
        </div>
      </div>
    </section>
  );
}

/** Datos de aseguradora / siniestro (solo si la incidencia tiene alguno). */
function Siniestro({ i }: { i: IncidenciaModulo }) {
  const campos = [
    ['No. de siniestro', i.noSiniestro],
    ['Ajustador', i.ajustador],
    ['Responsabilidad', i.responsabilidad],
    ['Generó costo', i.generoCosto]
  ].filter(([, v]) => v) as [string, string][];
  if (!campos.length) return null;
  return (
    <section className="mt-4 rounded-[10px] border border-borde bg-superficie-suave px-4 py-3" aria-label="Aseguradora y siniestro">
      <p className="flex items-center gap-2 text-[15px] font-semibold">
        <FileText className="size-4 text-tinta-suave" aria-hidden />
        Aseguradora / siniestro
      </p>
      <dl className="mt-2 grid grid-cols-2 gap-x-3 gap-y-1.5 text-[14px]">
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

const MAX_ALERTAS = 3;

/** "Otra alerta": incidencias con seguimiento vencido (distintas a la seleccionada). */
function OtrasAlertas({ vencidas, alSeleccionar }: { vencidas: IncidenciaModulo[]; alSeleccionar: (id: string) => void }) {
  const [todas, setTodas] = useState(false);
  const mostradas = todas ? vencidas : vencidas.slice(0, MAX_ALERTAS);
  return (
    <section className="mt-6" aria-label="Otras alertas">
      <h3 className="text-[20px] font-bold xl:text-[22px]">{vencidas.length > 1 ? 'Otras alertas' : 'Otra alerta'}</h3>
      {!vencidas.length ? (
        <p className="mt-2 rounded-[10px] border border-borde bg-superficie-suave px-4 py-3 text-[14px] text-tinta-suave">
          No hay otras incidencias con seguimiento vencido.
        </p>
      ) : (
        <ul className={`mt-2.5 space-y-2 ${todas ? 'max-h-72 overflow-y-auto pr-1' : ''}`}>
          {mostradas.map((v) => (
            <li key={v.id}>
              <button
                type="button"
                onClick={() => alSeleccionar(v.id)}
                className="flex w-full items-center gap-3 rounded-[10px] border border-critico-borde bg-critico-fondo px-3.5 py-2.5 text-left transition-colors hover:border-critico-texto/40"
              >
                <TriangleAlert className="size-5 shrink-0 text-critico-texto" aria-hidden />
                <span className="min-w-0 flex-1 truncate text-[16px] font-semibold">
                  {v.folio ?? 'Sin folio'}{v.tipo ? ` · ${v.tipo}` : ''}
                </span>
                <Pildora tono="critico" className="rounded-lg !bg-critico-borde/70 px-2.5 py-1 text-[13.5px] font-semibold">
                  {v.alerta?.texto}
                </Pildora>
              </button>
            </li>
          ))}
        </ul>
      )}
      {vencidas.length > MAX_ALERTAS && (
        <button
          type="button"
          onClick={() => setTodas((t) => !t)}
          className="mt-2 flex items-center gap-1 text-[14px] font-semibold text-marca-500 hover:underline"
        >
          {todas ? 'Ver menos' : `Ver las ${vencidas.length} vencidas`}
          <ChevronRight className={`size-4 transition-transform ${todas ? '-rotate-90' : 'rotate-90'}`} aria-hidden />
        </button>
      )}
    </section>
  );
}

export function DetalleIncidenciaModulo({ incidencia: i, vencidas, puedeEditar, versionDatos, alSeleccionar }: {
  incidencia: IncidenciaModulo | null;
  vencidas: IncidenciaModulo[];
  puedeEditar: boolean;
  versionDatos: number;
  alSeleccionar: (id: string) => void;
}) {
  const [verSeguimiento, setVerSeguimiento] = useState(false);

  if (!i) {
    return (
      <aside className="flex h-full min-h-[240px] flex-col rounded-[12px] border border-borde bg-superficie p-5">
        <p className="grid flex-1 place-items-center text-center text-tinta-suave">Selecciona una incidencia para ver su detalle.</p>
        <OtrasAlertas vencidas={vencidas} alSeleccionar={alSeleccionar} />
      </aside>
    );
  }

  return (
    <aside
      aria-label="Detalle de la incidencia"
      className="flex h-full flex-col rounded-[12px] border border-borde bg-superficie px-4 pb-4 pt-5 shadow-[0_1px_4px_rgba(6,18,36,0.06)] xl:px-5"
    >
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5">
        <h2 className="text-[22px] font-bold leading-tight tracking-[-0.01em] xl:text-[26px]">
          {i.folio ?? 'Sin folio'}{i.tipo ? ` · ${i.tipo}` : ''}
        </h2>
        <Pildora tono={tonoEstadoModulo[i.estado]} className="rounded-lg px-2.5 py-1 text-[14px] font-semibold">{i.estado}</Pildora>
      </div>

      <ul className="mt-3 flex flex-wrap items-center gap-y-1.5 text-[15px] [&>li+li]:ml-3 [&>li+li]:border-l [&>li+li]:border-borde [&>li+li]:pl-3">
        <li className="flex items-center gap-2">
          <UserRound className="size-5 shrink-0 text-tinta-suave" strokeWidth={1.75} aria-hidden />
          {i.operador ?? 'Operador sin registrar'}
        </li>
        {i.unidad && (
          <li className="flex items-center gap-2">
            <Truck className="size-5 shrink-0 text-tinta-suave" strokeWidth={1.75} aria-hidden />
            {i.unidad}
          </li>
        )}
        {i.viajeCodigo && (
          <li className="flex items-center gap-2">
            <MapPin className="size-5 shrink-0 text-tinta-suave" strokeWidth={1.75} aria-hidden />
            {i.viajeCodigo}
          </li>
        )}
      </ul>

      <p
        className={`mt-4 flex items-center gap-3 rounded-lg border px-4 py-2.5 text-[16px] ${
          i.areaEscalamiento ? 'border-borde bg-superficie-suave' : 'border-[#ecd28e] bg-alerta-fondo text-alerta-texto'
        }`}
      >
        <Settings className="size-5 shrink-0" strokeWidth={1.75} aria-hidden />
        {i.areaEscalamiento ? `Área asignada: ${i.areaEscalamiento}` : 'Sin área asignada'}
      </p>

      <TiempoSeguimiento i={i} />
      <Siniestro i={i} />
      <OtrasAlertas vencidas={vencidas} alSeleccionar={alSeleccionar} />

      <div className="mt-auto pt-6">
        <button
          type="button"
          onClick={() => setVerSeguimiento(true)}
          className="flex h-[50px] w-full items-center justify-center gap-3 rounded-lg bg-marca-500 text-[19px] font-medium text-white shadow-[0_2px_8px_rgba(0,72,240,0.3)] transition-colors hover:bg-marca-600"
        >
          Ver seguimiento
          <ArrowRight className="size-5" strokeWidth={2.25} aria-hidden />
        </button>
        <p className="mt-3 text-center text-[13px] text-tinta-suave">Consulta el historial y registra una actualización.</p>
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
