'use client';

import { useDeferredValue, useEffect, useMemo, useRef, useState } from 'react';
import { ArrowDown, ArrowUp, ArrowUpDown, FileSpreadsheet, LoaderCircle, MapPin, Search } from 'lucide-react';
import { IndicadorVivo, useTiempoReal } from '@/components/tiempo-real/TiempoReal';
import { Pildora, type Tono } from '@/components/centro-control/Pildoras';
import { claseBotonPrimario, claseBotonSecundario } from '@/components/ficha-360/comunes';
import { FECHA_INICIO_HISTORIAL } from '@/lib/config/operacion';
import {
  COLUMNAS_HISTORIAL, ESTADOS_HISTORIAL, FILTROS_VACIOS, SIN_REGISTRO, contarHistorial, filtrarHistorial, ordenarHistorial,
  type ColumnaHistorial, type EstadoHistorial, type FiltrosHistorial, type IncidenciaHistorial
} from '@/lib/utils/historial-incidencias';
import { FichaHistorial } from './FichaHistorial';
import { Kpi } from './ModuloIncidencias';

const TABLAS_TIEMPO_REAL = ['INCIDENCIAS', 'SEGUIMIENTOS'] as const;
/** Respaldo si se pierde la conexión en tiempo real (misma relectura que Incidencias activas). */
const RELECTURA_MS = 60_000;
const POR_PAGINA = 20;
const PRIMER_DIA = FECHA_INICIO_HISTORIAL.slice(0, 10);

export const tonoHistorial: Record<EstadoHistorial, Tono> = {
  Abierta: 'critico', 'En seguimiento': 'alerta', Cerrada: 'exito', Cancelada: 'neutro'
};

const claseControl =
  'h-10 w-full rounded-lg border border-borde bg-superficie px-2.5 text-[13.5px] text-tinta outline-none focus:border-marca-500 focus:ring-2 focus:ring-marca-100';

const ANCHO_COLUMNA: Partial<Record<ColumnaHistorial, string>> = {
  tipo: 'min-w-[180px]', ubicacion: 'min-w-[220px]', origen: 'min-w-[150px]', destino: 'min-w-[150px]', comentarios: 'min-w-[280px]'
};

export function EnlaceMapa({ incidencia: i }: { incidencia: IncidenciaHistorial }) {
  if (!i.urlMapa) return <>{SIN_REGISTRO}</>;
  return (
    <a
      href={i.urlMapa}
      target="_blank"
      rel="noopener noreferrer"
      title="Abrir en Google Maps"
      onClick={(e) => e.stopPropagation()}
      className="inline-flex items-center gap-1 font-medium tabular-nums text-marca-500 hover:underline"
    >
      <MapPin className="size-3.5 shrink-0" aria-hidden />
      {i.coordenadas}
    </a>
  );
}

