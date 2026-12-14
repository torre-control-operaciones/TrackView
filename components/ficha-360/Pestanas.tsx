'use client';

import { useId, useMemo, useState, useTransition } from 'react';
import { useRouter } from 'next/navigation';
import {
  AlertTriangle, CalendarCheck, CheckCircle2, ChevronDown, Gauge, Gavel, Info, LoaderCircle, MapPin, MapPinOff, Package, Pencil,
  Phone, PhoneCall, Plus, ShieldAlert, ShieldCheck, Timer, Truck, UserRound, Video
} from 'lucide-react';
import type { Ficha360, IncidenciaCruzada, Operador, PrestamoMaterial, Seguimiento, Viaje } from '@/lib/types/dominio';
import { PRIORIDADES, type TipoEventoBitacora } from '@/lib/types/operacion';
import { CAMPOS_CALIDAD_OPERADOR, calidadDatosOperador, type HallazgoCalidad } from '@/lib/services/reglas';
import { compararIncidenciasRecientes, marcaIncidencia } from '@/lib/utils/fechas';
import { guardarDatosOperador } from '@/lib/acciones/ficha360';
import { PildoraAlerta } from '@/components/centro-control/Pildoras';
import { etiquetaEmpleado } from '@/lib/types/bitacoras';
import {
  BarraAvance, Dato, Etiqueta, IconoTarjeta, Pildora, Tarjeta, Vacio, aFechaInput, claseBotonFila,
  claseBotonPrimario, claseCampo, claveMes, fechaIncidencia, formatoFecha, hoyLocal, tiempo, tonoEstadoIncidencia,
  tonoMaterial, tonoPrioridad, tonoViaje
} from './comunes';
import { GraficaTendencia } from '@/components/graficas/GraficaTendencia';

const pendiente = (m: PrestamoMaterial) => m.estado === 'Por devolver' || m.estado === 'Vencido';

/** Incidencias de la más reciente a la más antigua (fecha/hora del evento). */
const incidenciasRecientes = (lista: IncidenciaCruzada[]) => [...lista].sort(compararIncidenciasRecientes);

