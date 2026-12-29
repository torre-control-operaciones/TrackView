'use client';

import Link from 'next/link';
import { useEffect, useMemo, useState, useTransition } from 'react';
import {
  ArrowLeftRight, Check, ChevronDown, ChevronRight, LoaderCircle, MessageSquareText, SendHorizontal
} from 'lucide-react';
import { IndicadorVivo, useTiempoReal } from '@/components/tiempo-real/TiempoReal';
import { PanelSeguimiento } from '@/components/centro-control/PanelSeguimiento';
import type { IncidenciaCentro } from '@/components/centro-control/tipos';
import { confirmarRecepcion, registrarEntrega } from '@/app/(app)/entrega-turno/acciones';
import { fechaHoraOperacion } from '@/lib/utils/formato';
import type { BorradorEntrega } from '@/lib/services/entregas-turno.service';
import type { EntregaTurno as FilaEntrega } from '@/lib/types/dominio';
import type { Turno } from '@/lib/types/operacion';
import { formatearNombreOperador } from '@/lib/utils/nombres';
import { TURNOS, turnoDe, turnoSiguiente } from '@/lib/utils/turnos';

const SIN_AREA = 'Sin asignar';
/** Reevalúa el turno en curso (cambia solo a las 07:00 y 19:00, hora de México). */
const TICK_TURNO_MS = 60_000;
const TABLAS_TIEMPO_REAL = ['INCIDENCIAS', 'SEGUIMIENTOS', 'entregas_turno'] as const;
const MAX_OBSERVACIONES = 2000;

/** Estado histórico mostrado (en la base: 'Pendiente de recepción' | 'Recibida'). */
function EstadoEntrega({ estatus }: { estatus: FilaEntrega['estatus'] }) {
  const recibido = estatus === 'Recibida';
  return (
    <span className={`inline-flex items-center whitespace-nowrap rounded-full border px-3 py-1 text-[13.5px] font-semibold leading-none ${
      recibido ? 'border-exito-borde bg-exito-fondo text-exito-texto' : 'border-[#efd38f] bg-alerta-pildora text-alerta-texto'
    }`}>
      {recibido ? 'Recibido' : 'Pendiente de recepción'}
    </span>
  );
}

function Kpi({ titulo, valor, tono }: { titulo: string; valor: number; tono: 'neutro' | 'critico' | 'alerta' }) {
  const e = {
    neutro: ['border-borde bg-superficie', 'text-tinta', 'text-tinta'],
    critico: ['border-critico-borde bg-critico-fondo', 'text-critico-texto', 'text-critico-texto'],
    alerta: ['border-[#ecd28e] bg-alerta-fondo', 'text-alerta-texto', 'text-alerta-texto']
  }[tono];
  return (
    <div className={`rounded-[10px] border px-3 pb-3 pt-2.5 shadow-[0_1px_3px_rgba(6,18,36,0.06)] sm:px-4 ${e[0]}`}>
      <p className={`text-[13px] font-semibold leading-tight sm:text-[16px] ${e[1]}`}>{titulo}</p>
      <p className={`mt-0.5 text-[32px] font-bold leading-none tabular-nums ${e[2]}`}>{valor}</p>
    </div>
  );
}

export interface PropsEntregaTurno {
  borrador: BorradorEntrega;
  incidencias: IncidenciaCentro[];
  /** Últimas entregas (más reciente primero). */
  entregas: FilaEntrega[];
  usuario: { id: string; nombre: string };
  puedeEditar: boolean;
  /** Puede confirmar recepciones (rol operativo o permiso de edición). */
  puedeRecibir: boolean;
  generadoEn: string;
}

