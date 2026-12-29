'use client';

import { useCallback, useDeferredValue, useEffect, useMemo, useRef, useState } from 'react';
import Link from 'next/link';
import { CheckCircle2, ChevronDown, History, Plus, Search, Upload } from 'lucide-react';
import {
  ESTADOS_BITACORA, coincideOperador, normalizarBusqueda, type CatalogosNuevaIncidencia, type EstadoBitacora, type FilaBitacora,
  type OperadorIncidencia, type TableroBitacoras
} from '@/lib/types/bitacoras';
import { PanelNuevaIncidencia } from '@/components/incidencias/PanelNuevaIncidencia';
import { PanelSeguimiento } from '@/components/centro-control/PanelSeguimiento';
import type { IncidenciaCentro } from '@/components/centro-control/tipos';
import { IndicadorVivo, useTiempoReal } from '@/components/tiempo-real/TiempoReal';
import { BotonExpedientePdf } from '@/components/reportes/BotonExpedientePdf';
import { usePermisos } from '@/components/layout/SesionCliente';
import { tipoConSituacion } from '@/lib/services/catalogos-reglas';
import { formatearNombreOperador } from '@/lib/utils/nombres';
import { ModalOperadores, type PestanaOperadores } from './ModalOperadores';
import { PanelAlertasLateral } from './PanelAlertasLateral';

/** Cambios que alteran KPIs, estados, unidades o viajes de la tabla. */
const TABLAS_TIEMPO_REAL = ['INCIDENCIAS', 'SEGUIMIENTOS', 'bitacora_eventos', 'viajes'] as const;

const POR_PAGINA = 100;

const rutaFicha360 = (noEmpleado: string) => `/ficha-360/${encodeURIComponent(noEmpleado)}`;