export function HistorialIncidencias({ incidencias, pestanas }: { incidencias: IncidenciaHistorial[]; pestanas: React.ReactNode }) {
  const [versionDatos, setVersionDatos] = useState(0);
  const conexion = useTiempoReal('incidencias-historial', TABLAS_TIEMPO_REAL, () => setVersionDatos((v) => v + 1), RELECTURA_MS);

  const [filtros, setFiltros] = useState<FiltrosHistorial>(FILTROS_VACIOS);
  const [orden, setOrden] = useState<{ clave: ColumnaHistorial; ascendente: boolean }>({ clave: 'fecha', ascendente: false });
  const [pagina, setPagina] = useState(1);
  const [abiertaId, setAbiertaId] = useState<string | null>(null);
  const [exportando, setExportando] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const tablaRef = useRef<HTMLDivElement>(null);

  const filtrosAplicados = useDeferredValue(filtros);
  const filtradas = useMemo(() => filtrarHistorial(incidencias, filtrosAplicados), [incidencias, filtrosAplicados]);
  const ordenadas = useMemo(() => ordenarHistorial(filtradas, orden.clave, orden.ascendente), [filtradas, orden]);
  const conteo = useMemo(() => contarHistorial(filtradas), [filtradas]);
  const opciones = useMemo(() => {
    const unicos = (campo: 'tipo' | 'reporta') =>
      [...new Set(incidencias.flatMap((i) => i[campo] ?? []))].sort((a, b) => a.localeCompare(b, 'es'));
    return { tipo: unicos('tipo'), reporta: unicos('reporta'), estado: [...ESTADOS_HISTORIAL] };
  }, [incidencias]);

  const paginas = Math.max(1, Math.ceil(ordenadas.length / POR_PAGINA));
  const actual = Math.min(pagina, paginas);
  const inicio = (actual - 1) * POR_PAGINA;
  const visibles = ordenadas.slice(inicio, inicio + POR_PAGINA);
  const abierta = incidencias.find((i) => i.id === abiertaId) ?? null;
  const hayFiltros = Object.values(filtros).some(Boolean);

  useEffect(() => { tablaRef.current?.scrollTo({ top: 0 }); }, [actual]);

  const filtrar = (campo: keyof FiltrosHistorial, valor: string) => {
    setFiltros((f) => ({ ...f, [campo]: valor }));
    setPagina(1);
  };

  async function exportar() {
    setExportando(true);
    setError(null);
    try {
      const { crearExcelHistorial } = await import('@/lib/reportes/excel-historial');
      // Todas las filtradas (no solo la página visible), con los filtros tal como están en pantalla.
      const filas = ordenarHistorial(filtrarHistorial(incidencias, filtros), orden.clave, orden.ascendente);
      const url = URL.createObjectURL(new Blob([await crearExcelHistorial(filas)], {
        type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'
      }));
      const enlace = document.createElement('a');
      enlace.href = url;
      enlace.download = `historial-incidencias-${new Date().toLocaleDateString('en-CA')}.xlsx`;
      enlace.click();
      setTimeout(() => URL.revokeObjectURL(url), 60_000);
    } catch (e) {
      console.error('[historial excel]', e);
      setError('No se pudo generar el archivo de Excel. Revisa tu conexión e intenta de nuevo.');
    } finally {
      setExportando(false);
    }
  }

  const texto = (campo: keyof FiltrosHistorial, etiqueta: string, tipo: 'text' | 'date' = 'text') => (
    <label className="block min-w-0 text-[13px] text-tinta-suave">
      {etiqueta}
      <input
        type={tipo}
        value={filtros[campo]}
        onChange={(e) => filtrar(campo, e.target.value)}
        {...(tipo === 'date' ? {
          min: campo === 'hasta' && filtros.desde ? filtros.desde : PRIMER_DIA,
          max: campo === 'desde' && filtros.hasta ? filtros.hasta : undefined
        } : {})}
        className={`${claseControl} mt-1`}
      />
    </label>
  );
  const lista = (campo: keyof typeof opciones, etiqueta: string) => (
    <label className="block min-w-0 text-[13px] text-tinta-suave">
      {etiqueta}
      <select value={filtros[campo]} onChange={(e) => filtrar(campo, e.target.value)} className={`${claseControl} mt-1`}>
        <option value="">Todos</option>
        {opciones[campo].map((o) => <option key={o} value={o}>{o}</option>)}
      </select>
    </label>
  );

  return (
    <main className="px-3 pb-4 pt-2.5 sm:px-5">
      <header>
        <div className="flex flex-wrap items-center gap-x-4 gap-y-1">
          <h1 className="text-[30px] font-bold leading-tight tracking-tight">Incidencias</h1>
          <IndicadorVivo estado={conexion} />
        </div>
        <p className="text-[16.5px] leading-snug text-tinta-suave">Historial desde el 1 de diciembre de 2026</p>
      </header>
      {pestanas}

      <section aria-label="Indicadores del historial" className="mt-4 grid grid-cols-2 gap-3 lg:grid-cols-4 xl:max-w-[860px]">
        <Kpi titulo="Total registradas" valor={filtradas.length} tono="neutro" ayuda="Incidencias que cumplen los filtros" />
        <Kpi titulo="Abiertas" valor={conteo.Abierta} tono="critico" ayuda="Abiertas que todavía no se atienden" />
        <Kpi titulo="En seguimiento" valor={conteo['En seguimiento']} tono="alerta" ayuda="Abiertas con algún seguimiento, En proceso o Resueltas sin cerrar" />
        <Kpi titulo="Cerradas" valor={conteo.Cerrada} tono="neutro" ayuda="Cerradas, incluidas las de solo registro" />
      </section>
      <p className="mt-2 text-[13px] text-tinta-suave">
        “Abiertas” cuenta las que aún no se atienden; “En seguimiento”, las que ya tienen seguimiento o avance del área.
        {conteo.Cancelada > 0 && ` El total incluye ${conteo.Cancelada.toLocaleString('es-MX')} ${conteo.Cancelada === 1 ? 'cancelada' : 'canceladas'}.`}
      </p>

      <section aria-label="Búsqueda y filtros" className="mt-4 rounded-[10px] border border-borde bg-superficie p-3.5">
        <div className="flex flex-wrap items-center gap-2.5">
          <label className="relative min-w-[220px] flex-1">
            <span className="sr-only">Buscar en todo el historial</span>
            <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-tinta-suave" aria-hidden />
            <input
              type="search"
              value={filtros.busqueda}
              onChange={(e) => filtrar('busqueda', e.target.value)}
              placeholder="Buscar en todos los campos"
              className={`${claseControl} pl-9`}
            />
          </label>
          <button type="button" disabled={!hayFiltros} onClick={() => { setFiltros(FILTROS_VACIOS); setPagina(1); }} className={claseBotonSecundario}>
            Limpiar filtros
          </button>
          <button type="button" disabled={exportando || !filtradas.length} aria-busy={exportando} onClick={exportar} className={claseBotonPrimario}>
            {exportando ? <LoaderCircle className="size-4 animate-spin" aria-hidden /> : <FileSpreadsheet className="size-4" aria-hidden />}
            EXPORTAR A EXCEL
          </button>
        </div>
        <div className="mt-3 grid grid-cols-[repeat(auto-fill,minmax(150px,1fr))] gap-2.5">
          {texto('desde', 'Desde', 'date')}
          {texto('hasta', 'Hasta', 'date')}
          {texto('folio', 'Número de incidencia')}
          {lista('tipo', 'Tipo de incidencia')}
          {texto('tracto', 'Tracto')}
          {texto('remolque', 'Remolque')}
          {texto('ubicacion', 'Ubicación')}
          {texto('origen', 'Origen')}
          {texto('destino', 'Destino')}
          {lista('reporta', 'Reportado por')}
          {texto('reportaNombre', 'Nombre de quien reporta')}
          {lista('estado', 'Estado')}
        </div>
        {error && <p role="alert" className="mt-3 rounded-lg bg-critico-fondo px-3 py-2 text-sm text-critico-texto">{error}</p>}
      </section>

      <div className="mt-4 overflow-hidden rounded-[10px] border border-borde bg-superficie shadow-[0_1px_3px_rgba(6,18,36,0.05)]">
        <div ref={tablaRef} className="max-h-[70vh] overflow-auto">
          <table className="w-full min-w-[1750px] border-separate border-spacing-0 text-left text-[13px]">
            <thead>
              <tr>
                {COLUMNAS_HISTORIAL.map((c) => {
                  const activa = orden.clave === c.clave;
                  const Icono = !activa ? ArrowUpDown : orden.ascendente ? ArrowUp : ArrowDown;
                  return (
                    <th
                      key={c.clave}
                      scope="col"
                      aria-sort={activa ? (orden.ascendente ? 'ascending' : 'descending') : undefined}
                      className={`sticky top-0 z-10 border-b border-borde bg-superficie-suave p-0 font-semibold ${ANCHO_COLUMNA[c.clave] ?? ''}`}
                    >
                      <button
                        type="button"
                        onClick={() => { setOrden({ clave: c.clave, ascendente: activa ? !orden.ascendente : c.clave !== 'fecha' }); setPagina(1); }}
                        className="flex h-[47px] w-full items-center gap-1.5 whitespace-nowrap px-3 text-left hover:bg-marca-50"
                      >
                        {c.titulo}
                        <Icono className={`size-3.5 shrink-0 ${activa ? 'text-marca-500' : 'text-tinta-suave'}`} aria-hidden />
                      </button>
                    </th>
                  );
                })}
              </tr>
            </thead>
            <tbody>
              {visibles.map((i) => (
                <tr key={i.id} onClick={() => setAbiertaId(i.id)} className="cursor-pointer hover:bg-superficie-suave [&>td]:border-b [&>td]:border-borde-suave">
                  {COLUMNAS_HISTORIAL.map((c) => {
                    const valor = c.valor(i);
                    return (
                      <td key={c.clave} className={`px-3 py-2.5 align-top ${ANCHO_COLUMNA[c.clave] ? '' : 'whitespace-nowrap'} ${valor ? '' : 'text-tinta-suave'}`}>
                        {c.clave === 'folio' ? (
                          <>
                            <button type="button" onClick={(e) => { e.stopPropagation(); setAbiertaId(i.id); }} className="font-bold text-marca-500 hover:underline">
                              {valor ?? 'Sin folio'}
                            </button>
                            <span className="mt-1 block"><Pildora tono={tonoHistorial[i.estado]}>{i.estado}</Pildora></span>
                          </>
                        ) : c.clave === 'coordenadas' ? <EnlaceMapa incidencia={i} />
                          : c.clave === 'comentarios' ? <span className="line-clamp-2 break-words">{valor ?? SIN_REGISTRO}</span>
                            : valor ?? SIN_REGISTRO}
                      </td>
                    );
                  })}
                </tr>
              ))}
              {!visibles.length && (
                <tr>
                  <td colSpan={COLUMNAS_HISTORIAL.length} className="px-4 py-14 text-tinta-suave">
                    {incidencias.length ? 'Ninguna incidencia coincide con la búsqueda o los filtros.' : 'Aún no hay incidencias en el historial.'}
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </div>

      <div className="mt-2 flex flex-wrap items-center justify-between gap-2 text-[13px] text-tinta-suave">
        <span role="status">
          {ordenadas.length
            ? `${(inicio + 1).toLocaleString('es-MX')}–${(inicio + visibles.length).toLocaleString('es-MX')} de ${ordenadas.length.toLocaleString('es-MX')} incidencias`
            : '0 incidencias'}
        </span>
        <nav aria-label="Paginación" className="flex items-center gap-2">
          <button type="button" disabled={actual <= 1} onClick={() => setPagina(actual - 1)} className={claseBotonSecundario}>Anterior</button>
          <span className="tabular-nums">Página {actual} de {paginas}</span>
          <button type="button" disabled={actual >= paginas} onClick={() => setPagina(actual + 1)} className={claseBotonSecundario}>Siguiente</button>
        </nav>
      </div>

      {abierta && <FichaHistorial incidencia={abierta} versionDatos={versionDatos} alCerrar={() => setAbiertaId(null)} />}
    </main>
  );
}