export function EntregaTurno({ borrador, incidencias, entregas, usuario, puedeEditar, puedeRecibir, generadoEn }: PropsEntregaTurno) {
  const [versionDatos, setVersionDatos] = useState(0);
  const conexion = useTiempoReal('entrega-turno', TABLAS_TIEMPO_REAL, () => setVersionDatos((v) => v + 1));

  const pendiente = entregas.find((e) => e.estatus === 'Pendiente de recepción') ?? null;
  // Turno en curso según la hora de México; se revisa cada minuto.
  const [turnoActual, setTurnoActual] = useState<Turno>(() => turnoDe(new Date(generadoEn)).saliente);
  // Selección manual (solo para registrar una entrega atrasada); null = seguir el turno en curso.
  const [manual, setManual] = useState<Turno | null>(null);
  const saliente = manual ?? turnoActual;
  const [observaciones, setObservaciones] = useState('');
  const [abierta, setAbierta] = useState<IncidenciaCentro | null>(null);
  const [mensaje, setMensaje] = useState<{ tipo: 'ok' | 'error'; texto: string } | null>(null);
  const [registrando, iniciarRegistro] = useTransition();
  const [recibiendo, iniciarRecepcion] = useTransition();

  useEffect(() => {
    const revisar = () => setTurnoActual(turnoDe().saliente);
    revisar();
    const id = setInterval(revisar, TICK_TURNO_MS);
    return () => clearInterval(id);
  }, []);

  // Al dar las 07:00 / 19:00 se descarta cualquier selección manual y vuelve al automático.
  useEffect(() => { setManual(null); }, [turnoActual]);

  const porFolio = useMemo(() => {
    const m = new Map<string, IncidenciaCentro>();
    for (const i of incidencias) m.set(i.folio ?? i.id, i);
    return m;
  }, [incidencias]);

  const pendientesConArea = borrador.pendientesPorArea
    .filter((p) => p.area !== SIN_AREA)
    .reduce((n, p) => n + p.pendientes, 0);

  const turnoMostrado = pendiente
    ? { saliente: pendiente.turno_saliente, entrante: pendiente.turno_entrante }
    : { saliente, entrante: turnoSiguiente(saliente) };

  const soyQuienEntrego = !!pendiente?.entrega_usuario_id && pendiente.entrega_usuario_id === usuario.id;
  const puedeRegistrar = puedeEditar && !pendiente && !registrando;
  const puedeConfirmar = puedeRecibir && !!pendiente && !soyQuienEntrego && !recibiendo;

  function registrar() {
    setMensaje(null);
    iniciarRegistro(async () => {
      const r = await registrarEntrega({ turnoSaliente: saliente, observaciones });
      if (!r.ok) { setMensaje({ tipo: 'error', texto: r.error }); return; }
      setObservaciones('');
      setMensaje({ tipo: 'ok', texto: 'Entrega registrada. Queda pendiente de recepción.' });
    });
  }

  function recibir() {
    if (!pendiente) return;
    const ok = window.confirm(
      `Confirmarás la recepción del turno ${pendiente.turno_saliente} → ${pendiente.turno_entrante} como ${usuario.nombre}.\n\n` +
      'El registro original de la entrega se conserva sin cambios.'
    );
    if (!ok) return;
    setMensaje(null);
    iniciarRecepcion(async () => {
      const r = await confirmarRecepcion(pendiente.id);
      setMensaje(r.ok
        ? { tipo: 'ok', texto: `Recepción confirmada por ${usuario.nombre}.` }
        : { tipo: 'error', texto: r.error });
    });
  }

  return (
    <main className="px-3 pb-5 pt-2.5 sm:px-5 lg:pl-5 lg:pr-4">
      {/* Encabezado */}
      <header className="flex flex-wrap items-center gap-x-4 gap-y-2">
        <h1 className="flex flex-wrap items-center gap-x-1 text-[26px] font-bold leading-tight tracking-tight sm:text-[30px]">
          <Link href="/centro-control" className="hover:text-marca-500">Centro de control</Link>
          <ChevronRight className="size-7 shrink-0" strokeWidth={2.5} aria-hidden />
          <span>Entrega de turno</span>
        </h1>
        <IndicadorVivo estado={conexion} compacto />
      </header>
      <p className="text-[16px] leading-snug text-tinta-suave">Registro y traspaso de la operación entre turnos</p>

      {/* Turno */}
      <section className="mt-4 flex flex-wrap items-center gap-x-4 gap-y-2 rounded-[12px] border border-borde bg-superficie px-5 py-3.5 shadow-[0_1px_3px_rgba(6,18,36,0.05)]">
        <ArrowLeftRight className="size-7 shrink-0 text-marca-500" strokeWidth={2} aria-hidden />
        {pendiente ? (
          <p className="text-[20px] font-semibold sm:text-[22px]">
            Turno saliente: {turnoMostrado.saliente} → {turnoMostrado.entrante}
          </p>
        ) : (
          <label className="flex flex-wrap items-center gap-x-2 text-[20px] font-semibold sm:text-[22px]">
            Turno saliente:
            <span className="relative">
              <select
                value={saliente}
                onChange={(e) => {
                  const t = e.target.value as Turno;
                  setManual(t === turnoActual ? null : t);
                }}
                disabled={!puedeEditar}
                aria-label="Turno saliente"
                className="appearance-none rounded-lg bg-transparent py-0.5 pl-1 pr-8 font-semibold outline-none hover:bg-fondo focus:bg-fondo disabled:hover:bg-transparent"
              >
                {TURNOS.map((t) => <option key={t} value={t}>{t} → {turnoSiguiente(t)}</option>)}
              </select>
              {puedeEditar && <ChevronDown className="pointer-events-none absolute right-1.5 top-1/2 size-5 -translate-y-1/2 text-tinta-suave" aria-hidden />}
            </span>
          </label>
        )}
        {!pendiente && manual && (
          <span className="flex flex-wrap items-center gap-2 text-[14px] text-alerta-texto sm:ml-auto">
            Registro manual (turno en curso: {turnoActual})
            <button type="button" onClick={() => setManual(null)} className="font-semibold text-marca-500 underline underline-offset-2">
              Volver al turno actual
            </button>
          </span>
        )}
        {pendiente && (
          <span className="text-[14px] text-tinta-suave sm:ml-auto">
            Entregó {pendiente.entrega_nombre ?? '—'} · {fechaHoraOperacion(pendiente.entregado_en)}
          </span>
        )}
      </section>

      {/* KPIs en vivo */}
      <section aria-label="Indicadores" className="mt-3 grid grid-cols-3 gap-2 sm:gap-3">
        <Kpi titulo="Abiertas" valor={borrador.abiertas} tono="neutro" />
        <Kpi titulo="Críticas" valor={borrador.criticas} tono="critico" />
        <Kpi titulo="Pendientes por área" valor={pendientesConArea} tono="alerta" />
      </section>

      {/* Pendientes por área */}
      <section aria-label="Pendientes por área" className="mt-3 overflow-hidden rounded-[12px] border border-borde bg-superficie shadow-[0_1px_3px_rgba(6,18,36,0.05)]">
        <div className="overflow-x-auto">
          <table className="w-full min-w-[560px] border-collapse text-left text-[15px]">
            <thead>
              <tr className="h-[42px] border-b border-borde bg-superficie-suave text-[14.5px] text-tinta">
                <th scope="col" className="w-[30%] pl-5 pr-3 font-medium">Área</th>
                <th scope="col" className="w-[110px] px-3 text-center font-medium">Pendientes</th>
                <th scope="col" className="px-3 font-medium">Folios</th>
              </tr>
            </thead>
            <tbody>
              {borrador.pendientesPorArea.map((p) => (
                <tr key={p.area} className="border-b border-borde-suave align-top last:border-0">
                  <td className={`py-2.5 pl-5 pr-3 font-semibold ${p.area === SIN_AREA ? 'text-critico-texto' : ''}`}>
                    {p.area === SIN_AREA ? 'Sin asignar' : p.area}
                  </td>
                  <td className="px-3 py-2.5 text-center font-semibold tabular-nums">{p.pendientes}</td>
                  <td className="px-3 py-2">
                    <div className="flex flex-wrap gap-2">
                      {p.folios.map((f) => {
                        const inc = porFolio.get(f);
                        return inc ? (
                          <button
                            key={f}
                            type="button"
                            onClick={() => setAbierta(inc)}
                            title={[inc.tipo, formatearNombreOperador(inc.operador), inc.unidad].filter(Boolean).join(' · ')}
                            className="rounded-md bg-marca-50 px-2.5 py-1 text-[13.5px] font-semibold text-marca-500 transition-colors hover:bg-marca-100 focus-visible:outline-2 focus-visible:outline-marca-500"
                          >
                            {inc.folio ?? 'Sin folio'}
                          </button>
                        ) : (
                          <span key={f} className="rounded-md bg-neutro-pildora px-2.5 py-1 text-[13.5px] font-semibold text-neutro-texto">{f}</span>
                        );
                      })}
                    </div>
                  </td>
                </tr>
              ))}
              {!borrador.pendientesPorArea.length && (
                <tr><td colSpan={3} className="px-5 py-10 text-center text-tinta-suave">No hay incidencias abiertas pendientes.</td></tr>
              )}
            </tbody>
          </table>
        </div>
      </section>

      {/* Observaciones */}
      <section aria-labelledby="titulo-observaciones" className="mt-3 rounded-[12px] border border-borde bg-superficie px-5 py-4 shadow-[0_1px_3px_rgba(6,18,36,0.05)]">
        <div className="flex flex-wrap items-center gap-3">
          <MessageSquareText className="size-6 shrink-0 text-marca-500" strokeWidth={2} aria-hidden />
          <h2 id="titulo-observaciones" className="text-[19px] font-bold">Observaciones relevantes</h2>
          <span className="ml-auto">
            {pendiente
              ? <EstadoEntrega estatus={pendiente.estatus} />
              : <span className="inline-flex rounded-full border border-borde bg-neutro-pildora px-3 py-1 text-[13.5px] font-semibold leading-none text-neutro-texto">Por registrar</span>}
          </span>
        </div>
        {pendiente ? (
          <p className="mt-2 whitespace-pre-line text-[15.5px] leading-relaxed">
            {pendiente.observaciones ?? <span className="text-tinta-suave">Sin observaciones.</span>}
          </p>
        ) : (
          <>
            <label htmlFor="observaciones" className="sr-only">Notas del turno saliente</label>
            <textarea
              id="observaciones"
              value={observaciones}
              onChange={(e) => setObservaciones(e.target.value)}
              disabled={!puedeEditar}
              maxLength={MAX_OBSERVACIONES}
              rows={3}
              placeholder="Notas del turno saliente: pendientes a vigilar, coordinación con áreas, etc."
              className="mt-2 w-full resize-y rounded-lg border border-transparent bg-superficie-suave px-3 py-2 text-[15.5px] leading-relaxed outline-none placeholder:text-tinta-suave hover:border-borde focus:border-marca-500 focus:bg-superficie disabled:opacity-70"
            />
            <p className="text-right text-[12px] text-tinta-suave">{observaciones.length}/{MAX_OBSERVACIONES}</p>
          </>
        )}
      </section>

      {/* Acciones */}
      <section className="mt-3 flex flex-wrap items-center gap-3 rounded-[12px] border border-borde bg-superficie px-3 py-3 shadow-[0_1px_3px_rgba(6,18,36,0.05)]">
        <button
          type="button"
          onClick={registrar}
          disabled={!puedeRegistrar}
          className="flex h-[46px] items-center gap-2.5 rounded-lg bg-marca-500 px-7 text-[17px] font-medium text-white shadow-[0_2px_8px_rgba(0,72,240,0.3)] transition-colors hover:bg-marca-600 disabled:cursor-not-allowed disabled:opacity-50 disabled:shadow-none"
        >
          {registrando ? <LoaderCircle className="size-5 animate-spin" aria-hidden /> : <SendHorizontal className="size-5" aria-hidden />}
          Registrar entrega
        </button>
        <button
          type="button"
          onClick={recibir}
          disabled={!puedeConfirmar}
          className="flex h-[46px] items-center gap-2.5 rounded-lg border border-borde bg-superficie px-6 text-[17px] font-medium text-tinta transition-colors hover:bg-superficie-suave disabled:cursor-not-allowed disabled:opacity-50"
        >
          {recibiendo ? <LoaderCircle className="size-5 animate-spin" aria-hidden /> : <Check className="size-5 text-marca-500" strokeWidth={2.5} aria-hidden />}
          Confirmar recepción
        </button>
        <p className="text-[14px] leading-snug text-tinta-suave sm:ml-2 sm:max-w-[240px] sm:border-l sm:border-borde sm:pl-4">
          {soyQuienEntrego
            ? 'Esperando recepción de otro usuario.'
            : !puedeEditar
              ? puedeRecibir
                ? 'Tu perfil puede confirmar recepciones, pero no registrar entregas.'
                : 'Tu perfil es de solo lectura.'
              : 'Se conserva el resumen al entregar.'}
        </p>
        {mensaje && (
          <p role={mensaje.tipo === 'error' ? 'alert' : 'status'}
            className={`w-full rounded-lg px-3 py-2 text-[14px] ${mensaje.tipo === 'error' ? 'bg-critico-fondo text-critico-texto' : 'bg-exito-fondo text-exito-texto'}`}>
            {mensaje.texto}
          </p>
        )}
      </section>

      {/* Historial */}
      <section aria-labelledby="titulo-historial" className="mt-5">
        <h2 id="titulo-historial" className="text-[17px] font-bold">Historial de entregas</h2>
        <div className="mt-2 overflow-x-auto rounded-[12px] border border-borde bg-superficie">
          <table className="w-full min-w-[760px] border-collapse text-left text-[14px]">
            <thead>
              <tr className="h-[40px] border-b border-borde bg-superficie-suave">
                <th scope="col" className="pl-4 pr-2 font-medium">Entregado</th>
                <th scope="col" className="px-2 font-medium">Turno</th>
                <th scope="col" className="px-2 font-medium">Entregó</th>
                <th scope="col" className="px-2 text-center font-medium">Abiertas / Críticas</th>
                <th scope="col" className="px-2 font-medium">Folios pendientes</th>
                <th scope="col" className="px-2 font-medium">Estado</th>
                <th scope="col" className="pl-2 pr-4 font-medium">Recibió</th>
              </tr>
            </thead>
            <tbody>
              {entregas.map((e) => {
                const folios = (Array.isArray(e.pendientes_por_area) ? e.pendientes_por_area : []).flatMap((p) => p?.folios ?? []);
                return (
                  <tr key={e.id} className="border-b border-borde-suave align-top last:border-0">
                    <td className="whitespace-nowrap py-2.5 pl-4 pr-2">{fechaHoraOperacion(e.entregado_en)}</td>
                    <td className="whitespace-nowrap px-2 py-2.5">{e.turno_saliente} → {e.turno_entrante}</td>
                    <td className="px-2 py-2.5">{e.entrega_nombre ?? '—'}</td>
                    <td className="px-2 py-2.5 text-center tabular-nums">{e.abiertas} / {e.criticas}</td>
                    <td className="max-w-[260px] px-2 py-2.5">
                      <span className="line-clamp-2 text-tinta-suave" title={folios.join(', ')}>
                        {folios.length ? folios.join(', ') : '—'}
                      </span>
                      {e.observaciones && (
                        <span className="mt-0.5 line-clamp-1 text-[13px] italic text-tinta-suave" title={e.observaciones}>
                          “{e.observaciones}”
                        </span>
                      )}
                    </td>
                    <td className="px-2 py-2"><EstadoEntrega estatus={e.estatus} /></td>
                    <td className="py-2.5 pl-2 pr-4">
                      {e.recibe_nombre
                        ? <>{e.recibe_nombre}<span className="block text-[13px] text-tinta-suave">{fechaHoraOperacion(e.recibido_en)}</span></>
                        : <span className="text-tinta-suave">—</span>}
                    </td>
                  </tr>
                );
              })}
              {!entregas.length && (
                <tr><td colSpan={7} className="px-4 py-8 text-center text-tinta-suave">Aún no hay entregas registradas.</td></tr>
              )}
            </tbody>
          </table>
        </div>
      </section>

      {abierta && (
        <PanelSeguimiento
          incidencia={porFolio.get(abierta.folio ?? abierta.id) ?? abierta}
          puedeEditar={puedeEditar}
          versionDatos={versionDatos}
          alCerrar={() => setAbierta(null)}
        />
      )}
    </main>
  );
}