export function TablaBitacoras({ tablero, catalogos }: { tablero: TableroBitacoras; catalogos: CatalogosNuevaIncidencia }) {
  const [busqueda, setBusqueda] = useState('');
  const [estado, setEstado] = useState<EstadoBitacora | 'Todos'>('Todos');
  const [limite, setLimite] = useState(POR_PAGINA);
  const [operadorForm, setOperadorForm] = useState<OperadorIncidencia | null>(null);
  const [formAbierto, setFormAbierto] = useState(false);
  const [aviso, setAviso] = useState<string | null>(null);
  const [modalOperadores, setModalOperadores] = useState<PestanaOperadores | null>(null);
  // Panel "Ver seguimiento": operador + incidencia elegida (null = la prioritaria).
  const [seguimiento, setSeguimiento] = useState<{ noEmpleado: string; idIncidencia: string | null } | null>(null);
  const [versionDatos, setVersionDatos] = useState(0);
  const q = normalizarBusqueda(useDeferredValue(busqueda));

  const filtradas = useMemo(
    () => tablero.filas.filter((f) => (estado === 'Todos' || f.estado === estado) && coincideOperador(f, q)),
    [tablero.filas, estado, q]
  );

  useEffect(() => setLimite(POR_PAGINA), [q, estado]);
  useEffect(() => {
    if (!aviso) return;
    const t = setTimeout(() => setAviso(null), 5000);
    return () => clearTimeout(t);
  }, [aviso]);

  const abrirFormulario = (f: FilaBitacora) => {
    const { noEmpleado, etiqueta, nombre, unidad, viaje, remolque1, remolque2 } = f;
    setOperadorForm({ noEmpleado, etiqueta, nombre, unidad, viaje, remolque1, remolque2 });
    setFormAbierto(true);
  };
  const cerrar = useCallback(() => setFormAbierto(false), []);
  const { kpis } = tablero;
  const { editar: puedeEditar } = usePermisos();
  const conexion = useTiempoReal('bitacoras', TABLAS_TIEMPO_REAL, useCallback(() => setVersionDatos((v) => v + 1), []));

  // Se resuelve contra el tablero vigente para reflejar en vivo los cambios (router.refresh).
  const filaSeguimiento = seguimiento ? tablero.filas.find((f) => f.noEmpleado === seguimiento.noEmpleado) : undefined;
  // Solo incidencias abiertas: una "Cerrada" (estatus o estado elegido) nunca aparece en el selector.
  const abiertasSeguimiento = (filaSeguimiento?.abiertas ?? []).filter((i) => i.estatus === 'abierta');
  // Al cerrar la incidencia que se está viendo, sale de las abiertas: el panel la conserva
  // (mostrando "Seguimiento finalizado") hasta que se elija otra o se cierre el panel.
  const ultimaSeguimiento = useRef<IncidenciaCentro | null>(null);
  const elegida = abiertasSeguimiento.find((i) => i.id === seguimiento?.idIncidencia);
  const conservada = seguimiento?.idIncidencia && ultimaSeguimiento.current?.id === seguimiento.idIncidencia
    ? { ...ultimaSeguimiento.current, estatus: 'cerrada' as const, estadoVisual: 'Cerrada' as const, proximoSeguimiento: null }
    : null;
  const incidenciaSeguimiento = seguimiento ? (elegida ?? conservada ?? abiertasSeguimiento[0] ?? null) : null;
  const seguimientoFinalizado = !!incidenciaSeguimiento && !elegida && incidenciaSeguimiento === conservada;
  useEffect(() => {
    if (elegida) ultimaSeguimiento.current = elegida;
    else if (!seguimiento) ultimaSeguimiento.current = null;
  }, [elegida, seguimiento]);
  const cerrarSeguimiento = useCallback(() => setSeguimiento(null), []);

  return (
    <main className="px-4 py-5 lg:px-5">
      <header className="flex flex-wrap items-center gap-x-4 gap-y-2">
        <h1 className="text-[30px] font-bold leading-tight tracking-tight">Bitácoras</h1>
        <IndicadorVivo estado={conexion} />
      </header>
      <p className="mt-0.5 text-[16px] text-tinta-suave">Seguimiento por operador</p>

      {/* KPIs */}
      <section className="mt-6 grid max-w-3xl grid-cols-1 gap-4 sm:grid-cols-3" aria-label="Indicadores">
        <Kpi titulo="Operadores activos" valor={kpis.operadoresActivos} clase="border-borde bg-superficie" texto="text-tinta" />
        <Kpi titulo="Requieren atención" valor={kpis.requierenAtencion} clase="border-alerta-borde bg-alerta-fondo" texto="text-alerta-texto" />
        <Kpi titulo="Seguimientos vencidos" valor={kpis.seguimientosVencidos} clase="border-critico-borde bg-critico-fondo" texto="text-critico-texto" />
      </section>

      {/* Buscador + filtro */}
      <div className="mt-6 flex flex-wrap items-center gap-4">
        <div className="relative min-w-72 flex-1 sm:max-w-md">
          <Search className="pointer-events-none absolute left-3.5 top-1/2 size-[18px] -translate-y-1/2 text-tinta-suave" aria-hidden />
          <input
            type="search"
            value={busqueda}
            onChange={(e) => setBusqueda(e.target.value)}
            placeholder="Buscar operador, unidad o viaje"
            aria-label="Buscar por nombre, número de empleado, unidad o viaje"
            className="h-11 w-full rounded-lg border border-borde bg-superficie pl-10 pr-3 text-[15px] outline-none focus:border-marca-500 focus:ring-2 focus:ring-marca-100"
          />
        </div>
        <label className="flex items-center gap-2 text-[15px] text-tinta-suave">
          Estado:
          <span className="relative">
            <select
              value={estado}
              onChange={(e) => setEstado(e.target.value as EstadoBitacora | 'Todos')}
              className="h-11 min-w-36 appearance-none rounded-lg border border-borde bg-superficie pl-3 pr-10 font-semibold text-tinta outline-none focus:border-marca-500 focus:ring-2 focus:ring-marca-100"
            >
              <option value="Todos">Todos</option>
              {ESTADOS_BITACORA.map((e) => <option key={e} value={e}>{e}</option>)}
            </select>
            <ChevronDown className="pointer-events-none absolute right-3 top-1/2 size-5 -translate-y-1/2 text-tinta-suave" aria-hidden />
          </span>
        </label>
        <p className="text-sm text-tinta-suave" aria-live="polite">
          {filtradas.length === tablero.filas.length
            ? `${filtradas.length} operadores`
            : `${filtradas.length} de ${tablero.filas.length} operadores`}
        </p>
        {puedeEditar && (
          <div className="ml-auto flex flex-wrap gap-2">
            <button
              type="button"
              onClick={() => setModalOperadores('importar')}
              className="inline-flex h-10 items-center gap-1.5 rounded-lg border border-borde bg-superficie px-4 text-sm font-semibold text-marca-500 hover:border-marca-500"
            >
              <Upload className="size-4" aria-hidden /> Importar CSV / Excel
            </button>
            <button
              type="button"
              onClick={() => setModalOperadores('nuevo')}
              className="inline-flex h-10 items-center gap-1.5 rounded-lg bg-marca-500 px-4 text-sm font-semibold text-white hover:bg-marca-600"
            >
              <Plus className="size-4" aria-hidden /> Nuevo operador
            </button>
          </div>
        )}
      </div>

      {/* Tabla */}
      <div className="mt-4 overflow-x-auto rounded-tarjeta border border-borde bg-superficie">
        <table className="w-full min-w-[1120px] text-left text-[15px]">
          <thead className="bg-superficie-suave text-sm text-tinta">
            <tr className="border-b border-borde">
              <th scope="col" className="whitespace-nowrap px-4 py-3 font-semibold">No. Empleado</th>
              <th scope="col" className="px-3 py-3 font-semibold">Operador</th>
              <th scope="col" className="px-3 py-3 font-semibold">Unidad</th>
              <th scope="col" className="px-3 py-3 font-semibold">Viaje</th>
              <th scope="col" className="px-3 py-3 text-center font-semibold">Incidencias</th>
              <th scope="col" className="px-3 py-3 text-center font-semibold">Estado</th>
              <th scope="col" className="px-4 py-3 text-center font-semibold">Acción</th>
            </tr>
          </thead>
          <tbody>
            {filtradas.slice(0, limite).map((f) => {
              const seleccionada = formAbierto && operadorForm?.noEmpleado === f.noEmpleado;
              const enSeguimiento = !!incidenciaSeguimiento && seguimiento?.noEmpleado === f.noEmpleado;
              return (
                <tr
                  key={f.noEmpleado || `sin-numero:${f.nombre}`}
                  className={`group border-b border-borde-suave last:border-0 ${seleccionada || enSeguimiento ? 'bg-marca-50' : 'hover:bg-marca-50/60'}`}
                >
                  <td className="whitespace-nowrap px-4 py-3 font-semibold tabular-nums" title={`No. de empleado ${f.noEmpleado}`}>
                    {f.etiqueta || <Vacio />}
                  </td>
                  <td className="px-3 py-3">
                    {!f.noEmpleado ? (
                      <span className="font-semibold text-tinta">{formatearNombreOperador(f.nombre) ?? 'Sin nombre'}</span>
                    ) : <Link
                      href={rutaFicha360(f.noEmpleado)}
                      className="font-semibold text-tinta decoration-marca-500 underline-offset-2 hover:text-marca-500 hover:underline"
                    >
                      {formatearNombreOperador(f.nombre) ?? 'Sin nombre'}
                    </Link>}
                  </td>
                  <td className="px-3 py-3 whitespace-nowrap">{f.unidad ?? <Vacio />}</td>
                  <td className="px-3 py-3 whitespace-nowrap">{f.viaje ?? <Vacio />}</td>
                  <td className="px-3 py-3 text-center tabular-nums">
                    {f.incidencias}
                    {f.vencidos > 0 && (
                      <span className="ml-1.5 rounded-full bg-critico-fondo px-1.5 py-0.5 text-xs font-semibold text-critico-texto" title="Seguimientos vencidos">
                        {f.vencidos} venc.
                      </span>
                    )}
                  </td>
                  <td className="px-3 py-3 text-center"><PildoraEstado estado={f.estado} /></td>
                  <td className="px-4 py-2.5">
                    <div className="flex items-center justify-center gap-2">
                      {!f.noEmpleado && <span className="text-sm text-tinta-suave">Sin No. de empleado</span>}
                      {f.noEmpleado && <Link
                        href={rutaFicha360(f.noEmpleado)}
                        className="inline-flex h-9 items-center whitespace-nowrap rounded-lg border border-borde bg-superficie px-3.5 text-sm font-semibold text-marca-500 transition-colors hover:border-marca-500 hover:bg-marca-500 hover:text-white"
                      >
                        Ver ficha 360
                      </Link>}
                      {f.noEmpleado && <BotonExpedientePdf noEmpleado={f.noEmpleado} nombre={formatearNombreOperador(f.nombre)} compacto />}
                      {f.abiertas.length > 0 && (
                        <button
                          type="button"
                          onClick={() => setSeguimiento({ noEmpleado: f.noEmpleado, idIncidencia: f.abiertas.find((i) => i.estatus === 'abierta')?.id ?? null })}
                          aria-label={`Ver seguimiento de ${formatearNombreOperador(f.nombre) ?? f.etiqueta}`}
                          className={`inline-flex h-9 items-center gap-1.5 whitespace-nowrap rounded-lg border px-3 text-sm font-semibold transition-colors ${
                            enSeguimiento
                              ? 'border-marca-500 bg-marca-500 text-white'
                              : 'border-marca-100 bg-marca-50 text-marca-600 hover:border-marca-500'
                          }`}
                        >
                          <History className="size-4" aria-hidden /> Ver seguimiento
                        </button>
                      )}
                      {puedeEditar && f.noEmpleado && <button
                        type="button"
                        onClick={() => abrirFormulario(f)}
                        className={`inline-flex h-9 items-center gap-1 whitespace-nowrap rounded-lg border px-3 text-sm font-semibold transition-colors ${
                          seleccionada
                            ? 'border-marca-500 bg-marca-500 text-white'
                            : 'border-borde bg-superficie text-marca-500 hover:border-marca-500'
                        }`}
                      >
                        <Plus className="size-4" aria-hidden /> Registrar incidencia
                      </button>}
                    </div>
                  </td>
                </tr>
              );
            })}
            {!filtradas.length && (
              <tr>
                <td colSpan={7} className="px-4 py-10 text-center text-tinta-suave">
                  No hay operadores que coincidan con la búsqueda.
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
      {filtradas.length > limite && (
        <div className="mt-3 flex justify-center">
          <button
            type="button"
            onClick={() => setLimite((l) => l + POR_PAGINA)}
            className="h-10 rounded-lg border border-borde bg-superficie px-4 text-sm font-semibold text-marca-500 hover:bg-marca-50"
          >
            Mostrar más ({filtradas.length - limite} restantes)
          </button>
        </div>
      )}

      <PanelNuevaIncidencia
        abierto={formAbierto}
        operador={operadorForm}
        catalogos={catalogos}
        onCerrar={cerrar}
        onGuardada={({ folio }) => setAviso(folio ? `Incidencia ${folio} registrada` : 'Incidencia registrada')}
      />

      {incidenciaSeguimiento && (
        <PanelSeguimiento
          key={incidenciaSeguimiento.id}
          incidencia={incidenciaSeguimiento}
          puedeEditar={puedeEditar}
          versionDatos={versionDatos}
          alCerrar={cerrarSeguimiento}
          selector={(abiertasSeguimiento.length > 1 || (seguimientoFinalizado && abiertasSeguimiento.length > 0)) && (
            <div className="border-b border-borde bg-superficie-suave px-5 py-3">
              <label className="block text-[13px] font-medium text-tinta-suave">
                Incidencias abiertas del operador ({abiertasSeguimiento.length})
                <span className="relative mt-1 block">
                  <select
                    value={incidenciaSeguimiento.id}
                    onChange={(e) => setSeguimiento((s) => s && { ...s, idIncidencia: e.target.value })}
                    className="h-10 w-full appearance-none truncate rounded-lg border border-borde bg-superficie pl-3 pr-10 text-[15px] font-semibold text-tinta outline-none focus:border-marca-500 focus:ring-2 focus:ring-marca-100"
                  >
                    {seguimientoFinalizado && (
                      <option value={incidenciaSeguimiento.id} disabled hidden>Elige otra incidencia abierta…</option>
                    )}
                    {abiertasSeguimiento.map((i) => (
                      <option key={i.id} value={i.id}>
                        {[i.folio ?? 'Sin folio', tipoConSituacion(i), i.estadoVisual].filter(Boolean).join(' · ')}
                      </option>
                    ))}
                  </select>
                  <ChevronDown className="pointer-events-none absolute right-3 top-1/2 size-5 -translate-y-1/2 text-tinta-suave" aria-hidden />
                </span>
              </label>
            </div>
          )}
        />
      )}

      <PanelAlertasLateral
        incidencias={tablero.activas}
        generadoEn={tablero.generadoEn}
      />

      <ModalOperadores
        pestana={modalOperadores}
        onPestana={setModalOperadores}
        onCerrar={() => setModalOperadores(null)}
        onAviso={setAviso}
      />

      {aviso && (
        <div role="status" className="fixed bottom-6 right-6 z-40 flex items-center gap-2 rounded-lg border border-exito-borde bg-exito-fondo px-4 py-3 text-sm font-semibold text-exito-texto shadow-lg">
          <CheckCircle2 className="size-5" aria-hidden /> {aviso}
        </div>
      )}
    </main>
  );
}

function Kpi({ titulo, valor, clase, texto }: { titulo: string; valor: number; clase: string; texto: string }) {
  return (
    <div className={`rounded-tarjeta border p-4 ${clase}`}>
      <p className={`text-[15px] font-semibold ${texto === 'text-tinta' ? 'text-tinta-suave' : texto}`}>{titulo}</p>
      <p className={`mt-1 text-[32px] font-bold leading-none tabular-nums ${texto}`}>{valor.toLocaleString('es-MX')}</p>
    </div>
  );
}

const ESTILO_ESTADO: Record<EstadoBitacora, string> = {
  'Crítico': 'bg-critico-fondo text-critico-texto',
  'En seguimiento': 'bg-alerta-pildora text-alerta-texto',
  'Atendido': 'bg-exito-pildora text-exito-texto'
};

function PildoraEstado({ estado }: { estado: EstadoBitacora }) {
  return (
    <span className={`inline-block whitespace-nowrap rounded-full px-3 py-1 text-xs font-semibold ${ESTILO_ESTADO[estado]}`}>
      {estado}
    </span>
  );
}

function Vacio() {
  return <span className="text-tinta-suave">—</span>;
}