const sinAcentos = (v: string | null | undefined) => (v ?? '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toUpperCase();
/** Tipos catalogados como sanción laboral o medida disciplinaria. */
const CLAVES_SANCION = ['SANCION', 'DISCIPLIN', 'AMONESTA', 'ACTA ADMIN', 'SUSPENSION', 'LLAMADA DE ATENCION', 'MEDIDA CORRECTIVA'];
const esSancion = (i: IncidenciaCruzada) => CLAVES_SANCION.some((c) => sinAcentos(i.tipo).includes(c));

/* ═════════════ Tarjetas reutilizadas ═════════════ */

function TarjetaViajeActual({ viaje, unidad }: { viaje: Viaje | null; unidad?: string | null }) {
  return (
    <Tarjeta className="p-5">
      <div className="flex gap-4">
        <IconoTarjeta><Truck aria-hidden /></IconoTarjeta>
        <div className="min-w-0 flex-1">
          <div className="flex items-start justify-between gap-3">
            <h3 className="text-xl font-bold">Viaje actual</h3>
            {viaje && <Pildora tono={tonoViaje(viaje.estatus)}>{viaje.estatus}</Pildora>}
          </div>
          {viaje ? (
            <div className="mt-1">
              <Dato etiqueta="Viaje">{viaje.codigo}</Dato>
              {unidad !== undefined && <Dato etiqueta="Unidad">{viaje.unidadEco ?? unidad ?? '—'}</Dato>}
              <Dato etiqueta="Origen">{viaje.origen ?? '—'}</Dato>
              <Dato etiqueta="Destino">{viaje.destino ?? '—'}</Dato>
              <div className="mt-3"><BarraAvance pct={viaje.avancePct} /></div>
            </div>
          ) : <p className="mt-1 text-[15px] text-tinta-suave">Sin viaje en curso.</p>}
        </div>
      </div>
    </Tarjeta>
  );
}

function TarjetaMaterial({ material, titulo }: { material: PrestamoMaterial[]; titulo: string }) {
  const pendientes = material.filter(pendiente);
  const m = pendientes[0];
  return (
    <Tarjeta className="p-5">
      <div className="flex gap-4">
        <IconoTarjeta><Package aria-hidden /></IconoTarjeta>
        <div className="min-w-0 flex-1">
          <div className="flex items-start justify-between gap-3">
            <h3 className="text-xl font-bold">{titulo}</h3>
            {m && <Pildora tono={tonoMaterial(m.estado)}>{m.estado}</Pildora>}
          </div>
          {m ? (
            <div className="mt-1">
              <Dato etiqueta="Material">{m.material ?? '—'}</Dato>
              <Dato etiqueta="Fecha de préstamo">{formatoFecha(m.fechaPrestamo)}</Dato>
              <Dato etiqueta="Fecha de devolución">{formatoFecha(m.fechaPrevistaDevolucion, { vacio: 'Sin fecha prevista' })}</Dato>
              {pendientes.length > 1 && (
                <p className="mt-1 text-sm font-semibold text-marca-500">y {pendientes.length - 1} más por devolver</p>
              )}
            </div>
          ) : <p className="mt-1 text-[15px] text-tinta-suave">Sin material por devolver.</p>}
        </div>
      </div>
    </Tarjeta>
  );
}

function TarjetaSancion({ incidencias, onVerIncidencia }: { incidencias: IncidenciaCruzada[]; onVerIncidencia: (id: string) => void }) {
  const sanciones = incidenciasRecientes(incidencias.filter(esSancion));
  const [todas, setTodas] = useState(false);
  const mostradas = todas ? sanciones : sanciones.slice(0, 3);
  return (
    <Tarjeta className="p-5">
      <div className="flex gap-4">
        <IconoTarjeta><Gavel aria-hidden /></IconoTarjeta>
        <div className="min-w-0 flex-1">
          <div className="flex items-start justify-between gap-3">
            <h3 className="text-xl font-bold">Sanción laboral</h3>
            {sanciones.length > 0 && (
              <Pildora tono="critico">{sanciones.length} {sanciones.length === 1 ? 'registrada' : 'registradas'}</Pildora>
            )}
          </div>
          {sanciones.length ? (
            <ul className="mt-1 divide-y divide-borde">
              {mostradas.map((i) => (
                <li key={i.id} className="py-2 first:pt-1 last:pb-0">
                  <button
                    type="button"
                    onClick={() => onVerIncidencia(i.id)}
                    className="text-left text-[15px] font-bold text-marca-500 underline-offset-4 hover:underline"
                  >
                    {i.folio ?? 'Sin folio'} · {fechaIncidencia(i.fecha, i.hora, i.creadoEn)}
                  </button>
                  <p className="text-[15px]">
                    <span className="text-tinta-suave">Motivo: </span>
                    {i.comentarios?.trim() || i.ultimoSeguimientoTexto?.trim() || i.tipo || 'Sin descripción.'}
                  </p>
                </li>
              ))}
            </ul>
          ) : <p className="mt-1 text-[15px] text-tinta-suave">Sin sanciones laborales registradas.</p>}
          {sanciones.length > 3 && (
            <button type="button" onClick={() => setTodas((t) => !t)} className="mt-2 text-sm font-semibold text-marca-500 hover:text-marca-700">
              {todas ? 'Ver menos' : `Ver las ${sanciones.length} sanciones`}
            </button>
          )}
        </div>
      </div>
    </Tarjeta>
  );
}

/* ═════════════ Resumen ═════════════ */

export function PestanaResumen({
  ficha, onRevisarDatos, onVerIncidencia
}: {
  ficha: Ficha360; onRevisarDatos: (campo?: keyof Operador) => void; onVerIncidencia: (id: string) => void;
}) {
  const ultimo = ficha.seguimientos[0] ?? null;
  const incUltimo = ultimo ? ficha.incidencias.find((i) => i.id === ultimo.idIncidencia) : undefined;
  const activas = incidenciasRecientes(ficha.incidencias.filter((i) => i.estatus === 'abierta'));

  return (
    <div className="grid grid-cols-1 gap-4 xl:grid-cols-[minmax(0,1fr)_minmax(300px,380px)]">
      <div className="space-y-4">
        <Tarjeta className="p-5">
          <div className="flex gap-4">
            <IconoTarjeta><MapPin aria-hidden /></IconoTarjeta>
            <div className="min-w-0 flex-1">
              <div className="flex items-start justify-between gap-3">
                <h3 className="text-xl font-bold">Último seguimiento</h3>
                {incUltimo && <Pildora tono={tonoEstadoIncidencia(incUltimo.estadoVisual)}>{incUltimo.estadoVisual}</Pildora>}
              </div>
              {ultimo ? (
                <>
                  <p className="mt-1 text-[15px] text-tinta-suave">
                    {formatoFecha(ultimo.fechaHora)}{ultimo.coordinador ? ` · ${ultimo.coordinador}` : ''}
                    {incUltimo?.folio ? ` · ${incUltimo.folio}` : ''}
                  </p>
                  <p className="mt-0.5 text-[15px]">{ultimo.siguientePaso ?? 'Sin descripción.'}</p>
                </>
              ) : <p className="mt-1 text-[15px] text-tinta-suave">Sin seguimientos registrados.</p>}
            </div>
          </div>
        </Tarjeta>

        <TarjetaViajeActual viaje={ficha.viajeActual} />
        <TarjetaMaterial material={ficha.material} titulo="Material por devolver" />
        <TarjetaSancion incidencias={ficha.incidencias} onVerIncidencia={onVerIncidencia} />

        <Tarjeta className="p-5">
          <div className="flex gap-4">
            <IconoTarjeta><AlertTriangle aria-hidden /></IconoTarjeta>
            <div className="min-w-0 flex-1">
              <h3 className="sr-only">Incidencias activas</h3>
              {activas.length ? (
                <ul className="divide-y divide-borde">
                  {activas.map((i) => (
                    <li key={i.id} className="flex items-center justify-between gap-3 py-2 first:pt-0 last:pb-0">
                      <button
                        type="button"
                        onClick={() => onVerIncidencia(i.id)}
                        className="truncate text-left text-xl font-bold text-marca-500 underline underline-offset-4 hover:text-marca-700"
                      >
                        {i.folio ?? 'Sin folio'} · {i.tipo ?? 'Incidencia'}
                      </button>
                      <Pildora tono={tonoEstadoIncidencia(i.estadoVisual)}>{i.estadoVisual}</Pildora>
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="flex min-h-12 items-center text-[15px] text-tinta-suave">Sin incidencias activas.</p>
              )}
            </div>
          </div>
        </Tarjeta>
      </div>

      <PanelCalidad operador={ficha.operador} onRevisarDatos={onRevisarDatos} />
    </div>
  );
}

function PanelCalidad({ operador, onRevisarDatos }: { operador: Operador; onRevisarDatos: (campo?: keyof Operador) => void }) {
  const hallazgos = calidadDatosOperador(operador);
  // Completado: cuántos de los 9 datos del perfil ya están registrados.
  const faltantes = new Set(hallazgos.filter((h) => h.estado === 'No registrado').map((h) => h.campo));
  const totalCampos = CAMPOS_CALIDAD_OPERADOR.length;
  const registrados = totalCampos - faltantes.size;
  const pctCompletado = Math.round((registrados / totalCampos) * 100);
  const completo = pctCompletado === 100;
  const icono = (h: HallazgoCalidad) =>
    /tel/i.test(h.etiqueta) ? <Phone className="size-5 shrink-0" aria-hidden /> : <UserRound className="size-5 shrink-0" aria-hidden />;

  return (
    <Tarjeta className="h-fit p-5">
      <div className="flex items-start justify-between gap-3">
        <h3 className="text-[22px] font-bold leading-tight">Calidad de la información</h3>
        <Pildora tono="marca">Registro histórico</Pildora>
      </div>

      <div className="mt-4">
        <div className="flex items-baseline justify-between gap-2">
          <p className={`text-[17px] font-bold ${completo ? 'text-exito-texto' : 'text-marca-600'}`}>{pctCompletado}% completado</p>
          <p className="text-sm text-tinta-suave">{registrados} de {totalCampos} datos</p>
        </div>
        <div
          className="mt-1.5 h-2.5 overflow-hidden rounded-full bg-borde"
          role="progressbar" aria-valuenow={pctCompletado} aria-valuemin={0} aria-valuemax={100} aria-label="Datos del perfil completados"
        >
          <div
            className={`h-full rounded-full transition-[width] ${completo ? 'bg-exito-texto' : 'bg-marca-500'}`}
            style={{ width: `${pctCompletado}%` }}
          />
        </div>
      </div>

      {hallazgos.length ? (
        <ul className="mt-4 space-y-3">
          {hallazgos.map((h) => (
            <li key={`${h.campo}-${h.estado}`} className="flex flex-wrap items-center gap-x-2 gap-y-1">
              {icono(h)}
              <span className="text-[15px] font-semibold">{h.etiqueta}:</span>
              <Pildora tono="alerta">{h.estado}</Pildora>
            </li>
          ))}
        </ul>
      ) : (
        <p className="mt-4 flex items-center gap-2 text-[15px] font-semibold text-exito-texto">
          <CheckCircle2 className="size-5" aria-hidden /> Datos completos y contacto verificado.
        </p>
      )}

      <button
        type="button"
        onClick={() => onRevisarDatos(hallazgos[0]?.campo)}
        className="mt-5 inline-flex h-12 w-full items-center justify-center gap-2 rounded-xl border-2 border-marca-500 bg-superficie text-lg font-semibold text-marca-500 hover:bg-marca-50"
      >
        <Pencil className="size-5" aria-hidden /> Revisar datos
      </button>

      <p className="mt-4 flex gap-2 rounded-lg bg-marca-50 px-3 py-2.5 text-sm text-tinta-suave">
        <Info className="mt-0.5 size-4 shrink-0 text-marca-500" aria-hidden />
        Revisión opcional. No afecta la evaluación del operador.
      </p>
    </Tarjeta>
  );
}

/* ═════════════ Bitácora ═════════════ */

const COLOR_EVENTO: Record<TipoEventoBitacora, string> = {
  viaje: 'bg-exito-texto', parada: 'bg-marca-500', incidencia: 'bg-critico-texto', seguimiento: 'bg-alerta-texto',
  material: 'bg-marca-600', contacto: 'bg-marca-600', nota: 'bg-tinta-suave'
};
const POR_PAGINA = 30;

/** Evento de la línea de tiempo: bitacora_eventos + INCIDENCIAS + SEGUIMIENTOS del operador. */
interface EventoLinea {
  id: string;
  t: number;
  tipo: TipoEventoBitacora;
  titulo: string;
  fecha: string;
  /** Texto principal bajo la fecha (actualización del seguimiento / comentarios). */
  texto: string | null;
  /** Línea secundaria en gris (coordinador, duración, ubicación, viaje…). */
  extras: string | null;
  /** Tracto, remolques, siniestro y ajustador de la incidencia relacionada. */
  datos: IncidenciaCruzada | null;
}

/**
 * Arma la bitácora del operador. Las incidencias y los seguimientos se toman de
 * INCIDENCIAS y SEGUIMIENTOS (fuente completa, incluye registros históricos);
 * de bitacora_eventos se conservan los demás eventos (viajes, paradas, material, notas…)
 * para no duplicar lo que ya viene de esas tablas.
 */
function lineaDeTiempo(ficha: Ficha360): EventoLinea[] {
  const porId = new Map(ficha.incidencias.map((i) => [i.id, i]));
  const salida: EventoLinea[] = [];

  for (const e of ficha.bitacora) {
    if ((e.tipo === 'incidencia' || e.tipo === 'seguimiento') && e.incidencia_id && porId.has(e.incidencia_id)) continue;
    const inc = e.incidencia_id ? porId.get(e.incidencia_id) ?? null : null;
    let titulo = e.titulo;
    let texto: string | null = null;
    let extrasBase: (string | null)[] = [e.detalle];
    if (e.tipo === 'seguimiento') {
      const m = (e.detalle ?? '').match(/^\s*\[([^\]]+)\]\s*([\s\S]*)$/);
      const folio = e.titulo.replace(/^Seguimiento\s*/i, '').trim();
      titulo = [m ? m[1].trim() : 'Seguimiento', folio].filter(Boolean).join(' · ');
      texto = (m ? m[2] : e.detalle)?.trim() || null;
      extrasBase = [];
    }
    salida.push({
      id: `b-${e.id}`,
      t: tiempo(e.fecha_hora) ?? 0,
      tipo: e.tipo,
      titulo,
      fecha: formatoFecha(e.fecha_hora),
      texto,
      extras: [...extrasBase, e.duracion_min ? `${e.duracion_min} min` : null, e.ubicacion, e.viaje_codigo ? `Viaje ${e.viaje_codigo}` : null]
        .filter(Boolean).join(' · ') || null,
      datos: inc
    });
  }

  for (const i of ficha.incidencias) {
    salida.push({
      id: `i-${i.id}`,
      t: marcaIncidencia(i.fecha, i.hora, i.creadoEn) ?? 0,
      tipo: 'incidencia',
      titulo: `${i.folio ?? 'Sin folio'} · ${i.tipo ?? 'Incidencia'}`,
      fecha: fechaIncidencia(i.fecha, i.hora, i.creadoEn),
      texto: i.comentarios?.trim() || null,
      // Ubicación y coordenadas van dentro del recuadro de datos de la incidencia.
      extras: i.viajeCodigo ? `Viaje ${i.viajeCodigo}` : null,
      datos: i
    });
  }

  for (const sg of ficha.seguimientos) {
    const inc = porId.get(sg.idIncidencia) ?? null;
    const m = (sg.siguientePaso ?? '').match(/^\s*\[([^\]]+)\]\s*([\s\S]*)$/);
    salida.push({
      id: `s-${sg.id}`,
      t: tiempo(sg.fechaHora) ?? 0,
      tipo: 'seguimiento',
      titulo: [m ? m[1].trim() : 'Seguimiento', inc?.folio].filter(Boolean).join(' · '),
      fecha: formatoFecha(sg.fechaHora),
      texto: (m ? m[2] : sg.siguientePaso)?.trim() || null,
      extras: [sg.coordinador ? `Registró ${sg.coordinador}` : null, sg.fechaLimite ? `Límite ${formatoFecha(sg.fechaLimite)}` : null]
        .filter(Boolean).join(' · ') || null,
      datos: inc
    });
  }

  // Lo más reciente arriba.
  return salida.sort((a, b) => b.t - a.t);
}

export function PestanaBitacora({ ficha }: { ficha: Ficha360 }) {
  const [visibles, setVisibles] = useState(POR_PAGINA);
  const eventos = useMemo(() => lineaDeTiempo(ficha), [ficha]);
  const mostrados = eventos.slice(0, visibles);

  return (
    <div className="grid grid-cols-1 gap-4 xl:grid-cols-[minmax(0,1fr)_minmax(320px,440px)]">
      <Tarjeta className="p-5">
        <h3 className="text-xl font-bold">Bitácora del operador</h3>
        {mostrados.length ? (
          <ol className="relative mt-4">
            {mostrados.map((e, i) => (
              <li key={e.id} className="relative flex gap-4 pb-6 last:pb-0">
                {i < mostrados.length - 1 && <span className="absolute left-[9px] top-5 h-full w-0.5 bg-borde" aria-hidden />}
                <span className={`relative z-10 mt-1 size-5 shrink-0 rounded-full border-4 border-superficie ring-2 ring-borde ${COLOR_EVENTO[e.tipo] ?? 'bg-tinta-suave'}`} aria-hidden />
                <EventoBitacoraTexto e={e} />
              </li>
            ))}
          </ol>
        ) : <Vacio>Sin incidencias, seguimientos ni eventos registrados para este operador.</Vacio>}
        {eventos.length > mostrados.length && (
          <button type="button" onClick={() => setVisibles((v) => v + POR_PAGINA)} className="mt-4 text-sm font-semibold text-marca-500 hover:text-marca-700">
            Ver {Math.min(POR_PAGINA, eventos.length - mostrados.length)} eventos anteriores
          </button>
        )}
      </Tarjeta>

      <div className="space-y-4">
        <TarjetaViajeActual viaje={ficha.viajeActual} unidad={ficha.unidad?.eco ?? null} />
        <TarjetaMaterial material={ficha.material} titulo="Préstamo de material" />
      </div>
    </div>
  );
}

/** Tracto · Remolque(s) · No. siniestro · Ajustador y, debajo, Ubicación y Coordenadas (— cuando no aplica). */
function DatosUnidadSiniestro({ i }: { i: IncidenciaCruzada }) {
  const campos: [string, string | null][] = [
    ['Tracto', i.unidadFicha?.eco ?? i.unidad],
    ['Remolque(s)', [i.remolque1Ficha?.eco ?? i.remolque1, i.remolque2Ficha?.eco ?? i.remolque2].filter(Boolean).join(' / ') || null],
    ['No. siniestro', i.noSiniestro],
    ['Ajustador', i.ajustador]
  ];
  return (
    <dl className="mt-1.5 grid grid-cols-2 gap-x-4 gap-y-1.5 rounded-lg border border-borde bg-superficie-suave px-3 py-2 text-[13px] sm:grid-cols-4">
      {campos.map(([k, v]) => (
        <div key={k} className="min-w-0">
          <dt className="text-tinta-suave">{k}</dt>
          <dd className="truncate font-semibold" title={v ?? undefined}>{v?.trim() || '—'}</dd>
        </div>
      ))}
      {/* Ubicación y coordenadas en la misma línea, debajo de tracto y remolques. */}
      <div className="col-span-2 flex min-w-0 flex-wrap gap-x-6 gap-y-1 border-t border-borde pt-1.5 sm:col-span-4">
        <div className="min-w-0 flex-[3_1_240px]">
          <dt className="text-tinta-suave">Ubicación</dt>
          <dd className="font-semibold">{i.ubicacion?.trim() || '—'}</dd>
        </div>
        <div className="min-w-0 flex-[1_1_160px]">
          <dt className="text-tinta-suave">Coordenadas</dt>
          <dd className="font-semibold tabular-nums">{i.coordenadas?.trim() || '—'}</dd>
        </div>
      </div>
    </dl>
  );
}

/** Evento: título en negrita (en seguimientos, el estado registrado: "Cerrada · INC-0108"), fecha, texto y datos de la unidad. */
function EventoBitacoraTexto({ e }: { e: EventoLinea }) {
  return (
    <div className="min-w-0 flex-1">
      <p className="text-[17px] font-bold leading-snug">{e.titulo}</p>
      <p className="text-[15px]">{e.fecha}</p>
      {e.texto && <p className="whitespace-pre-line text-[15px] text-tinta">{e.texto}</p>}
      {e.extras && <p className="text-sm text-tinta-suave">{e.extras}</p>}
      {e.datos && <DatosUnidadSiniestro i={e.datos} />}
    </div>
  );
}

/* ═════════════ Incidencias ═════════════ */

/** Texto de una celda o "—" si no hay dato. */
function valorCelda(v: string | null | undefined): string {
  return v?.trim() || '—';
}

/** "REMOLQUE 1" / "REMOLQUE 2" de la incidencia; null si no tiene ninguno. */
function remolquesDe(i: IncidenciaCruzada): string | null {
  return [i.remolque1, i.remolque2].map((r) => r?.trim()).filter(Boolean).join(' / ') || null;
}

type FiltroIncidencias = 'todas' | 'abierta' | 'cerrada' | 'cancelada';

export function PestanaIncidencias({
  ficha, resaltada, puedeEditar, onNueva, onSeguimiento
}: {
  ficha: Ficha360; resaltada: string | null; puedeEditar: boolean;
  onNueva: () => void; onSeguimiento: (i: IncidenciaCruzada) => void;
}) {
  const [filtro, setFiltro] = useState<FiltroIncidencias>('todas');
  const { incidenciasAbiertas: abiertas, incidenciasCerradas: cerradas } = ficha.resumen;
  const lista = incidenciasRecientes(ficha.incidencias.filter((i) => filtro === 'todas' || i.estatus === filtro));

  return (
    <Tarjeta>
      <div className="flex flex-wrap items-center gap-3 p-5">
        <h3 className="mr-auto text-[22px] font-bold">
          {abiertas} {abiertas === 1 ? 'abierta' : 'abiertas'} · {cerradas} {cerradas === 1 ? 'cerrada' : 'cerradas'}
        </h3>
        <div className="relative">
          <select
            value={filtro}
            onChange={(e) => setFiltro(e.target.value as FiltroIncidencias)}
            aria-label="Filtrar incidencias"
            className={`${claseCampo} w-44 appearance-none bg-superficie pr-10`}
          >
            <option value="todas">Todas</option>
            <option value="abierta">Abiertas</option>
            <option value="cerrada">Cerradas</option>
            <option value="cancelada">Canceladas</option>
          </select>
          <ChevronDown className="pointer-events-none absolute right-3 top-1/2 size-5 -translate-y-1/2 text-tinta-suave" aria-hidden />
        </div>
        {puedeEditar && (
          <button type="button" onClick={onNueva} className={claseBotonPrimario}>
            <Plus className="size-5" aria-hidden /> Registrar incidencia
          </button>
        )}
      </div>

      <div className="overflow-x-auto overscroll-x-contain scroll-smooth px-5 pb-5">
        <table className="w-full min-w-[1480px] border-separate border-spacing-0 overflow-hidden rounded-lg text-left text-[14px]">
          <thead className="bg-superficie-suave text-[13px] font-semibold text-tinta-suave">
            <tr className="[&>th]:whitespace-nowrap [&>th]:px-3 [&>th]:py-3">
              <th>Folio</th>
              <th>Incidencia</th>
              <th>Fecha</th>
              <th>Tracto</th>
              <th>Remolques</th>
              <th>No. Siniestro</th>
              <th>Ajustador</th>
              <th>Ubicación</th>
              <th>Coordenadas</th>
              <th>Prioridad</th>
              <th>Estado</th>
              <th>Alerta de seguimiento</th>
              <th className="sticky right-0 bg-superficie-suave"><span className="sr-only">Acciones</span></th>
            </tr>
          </thead>
          <tbody>
            {lista.map((i) => {
              const marcada = i.id === resaltada;
              const abierta = i.estatus === 'abierta';
              // Fondo opaco de la columna fija (equivale al tono de la fila).
              const fondoFijo = marcada ? 'bg-marca-50' : abierta ? 'bg-[#f0f4fe]' : 'bg-superficie';
              return (
                <tr
                  key={i.id}
                  id={`incidencia-${i.id}`}
                  className={`[&>td]:border-b [&>td]:border-borde [&>td]:px-3 [&>td]:py-3 [&>td]:align-middle ${
                    marcada ? 'bg-marca-50 outline outline-2 -outline-offset-2 outline-marca-500' : abierta ? 'bg-marca-50/60' : ''
                  }`}
                >
                  <td className="whitespace-nowrap font-bold">{i.folio ?? 'Sin folio'}</td>
                  <td className="min-w-[170px]">
                    {i.tipo ?? 'Incidencia'}
                    {i.ultimoSeguimientoTexto && (
                      <span className="block max-w-[240px] truncate text-[13px] text-tinta-suave" title={i.ultimoSeguimientoTexto}>
                        {i.ultimoSeguimientoTexto}
                      </span>
                    )}
                  </td>
                  <td className="whitespace-nowrap">{fechaIncidencia(i.fecha, i.hora, i.creadoEn)}</td>
                  <td className="whitespace-nowrap font-semibold">{valorCelda(i.unidad)}</td>
                  <td className="whitespace-nowrap">{valorCelda(remolquesDe(i))}</td>
                  <td className="whitespace-nowrap">{valorCelda(i.noSiniestro)}</td>
                  <td className="max-w-[160px] truncate" title={i.ajustador?.trim() || undefined}>{valorCelda(i.ajustador)}</td>
                  <td className="min-w-[180px] max-w-[260px]">
                    <span className="line-clamp-2" title={i.ubicacion?.trim() || undefined}>{valorCelda(i.ubicacion)}</span>
                  </td>
                  <td className="whitespace-nowrap font-mono text-[12.5px] tabular-nums text-tinta">{valorCelda(i.coordenadas)}</td>
                  <td><Pildora tono={tonoPrioridad(i.prioridad)}>{i.prioridad}</Pildora></td>
                  <td className="whitespace-nowrap"><Pildora tono={tonoEstadoIncidencia(i.estadoVisual)}>{i.estadoVisual}</Pildora></td>
                  <td className="whitespace-nowrap"><PildoraAlerta estatus={i.estatus} alerta={i.alerta} /></td>
                  <td className={`sticky right-0 whitespace-nowrap text-right shadow-[-10px_0_10px_-10px_rgba(0,0,0,0.18)] ${fondoFijo}`}>
                    {abierta && puedeEditar && (
                      <button type="button" onClick={() => onSeguimiento(i)} className={claseBotonFila}>Registrar seguimiento</button>
                    )}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
        {!lista.length && <Vacio>Sin incidencias {filtro === 'todas' ? 'registradas' : 'con este filtro'}.</Vacio>}
      </div>
    </Tarjeta>
  );
}

/* ═════════════ Viajes ═════════════ */

export function PestanaViajes({ ficha, onVerViaje }: { ficha: Ficha360; onVerViaje: (v: Viaje) => void }) {
  const actual = ficha.viajeActual;
  const historial = ficha.viajes.filter((v) => v.id !== actual?.id);
  const columnas: [string, string | null][] = actual ? [
    ['Origen', actual.origen], ['Destino', actual.destino],
    ['Unidad', actual.unidadEco ?? ficha.unidad?.eco ?? null], ['Salida', formatoFecha(actual.fechaSalida)]
  ] : [];

  return (
    <div className="space-y-4">
      <Tarjeta className="p-5">
        <div className="flex gap-4">
          <IconoTarjeta><Truck aria-hidden /></IconoTarjeta>
          <div className="min-w-0 flex-1">
            <div className="flex flex-wrap items-center gap-3">
              <h3 className="text-[22px] font-bold">Viaje actual{actual ? ` · ${actual.codigo}` : ''}</h3>
              {actual && <Pildora tono={tonoViaje(actual.estatus)}>{actual.estatus}</Pildora>}
              {actual && (
                <button type="button" onClick={() => onVerViaje(actual)} className="ml-auto text-[15px] font-semibold text-marca-500 hover:text-marca-700">
                  Ver viaje
                </button>
              )}
            </div>
            {actual ? (
              <>
                <dl className="mt-3 grid grid-cols-2 gap-y-3 md:grid-cols-4 md:divide-x md:divide-borde">
                  {columnas.map(([k, v]) => (
                    <div key={k} className="md:px-5 md:first:pl-0">
                      <dt className="text-sm text-tinta-suave">{k}:</dt>
                      <dd className="text-[17px] font-medium">{v ?? '—'}</dd>
                    </div>
                  ))}
                </dl>
                <div className="mt-4 max-w-xl"><BarraAvance pct={actual.avancePct} /></div>
              </>
            ) : <p className="mt-1 text-[15px] text-tinta-suave">Sin viaje en curso.</p>}
          </div>
        </div>
      </Tarjeta>

      <Tarjeta>
        <h3 className="px-5 pb-3 pt-5 text-[22px] font-bold">Historial de viajes</h3>
        <div className="overflow-x-auto px-5 pb-5">
          <table className="w-full min-w-[640px] text-left text-[15px]">
            <thead className="bg-superficie-suave text-sm font-semibold text-tinta-suave">
              <tr>
                <th className="px-4 py-3">Viaje</th>
                <th className="px-4 py-3">Fecha</th>
                <th className="px-4 py-3">Origen</th>
                <th className="px-4 py-3">Destino</th>
                <th className="px-4 py-3">Estado</th>
                <th className="px-4 py-3"><span className="sr-only">Acciones</span></th>
              </tr>
            </thead>
            <tbody className="divide-y divide-borde border-b border-borde">
              {historial.map((v) => (
                <tr key={v.id}>
                  <td className="px-4 py-3 font-bold">{v.codigo}</td>
                  <td className="whitespace-nowrap px-4 py-3">{formatoFecha(v.fechaSalida, { hora: false })}</td>
                  <td className="px-4 py-3">{v.origen ?? '—'}</td>
                  <td className="px-4 py-3">{v.destino ?? '—'}</td>
                  <td className="px-4 py-3"><Pildora tono={tonoViaje(v.estatus)}>{v.estatus}</Pildora></td>
                  <td className="px-4 py-3 text-right">
                    <button type="button" onClick={() => onVerViaje(v)} className="font-semibold text-marca-500 hover:text-marca-700">Ver viaje</button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
          {!historial.length && <Vacio>Sin viajes anteriores.</Vacio>}
        </div>
      </Tarjeta>
    </div>
  );
}

/* ═════════════ Evaluación ═════════════ */

const PERIODOS = [
  { dias: 30, nombre: 'Últimos 30 días' },
  { dias: 90, nombre: 'Últimos 90 días' },
  { dias: 180, nombre: 'Últimos 6 meses' },
  { dias: 365, nombre: 'Último año' }
] as const;

export function PestanaEvaluacion({ ficha, onVerIncidencia }: { ficha: Ficha360; onVerIncidencia: (id: string) => void }) {
  const [dias, setDias] = useState<number>(90);

  const datos = useMemo(() => {
    const ahora = Date.now();
    const desde = ahora - dias * 86_400_000;
    const enPeriodo = (t: number | null) => t !== null && t >= desde && t <= ahora + 86_400_000;
    const fechaInc = (i: IncidenciaCruzada) => tiempo(i.fecha) ?? tiempo(i.creadoEn);

    const incidencias = ficha.incidencias.filter((i) => enPeriodo(fechaInc(i)));
    const seguimientos = ficha.seguimientos.filter((s) => enPeriodo(tiempo(s.fechaHora)));
    const viajes = ficha.viajes.filter((v) => v.estatus === 'Finalizado' && enPeriodo(tiempo(v.fechaLlegada ?? v.fechaSalida)));

    // Meses del período (al menos 3 para que la tendencia sea legible).
    const meses: string[] = [];
    const cursor = new Date(Math.min(desde, ahora - 60 * 86_400_000));
    cursor.setUTCDate(15);
    while (claveMes(cursor) <= claveMes(new Date(ahora))) {
      if (!meses.includes(claveMes(cursor))) meses.push(claveMes(cursor));
      cursor.setUTCMonth(cursor.getUTCMonth() + 1);
    }
    const conteo = new Map(meses.map((m) => [m, 0]));
    for (const i of ficha.incidencias) {
      const t = fechaInc(i);
      if (t === null) continue;
      const k = claveMes(new Date(t));
      if (conteo.has(k)) conteo.set(k, (conteo.get(k) ?? 0) + 1);
    }
    return {
      incidencias: incidencias.length, seguimientos: seguimientos.length, viajes: viajes.length,
      tendencia: meses.map((m) => ({ mes: m, valor: conteo.get(m) ?? 0 }))
    };
  }, [dias, ficha.incidencias, ficha.seguimientos, ficha.viajes]);

  const ultima: Seguimiento | undefined = ficha.seguimientos[0];
  const incUltima = ultima ? ficha.incidencias.find((i) => i.id === ultima.idIncidencia) : undefined;

  return (
    <Tarjeta className="p-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h3 className="text-[22px] font-bold">Indicadores y revisión del operador</h3>
        <div className="relative">
          <select
            value={dias}
            onChange={(e) => setDias(Number(e.target.value))}
            aria-label="Período"
            className={`${claseCampo} w-52 appearance-none bg-superficie pr-10`}
          >
            {PERIODOS.map((p) => <option key={p.dias} value={p.dias}>{p.nombre}</option>)}
          </select>
          <ChevronDown className="pointer-events-none absolute right-3 top-1/2 size-5 -translate-y-1/2 text-tinta-suave" aria-hidden />
        </div>
      </div>

      <div className="mt-4 grid grid-cols-1 gap-4 sm:grid-cols-3">
        <Kpi titulo="Incidencias" valor={datos.incidencias} clase="border-borde bg-superficie" />
        <Kpi titulo="Seguimientos registrados" valor={datos.seguimientos} clase="border-alerta-borde bg-alerta-fondo text-alerta-texto" />
        <Kpi titulo="Viajes finalizados" valor={datos.viajes} clase="border-marca-100 bg-marca-50" />
      </div>

      {/* KPIs operativos y telemetría arriba; la tendencia y la última revisión quedan abajo. */}
      <KpisTelemetria ficha={ficha} dias={dias} />

      <div className="mt-4 grid grid-cols-1 gap-4 lg:grid-cols-[minmax(0,1fr)_minmax(260px,320px)]">
        <div className="rounded-tarjeta border border-borde p-4">
          <h4 className="text-lg font-bold">Tendencia mensual de incidencias</h4>
          <GraficaTendencia puntos={datos.tendencia} />
        </div>

        <div className="rounded-tarjeta border border-borde p-5">
          <div className="flex items-center gap-3">
            <IconoTarjeta><CalendarCheck aria-hidden /></IconoTarjeta>
            <h4 className="text-xl font-bold">Última revisión</h4>
          </div>
          {ultima ? (
            <>
              <p className="mt-3 text-[15px]">
                Se revisó el seguimiento de {incUltima?.tipo ? `${incUltima.tipo.toLowerCase()}` : 'la incidencia'}
                {incUltima?.folio ? ` (${incUltima.folio})` : ''}.
              </p>
              {ultima.siguientePaso && <p className="mt-1 line-clamp-3 text-sm text-tinta-suave">{ultima.siguientePaso}</p>}
              <p className="mt-1 text-sm text-tinta-suave">{formatoFecha(ultima.fechaHora)}{ultima.coordinador ? ` · ${ultima.coordinador}` : ''}</p>
              <button
                type="button"
                onClick={() => onVerIncidencia(ultima.idIncidencia)}
                className="mt-4 text-lg font-semibold text-marca-500 hover:text-marca-700"
              >
                Ver revisión →
              </button>
            </>
          ) : <p className="mt-3 text-[15px] text-tinta-suave">Aún no hay seguimientos registrados.</p>}
        </div>
      </div>

      <p className="mt-4 flex gap-2 rounded-lg bg-marca-50 px-3 py-2.5 text-sm text-tinta-suave">
        <Info className="mt-0.5 size-4 shrink-0 text-marca-500" aria-hidden />
        Indicadores informativos calculados con los registros del período. No generan calificaciones ni penalizaciones.
      </p>
    </Tarjeta>
  );
}

/* ───────── KPIs operativos y telemetría ───────── */

const SIN_REGISTROS = 'Sin registros';
const pctTexto = (n: number, d: number) => `${Math.round((n / d) * 100)}%`;
const fmtNum = (n: number) => n.toLocaleString('es-MX');

/** 135 -> "2h 15m"; 45 -> "0h 45m". */
function horasMinutos(min: number): string {
  const total = Math.round(min);
  return `${Math.floor(total / 60)}h ${total % 60}m`;
}

/** "Sí" / "Si" / "SI" -> true; "No" -> false; otro valor ("No intentado", vacío) -> null. */
function contesto(v: string | null): boolean | null {
  const k = (v ?? '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').trim().toUpperCase();
  if (k === 'SI') return true;
  if (k === 'NO') return false;
  return null;
}

function TarjetaKpi({ titulo, valor, detalle, icono }: {
  titulo: string; valor: string; detalle?: React.ReactNode; icono: React.ReactNode;
}) {
  const vacio = valor === SIN_REGISTROS;
  return (
    <div className="flex min-w-0 flex-col rounded-tarjeta border border-borde bg-superficie p-4">
      <div className="flex items-start gap-2">
        <span className="mt-0.5 text-marca-500 [&>svg]:size-5">{icono}</span>
        <p className="text-[15px] font-medium leading-snug">{titulo}</p>
      </div>
      <p className={vacio ? 'mt-2 text-xl font-semibold text-tinta-suave' : 'mt-1 text-3xl font-bold tabular-nums'}>{valor}</p>
      {detalle && <div className="mt-1 text-sm leading-snug text-tinta-suave">{detalle}</div>}
    </div>
  );
}

function KpisTelemetria({ ficha, dias }: { ficha: Ficha360; dias: number }) {
  const k = useMemo(() => {
    const ahora = Date.now();
    const desde = ahora - dias * 86_400_000;
    const enPeriodo = (t: number | null) => t !== null && t >= desde && t <= ahora + 86_400_000;
    const tel = ficha.telemetria;

    // 1 y 5 · INCIDENCIAS (Operación)
    const incidencias = ficha.incidencias.filter((i) => enPeriodo(tiempo(i.fecha) ?? tiempo(i.creadoEn)));
    const porPrioridad = PRIORIDADES.map((p) => ({ p, n: incidencias.filter((i) => i.prioridad === p).length })).filter((x) => x.n);
    const tipos = new Map<string, number>();
    for (const i of incidencias) {
      const t = i.tipo?.trim() || 'Sin tipo';
      tipos.set(t, (tipos.get(t) ?? 0) + 1);
    }
    const topTipos = [...tipos.entries()].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0], 'es')).slice(0, 3);
    const respuestas = incidencias.map((i) => contesto(i.contesto)).filter((x): x is boolean => x !== null);

    // 2 · CAMARAS
    const camaras = tel.camaras.filter((c) => enPeriodo(c.t));
    const semanas = [...new Set(camaras.map((c) => c.semana))].sort((a, b) => a - b);

    // 3 · VELOCIDADES
    const velocidades = tel.velocidades.filter((v) => enPeriodo(v.t));
    const conKmh = velocidades.map((v) => v.kmh).filter((v): v is number => v !== null);

    // 4, 6, 7 y 8 · ESTADIAS
    const estadias = tel.estadias.filter((e) => enPeriodo(e.t));
    const duraciones = estadias.map((e) => e.minutos).filter((m): m is number => m !== null);

    return {
      incidencias: incidencias.length, porPrioridad, topTipos,
      contesto: { si: respuestas.filter(Boolean).length, total: respuestas.length },
      camaras: camaras.length ? { pct: camaras.reduce((s, c) => s + c.pct, 0) / camaras.length, semanas } : null,
      velocidades: { total: velocidades.length, maxima: conKmh.length ? Math.max(...conKmh) : null },
      estadias: {
        total: estadias.length,
        noAutorizadas: estadias.filter((e) => e.noAutorizada).length,
        maxMin: duraciones.length ? Math.max(...duraciones) : null,
        cerca: estadias.filter((e) => e.distanciaM !== null && e.distanciaM < 500).length,
        riesgo: estadias.filter((e) => e.zonaRiesgo).length
      }
    };
  }, [dias, ficha.incidencias, ficha.telemetria]);

  const e = k.estadias;
  const rangoSemanas = k.camaras?.semanas.length
    ? k.camaras.semanas.length === 1
      ? `semana S${k.camaras.semanas[0]}`
      : `${k.camaras.semanas.length} semanas (S${k.camaras.semanas[0]}–S${k.camaras.semanas[k.camaras.semanas.length - 1]})`
    : '';

  return (
    <section aria-labelledby="titulo-kpis-telemetria" className="mt-4 rounded-tarjeta border border-borde p-4">
      <h4 id="titulo-kpis-telemetria" className="text-lg font-bold">KPIs operativos y telemetría del operador</h4>
      <div className="mt-3 grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <TarjetaKpi
          titulo="Incidencias presentadas"
          icono={<AlertTriangle aria-hidden />}
          valor={k.incidencias ? fmtNum(k.incidencias) : '0'}
          detalle={k.incidencias ? (
            <>
              <p>{k.porPrioridad.map((x) => `${x.p} ${x.n}`).join(' · ')}</p>
              <p className="truncate" title={k.topTipos.map(([t, n]) => `${t} (${n})`).join(', ')}>
                {k.topTipos.map(([t, n]) => `${t} (${n})`).join(', ')}
              </p>
            </>
          ) : 'Sin incidencias en el período.'}
        />
        <TarjetaKpi
          titulo="Cámaras visibles"
          icono={<Video aria-hidden />}
          valor={k.camaras ? `${Math.round(k.camaras.pct)}%` : SIN_REGISTROS}
          detalle={k.camaras ? `Promedio de visibilidad · ${rangoSemanas}` : 'Sin semanas de visibilidad en el período.'}
        />
        <TarjetaKpi
          titulo="Excesos de velocidad"
          icono={<Gauge aria-hidden />}
          valor={fmtNum(k.velocidades.total)}
          detalle={k.velocidades.maxima !== null
            ? <>Velocidad máxima: <span className="font-semibold text-tinta">{fmtNum(Math.round(k.velocidades.maxima))} km/h</span></>
            : 'Velocidad máxima: sin registros'}
        />
        <TarjetaKpi
          titulo="Estadías no autorizadas"
          icono={<MapPinOff aria-hidden />}
          valor={e.total ? pctTexto(e.noAutorizadas, e.total) : SIN_REGISTROS}
          detalle={e.total ? `${fmtNum(e.noAutorizadas)} de ${fmtNum(e.total)} estadías` : undefined}
        />
        <TarjetaKpi
          titulo="Respuesta telefónica (¿OP contestó?)"
          icono={<PhoneCall aria-hidden />}
          valor={k.contesto.total ? pctTexto(k.contesto.si, k.contesto.total) : SIN_REGISTROS}
          detalle={k.contesto.total ? `Contestó ${fmtNum(k.contesto.si)} de ${fmtNum(k.contesto.total)} intentos` : undefined}
        />
        <TarjetaKpi
          titulo="Tiempo máximo detenido"
          icono={<Timer aria-hidden />}
          valor={e.maxMin !== null ? horasMinutos(e.maxMin) : SIN_REGISTROS}
          detalle={e.maxMin !== null ? `Mayor estadía de ${fmtNum(e.total)} registradas` : undefined}
        />
        <TarjetaKpi
          titulo="Estadías a menos de 500 m del sitio"
          icono={<MapPin aria-hidden />}
          valor={e.total ? fmtNum(e.cerca) : SIN_REGISTROS}
          detalle={e.total ? `${pctTexto(e.cerca, e.total)} de ${fmtNum(e.total)} estadías` : undefined}
        />
        <TarjetaKpi
          titulo="Estadías en zonas de riesgo"
          icono={<ShieldAlert aria-hidden />}
          valor={e.total ? fmtNum(e.riesgo) : SIN_REGISTROS}
          detalle={e.total ? `De ${fmtNum(e.total)} estadías en el período` : undefined}
        />
      </div>
    </section>
  );
}

function Kpi({ titulo, valor, clase }: { titulo: string; valor: number; clase: string }) {
  return (
    <div className={`rounded-tarjeta border p-4 ${clase}`}>
      <p className="text-[17px] font-medium">{titulo}</p>
      <p className="mt-1 text-4xl font-bold tabular-nums">{valor}</p>
    </div>
  );
}

/* ═════════════ Material ═════════════ */

export function PestanaMaterial({
  ficha, puedeEditar, onPrestamo, onDevolucion
}: {
  ficha: Ficha360; puedeEditar: boolean; onPrestamo: () => void; onDevolucion: (m: PrestamoMaterial) => void;
}) {
  const lista = [...ficha.material].sort((a, b) =>
    Number(pendiente(b)) - Number(pendiente(a)) || (tiempo(b.fechaPrestamo) ?? 0) - (tiempo(a.fechaPrestamo) ?? 0));

  return (
    <Tarjeta className="p-5">
      <h3 className="text-[22px] font-bold">Préstamos y devoluciones</h3>
      <div className="mt-4 flex flex-wrap items-center gap-4">
        <div className="min-w-44 rounded-tarjeta border border-alerta-borde bg-alerta-fondo px-5 py-3 text-alerta-texto">
          <p className="text-[17px] font-medium">Por devolver</p>
          <p className="text-3xl font-bold tabular-nums">{ficha.resumen.materialPorDevolver}</p>
        </div>
        <div className="min-w-44 rounded-tarjeta border border-exito-borde bg-exito-fondo px-5 py-3 text-exito-texto">
          <p className="text-[17px] font-medium">Devueltos</p>
          <p className="text-3xl font-bold tabular-nums">{ficha.resumen.materialDevuelto}</p>
        </div>
        {puedeEditar && (
          <button type="button" onClick={onPrestamo} className={`${claseBotonPrimario} ml-auto h-12`}>
            <Plus className="size-5" aria-hidden /> Registrar préstamo
          </button>
        )}
      </div>

      <div className="mt-5 overflow-x-auto">
        <table className="w-full min-w-[680px] text-left text-[15px]">
          <thead className="bg-superficie-suave text-sm font-semibold text-tinta-suave">
            <tr>
              <th className="px-4 py-3">Material</th>
              <th className="px-4 py-3">Entrega</th>
              <th className="px-4 py-3">Devolución prevista</th>
              <th className="px-4 py-3">Estado</th>
              <th className="px-4 py-3"><span className="sr-only">Acciones</span></th>
            </tr>
          </thead>
          <tbody className="divide-y divide-borde border-b border-borde">
            {lista.map((m) => (
              <tr key={m.id} className={pendiente(m) ? 'bg-marca-50/60' : ''}>
                <td className="px-4 py-3">
                  <span className="font-bold">{m.material ?? '—'}</span>
                  {(m.condicionesEntrega ?? m.condicionesPrestamo) && (
                    <span className="block max-w-[280px] truncate text-sm text-tinta-suave" title={m.condicionesEntrega ?? m.condicionesPrestamo ?? ''}>
                      {m.condicionesEntrega ? `Entrega: ${m.condicionesEntrega}` : `Préstamo: ${m.condicionesPrestamo}`}
                    </span>
                  )}
                </td>
                <td className="whitespace-nowrap px-4 py-3">{formatoFecha(m.fechaPrestamo)}</td>
                <td className="whitespace-nowrap px-4 py-3">
                  {formatoFecha(m.fechaPrevistaDevolucion)}
                  {m.fechaEntrega && <span className="block text-sm text-tinta-suave">Devuelto: {formatoFecha(m.fechaEntrega)}</span>}
                </td>
                <td className="px-4 py-3"><Pildora tono={tonoMaterial(m.estado)}>{m.estado}</Pildora></td>
                <td className="px-4 py-3 text-right">
                  {pendiente(m) && puedeEditar && (
                    <button type="button" onClick={() => onDevolucion(m)} className={claseBotonFila}>Registrar devolución</button>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
        {!lista.length && <Vacio>Sin préstamos de material registrados.</Vacio>}
      </div>
    </Tarjeta>
  );
}

/* ═════════════ Datos ═════════════ */

/** Antigüedad desde la fecha de ingreso ("AAAA-MM-DD"): "2 años y 5 meses", "8 meses", "1 año". */
function antiguedadDesde(ingreso: string, hoy = new Date()): string | null {
  const m = ingreso.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (!m) return null;
  const [a, mes, d] = [+m[1], +m[2], +m[3]];
  let meses = (hoy.getFullYear() - a) * 12 + (hoy.getMonth() + 1 - mes);
  if (hoy.getDate() < d) meses -= 1;
  if (meses < 0) return null;
  const anios = Math.floor(meses / 12);
  const resto = meses % 12;
  const tA = `${anios} ${anios === 1 ? 'año' : 'años'}`;
  const tM = `${resto} ${resto === 1 ? 'mes' : 'meses'}`;
  if (!anios && !resto) return 'Menos de 1 mes';
  if (!anios) return tM;
  return resto ? `${tA} y ${tM}` : tA;
}

export function PestanaDatos({
  operador, puedeEditar, campoFoco
}: { operador: Operador; puedeEditar: boolean; campoFoco: keyof Operador | null }) {
  // Tras guardar, router.refresh() trae los valores nuevos: `inicial` se recalcula y el formulario queda sin cambios.
  return <FormularioDatos operador={operador} puedeEditar={puedeEditar} campoFoco={campoFoco} />;
}

function FormularioDatos({
  operador, puedeEditar, campoFoco
}: { operador: Operador; puedeEditar: boolean; campoFoco: keyof Operador | null }) {
  const router = useRouter();
  const ids = useId();
  const inicial = {
    fechaIngreso: aFechaInput(operador.fechaIngreso),
    telefono: operador.telefono ?? '',
    fechaNacimiento: aFechaInput(operador.fechaNacimiento),
    edad: operador.edad ?? '',
    licenciaFederal: operador.licenciaFederal ?? '',
    vigenciaLicencia: aFechaInput(operador.vigenciaLicencia),
    nss: operador.nss ?? '',
    contactoEmergencia: operador.contactoEmergencia ?? '',
    parentesco: operador.parentesco ?? '',
    telefonoEmergencia: operador.telefonoEmergencia ?? ''
  };
  const [v, setV] = useState(inicial);
  const [verificado, setVerificado] = useState(operador.contactoVerificado);
  const [error, setError] = useState<string | null>(null);
  const [guardado, setGuardado] = useState(false);
  const [enviando, iniciar] = useTransition();
  const hallazgos = new Set(calidadDatosOperador(operador).map((h) => h.campo));

  const cambiado = JSON.stringify(v) !== JSON.stringify(inicial) || verificado !== operador.contactoVerificado;
  const cambiar = (k: keyof typeof inicial) => (e: React.ChangeEvent<HTMLInputElement>) => {
    setGuardado(false);
    setV((x) => ({ ...x, [k]: e.target.value }));
  };

  // EDAD se sugiere a partir de la fecha de nacimiento.
  function alCambiarNacimiento(e: React.ChangeEvent<HTMLInputElement>) {
    const f = e.target.value;
    setGuardado(false);
    setV((x) => {
      const n = new Date(`${f}T12:00:00`);
      if (!f || Number.isNaN(n.getTime())) return { ...x, fechaNacimiento: f };
      const hoy = new Date();
      let edad = hoy.getFullYear() - n.getFullYear();
      if (hoy.getMonth() < n.getMonth() || (hoy.getMonth() === n.getMonth() && hoy.getDate() < n.getDate())) edad--;
      return { ...x, fechaNacimiento: f, edad: edad > 0 && edad < 100 ? String(edad) : x.edad };
    });
  }

  function guardar(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    if (verificado && (!v.contactoEmergencia.trim() || !v.telefonoEmergencia.trim())) {
      return setError('Para verificar el contacto captura nombre y teléfono de emergencia.');
    }
    iniciar(async () => {
      const r = await guardarDatosOperador({
        noEmpleado: operador.noEmpleado,
        ...Object.fromEntries(Object.entries(v).map(([k, x]) => [k, x.trim() || null])) as Omit<Parameters<typeof guardarDatosOperador>[0], 'noEmpleado' | 'contactoVerificado'>,
        contactoVerificado: verificado
      });
      if (!r.ok) return setError(r.error);
      setGuardado(true);
      router.refresh();
    });
  }

  const campo = (
    clave: keyof typeof inicial, etiqueta: string,
    extra: React.InputHTMLAttributes<HTMLInputElement> = {}
  ) => {
    const falta = hallazgos.has(clave as keyof Operador) || (clave === 'fechaIngreso' && !v.fechaIngreso);
    return (
      <div>
        <Etiqueta htmlFor={`${ids}-${clave}`}>{etiqueta}</Etiqueta>
        <input
          id={`${ids}-${clave}`}
          value={v[clave]}
          onChange={clave === 'fechaNacimiento' ? alCambiarNacimiento : cambiar(clave)}
          disabled={!puedeEditar || enviando}
          autoFocus={campoFoco === clave}
          aria-describedby={falta ? `${ids}-${clave}-nota` : undefined}
          className={`${claseCampo} ${falta ? 'border-alerta-borde bg-alerta-fondo/40' : ''}`}
          {...extra}
        />
        {falta && <p id={`${ids}-${clave}-nota`} className="mt-1 text-xs font-semibold text-alerta-texto">No registrado</p>}
      </div>
    );
  };

  /** Campo de solo lectura con el mismo aspecto que los editables. */
  const soloLectura = (clave: string, etiqueta: string, valor: string, nota?: string) => (
    <div>
      <Etiqueta htmlFor={`${ids}-${clave}`}>{etiqueta}</Etiqueta>
      <input
        id={`${ids}-${clave}`}
        value={valor}
        readOnly
        aria-describedby={!valor || nota ? `${ids}-${clave}-nota` : undefined}
        className={`${claseCampo} cursor-default text-tinta-suave ${valor ? '' : 'border-alerta-borde bg-alerta-fondo/40'}`}
      />
      {(!valor || nota) && (
        <p id={`${ids}-${clave}-nota`} className="mt-1 text-xs text-tinta-suave">
          {!valor
            ? <span className="font-semibold text-alerta-texto">No registrado</span>
            : <span className="block first-letter:uppercase">{nota}</span>}
        </p>
      )}
    </div>
  );

  // ANTIGÜEDAD se calcula con la fecha de ingreso; sin fecha se muestra el valor guardado.
  const antiguedadCalculada = v.fechaIngreso ? antiguedadDesde(v.fechaIngreso) : null;
  const antiguedad = antiguedadCalculada ?? operador.antiguedad ?? '';

  return (
    <form onSubmit={guardar} noValidate className="space-y-4">
      {!puedeEditar && (
        <p className="flex gap-2 rounded-lg border border-borde bg-superficie-suave px-4 py-3 text-sm text-tinta-suave">
          <Info className="mt-0.5 size-4 shrink-0" aria-hidden /> Tu perfil solo permite consultar estos datos.
        </p>
      )}

      <div className="grid grid-cols-1 gap-4 xl:grid-cols-2">
        <Tarjeta className="p-5">
          <div className="mb-4 flex items-center gap-3">
            <IconoTarjeta><UserRound aria-hidden /></IconoTarjeta>
            <h3 className="text-xl font-bold">Datos personales</h3>
          </div>
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            {soloLectura('noEmpleado', 'No. de empleado', etiquetaEmpleado(operador.noEmpleado), 'solo lectura')}
            {campo('fechaIngreso', 'Fecha de ingreso', { type: 'date', max: hoyLocal() })}
            {soloLectura('antiguedad', 'Antigüedad en la empresa', antiguedad,
              antiguedadCalculada ? 'calculada con la fecha de ingreso' : 'valor guardado')}
            {campo('telefono', 'Teléfono', { type: 'tel', inputMode: 'tel', maxLength: 30, placeholder: '55 1234 5678' })}
            {campo('fechaNacimiento', 'Fecha de nacimiento', { type: 'date' })}
            {campo('edad', 'Edad', { inputMode: 'numeric', maxLength: 2, placeholder: 'Años' })}
          </div>
        </Tarjeta>

        <Tarjeta className="p-5">
          <div className="mb-4 flex items-center gap-3">
            <IconoTarjeta><ShieldCheck aria-hidden /></IconoTarjeta>
            <h3 className="text-xl font-bold">Licencia y seguridad social</h3>
          </div>
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            {campo('licenciaFederal', 'Licencia federal', { maxLength: 30 })}
            {campo('vigenciaLicencia', 'Vigencia de la licencia', { type: 'date' })}
            {campo('nss', 'NSS', { inputMode: 'numeric', maxLength: 13, placeholder: '11 dígitos' })}
          </div>
        </Tarjeta>

        <Tarjeta className="p-5 xl:col-span-2">
          <div className="mb-4 flex items-center gap-3">
            <IconoTarjeta><Phone aria-hidden /></IconoTarjeta>
            <h3 className="text-xl font-bold">Contacto de emergencia</h3>
          </div>
          <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
            {campo('contactoEmergencia', 'Nombre del contacto', { maxLength: 120 })}
            {campo('parentesco', 'Parentesco', { maxLength: 60 })}
            {campo('telefonoEmergencia', 'Teléfono', { type: 'tel', inputMode: 'tel', maxLength: 30 })}
          </div>
          <label className={`mt-5 flex w-fit items-center gap-3 ${puedeEditar ? 'cursor-pointer' : 'opacity-70'}`}>
            <button
              type="button"
              role="switch"
              aria-checked={verificado}
              disabled={!puedeEditar || enviando}
              autoFocus={campoFoco === 'contactoVerificado'}
              onClick={() => { setGuardado(false); setVerificado((x) => !x); }}
              className={`relative h-7 w-12 shrink-0 rounded-full transition-colors ${verificado ? 'bg-marca-500' : 'bg-borde'}`}
            >
              <span className={`absolute top-1 size-5 rounded-full bg-white shadow transition-transform ${verificado ? 'translate-x-6' : 'translate-x-1'}`} />
            </button>
            <span className="text-[15px] font-semibold">Contacto verificado</span>
          </label>
        </Tarjeta>
      </div>

      {error && (
        <p role="alert" className="rounded-lg border border-critico-borde bg-critico-fondo px-3 py-2 text-sm text-critico-texto">{error}</p>
      )}

      {puedeEditar && (
        <div className="flex items-center justify-end gap-3">
          {guardado && !cambiado && (
            <span role="status" className="flex items-center gap-1.5 text-sm font-semibold text-exito-texto">
              <CheckCircle2 className="size-4" aria-hidden /> Datos guardados
            </span>
          )}
          <button type="button" disabled={!cambiado || enviando} onClick={() => { setV(inicial); setVerificado(operador.contactoVerificado); setError(null); }}
            className="h-11 rounded-lg px-4 text-[15px] font-semibold text-tinta-suave hover:bg-fondo disabled:opacity-50">
            Descartar cambios
          </button>
          <button type="submit" disabled={!cambiado || enviando} className={claseBotonPrimario}>
            {enviando && <LoaderCircle className="size-4 animate-spin" aria-hidden />}
            Guardar datos
          </button>
        </div>
      )}
    </form>
  );
}
