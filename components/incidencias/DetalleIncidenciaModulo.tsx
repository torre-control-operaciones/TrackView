'use client';

import { useState } from 'react';
import {
  ArrowRight, ChevronRight, Clock, FileText, MapPin, Settings, ShieldCheck, TriangleAlert, Truck, UserRound
} from 'lucide-react';
import { Pildora, tonoAlerta } from '@/components/centro-control/Pildoras';
import { PanelSeguimiento } from '@/components/centro-control/PanelSeguimiento';
import { CajaTiempoArea } from '@/components/centro-control/TiempoArea';
import { fechaHoraCompletaOperacion } from '@/lib/utils/formato';
import type { TipoAlerta } from '@/lib/types/dominio';
import { tonoEstadoModulo, type IncidenciaModulo } from './estado';
import { formatearNombreOperador } from '@/lib/utils/nombres';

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
  },
  solo_registro: {
    caja: 'border-borde bg-superficie-suave', titulo: 'text-tinta-suave',
    encabezado: 'Sin tiempo de seguimiento', pildora: ''
  }
};

function TiempoSeguimiento({ i }: { i: IncidenciaModulo }) {
  const limite = fechaHoraCompletaOperacion(i.proximoSeguimiento);
  const ultimo = fechaHoraCompletaOperacion(i.ultimoSeguimientoFecha);

  // Incidencias cerradas/canceladas: sin reloj de seguimiento.
  if (!i.alerta) {
    return (
      <section className="mt-3 rounded-[10px] border border-exito-borde bg-exito-fondo px-3 py-2.5" aria-label="Estado del seguimiento">
        <p className="flex items-center gap-2 text-[15.5px] font-bold text-exito-texto">
          <ShieldCheck className="size-5 shrink-0" aria-hidden />
          {i.estatus === 'cerrada' ? 'Incidencia atendida' : 'Incidencia cancelada'}
        </p>
        <p className="mt-1 text-[13.5px]">Último seguimiento: {ultimo ?? 'Sin registro'}</p>
      </section>
    );
  }

  const c = CAJA_TIEMPO[i.alerta.tipo];
  // "En plazo" con hora límite muestra cuánto falta; sin hora límite solo el estado.
  const texto = i.alerta.tipo === 'en_plazo' && i.alerta.minutos != null
    ? `Vence ${limite ? `el ${limite}` : 'más tarde'}`
    : i.alerta.texto;

  return (
    <section className={`mt-3 rounded-[10px] border px-3 pb-3 pt-2.5 ${c.caja}`} aria-label="Estado del seguimiento">
      <div className="flex gap-2.5">
        <Clock className={`mt-0.5 size-6 shrink-0 ${c.titulo}`} strokeWidth={1.75} aria-hidden />
        <div className="min-w-0 flex-1">
          <p className={`text-[17px] font-bold leading-tight xl:text-[18px] ${c.titulo}`}>{c.encabezado}</p>
          <Pildora tono={tonoAlerta[i.alerta.tipo]} className={`mt-1.5 rounded-lg px-2.5 py-0.5 text-[14px] font-semibold ${c.pildora}`}>
            {texto}
          </Pildora>
          <dl className="mt-2 space-y-0.5 text-[13.5px]">
            <div><dt className="inline">Fecha y hora límite: </dt><dd className="inline">{i.alerta.tipo === 'solo_registro' ? 'No aplica (solo registro)' : limite ?? 'Sin definir'}</dd></div>
            <div><dt className="inline">Último seguimiento: </dt><dd className="inline">{ultimo ?? 'Sin registro'}</dd></div>
          </dl>
          {i.ultimoSeguimientoTexto && (
            <p className="mt-1.5 line-clamp-2 text-[12.5px] text-tinta-suave" title={i.ultimoSeguimientoTexto}>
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
    <section className="mt-3 rounded-[10px] border border-borde bg-superficie-suave px-3 py-2.5" aria-label="Aseguradora y siniestro">
      <p className="flex items-center gap-2 text-[13.5px] font-semibold">
        <FileText className="size-4 text-tinta-suave" aria-hidden />
        Aseguradora / siniestro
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

const MAX_ALERTAS = 3;

/** "Otra alerta": incidencias con seguimiento vencido (distintas a la seleccionada). */
function OtrasAlertas({ vencidas, alSeleccionar }: { vencidas: IncidenciaModulo[]; alSeleccionar: (id: string) => void }) {
  const [todas, setTodas] = useState(false);
  const mostradas = todas ? vencidas : vencidas.slice(0, MAX_ALERTAS);
  return (
    <section className="mt-4" aria-label="Otras alertas">
      <h3 className="text-[16px] font-bold xl:text-[17px]">{vencidas.length > 1 ? 'Otras alertas' : 'Otra alerta'}</h3>
      {!vencidas.length ? (
        <p className="mt-1.5 rounded-[10px] border border-borde bg-superficie-suave px-3 py-2 text-[13px] text-tinta-suave">
          No hay otras incidencias con seguimiento vencido.
        </p>
      ) : (
        <ul className="mt-1.5 space-y-1.5">
          {mostradas.map((v) => (
            <li key={v.id}>
              <button
                type="button"
                onClick={() => alSeleccionar(v.id)}
                className="flex w-full items-center gap-2.5 rounded-[10px] border border-critico-borde bg-critico-fondo px-3 py-1.5 text-left transition-colors hover:border-critico-texto/40"
              >
                <TriangleAlert className="size-4 shrink-0 text-critico-texto" aria-hidden />
                <span className="min-w-0 flex-1 truncate text-[14px] font-semibold">
                  {v.folio ?? 'Sin folio'}{v.tipo ? ` · ${v.tipo}` : ''}
                </span>
                <Pildora tono="critico" className="rounded-lg !bg-critico-borde/70 px-2 py-0.5 text-[12.5px] font-semibold">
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
          className="mt-1.5 flex items-center gap-1 text-[13px] font-semibold text-marca-500 hover:underline"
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
      <aside className="flex min-h-[240px] flex-col overflow-y-auto rounded-[12px] border border-borde bg-superficie p-4 shadow-[0_4px_16px_rgba(6,18,36,0.08)] lg:max-h-[calc(100vh-2rem)]">
        <p className="grid flex-1 place-items-center text-center text-[14px] text-tinta-suave">Selecciona una incidencia para ver su detalle.</p>
        <OtrasAlertas vencidas={vencidas} alSeleccionar={alSeleccionar} />
      </aside>
    );
  }

  return (
    <aside
      aria-label="Detalle de la incidencia"
      className="flex flex-col rounded-[12px] border border-borde bg-superficie shadow-[0_4px_16px_rgba(6,18,36,0.08)] lg:max-h-[calc(100vh-2rem)]"
    >
      {/* Contenido: se desplaza dentro de la tarjeta si no cabe; el botón queda siempre visible abajo. */}
      <div className="min-h-0 flex-1 overflow-y-auto px-4 pb-3 pt-4">
        <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1">
          <h2 className="text-[19px] font-bold leading-tight tracking-[-0.01em] xl:text-[21px]">
            {i.folio ?? 'Sin folio'}{i.tipo ? ` · ${i.tipo}` : ''}
          </h2>
          <Pildora tono={tonoEstadoModulo[i.estado]} className="rounded-lg px-2 py-0.5 text-[12.5px] font-semibold">{i.estado}</Pildora>
        </div>

        <ul className="mt-2 flex flex-wrap items-center gap-y-1 text-[13.5px] [&>li+li]:ml-2.5 [&>li+li]:border-l [&>li+li]:border-borde [&>li+li]:pl-2.5">
          <li className="flex items-center gap-2">
            <UserRound className="size-4 shrink-0 text-tinta-suave" strokeWidth={1.75} aria-hidden />
            {formatearNombreOperador(i.operador) ?? 'Operador sin registrar'}
          </li>
          {i.unidad && (
            <li className="flex items-center gap-2">
              <Truck className="size-4 shrink-0 text-tinta-suave" strokeWidth={1.75} aria-hidden />
              {i.unidad}
            </li>
          )}
          {i.viajeCodigo && (
            <li className="flex items-center gap-2">
              <MapPin className="size-4 shrink-0 text-tinta-suave" strokeWidth={1.75} aria-hidden />
              {i.viajeCodigo}
            </li>
          )}
        </ul>

        <p
          className={`mt-3 flex items-center gap-2.5 rounded-lg border px-3 py-2 text-[14px] ${
            i.areaEscalamiento ? 'border-borde bg-superficie-suave' : 'border-[#ecd28e] bg-alerta-fondo text-alerta-texto'
          }`}
        >
          <Settings className="size-4 shrink-0" strokeWidth={1.75} aria-hidden />
          {i.areaEscalamiento ? `Área asignada: ${i.areaEscalamiento}` : 'Sin área asignada'}
        </p>
        <CajaTiempoArea incidencia={i} className="mt-2" />

        <TiempoSeguimiento i={i} />
        <Siniestro i={i} />
        <OtrasAlertas vencidas={vencidas} alSeleccionar={alSeleccionar} />
      </div>

      <div className="shrink-0 border-t border-borde-suave px-4 pb-3 pt-3">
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
