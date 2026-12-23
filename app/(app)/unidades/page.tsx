import Link from 'next/link';
import {
  ESTATUS_UNIDAD, exigirRuta, buscarFlota, obtenerSesion, resumenUnidades, vistaPreviaRemolque, vistaPreviaUnidad, type TipoFlota
} from '@/lib/services';
import { ListadoUnidades, type FilaListadoUnidad } from './_componentes/ListadoUnidades';

export const dynamic = 'force-dynamic';

const POR_PAGINA = 20;

type Busqueda = Promise<{ [k: string]: string | string[] | undefined }>;

function uno(v: string | string[] | undefined): string {
  return (Array.isArray(v) ? v[0] : v ?? '').trim();
}

function enlace(params: Record<string, string | number | undefined>, base = '/unidades') {
  const q = new URLSearchParams();
  for (const [k, v] of Object.entries(params)) if (v !== undefined && v !== '' && v !== 1) q.set(k, String(v));
  const s = q.toString();
  return s ? `${base}?${s}` : base;
}

const PESTANAS: { clave: TipoFlota; titulo: string }[] = [
  { clave: 'todas', titulo: 'Todas' },
  { clave: 'tractos', titulo: 'Tractos' },
  { clave: 'remolques', titulo: 'Remolques' }
];

const KPI = [
  { clave: 'total', titulo: 'Total', estilo: 'border-borde bg-superficie text-tinta' },
  { clave: 'activas', titulo: 'Activas', estilo: 'border-exito-borde bg-exito-fondo text-exito-texto' },
  { clave: 'mantenimiento', titulo: 'En mantenimiento', estilo: 'border-alerta-borde bg-alerta-fondo text-alerta-texto' },
  { clave: 'fueraServicio', titulo: 'Fuera de servicio', estilo: 'border-critico-borde bg-critico-fondo text-critico-texto' }
] as const;

export default async function ControlUnidades({ searchParams }: { searchParams: Busqueda }) {
  await exigirRuta('/unidades');
  const sp = await searchParams;
  // "eco" se conserva por compatibilidad con enlaces anteriores.
  const q = (uno(sp.q) || uno(sp.eco)).slice(0, 40);
  const tipoParam = uno(sp.tipo);
  const tipo: TipoFlota = tipoParam === 'tractos' || tipoParam === 'remolques' ? tipoParam : 'todas';
  // REMOLQUES no tiene estatus: en esa pestaña el filtro no aplica.
  const estatus = tipo === 'remolques' ? '' : uno(sp.estatus).slice(0, 80);
  const tipoUrl = tipo === 'todas' ? undefined : tipo;

  const [sesion, resumen, unidades] = await Promise.all([
    obtenerSesion(),
    resumenUnidades(tipo),
    buscarFlota({ tipo, busqueda: q, estatus })
  ]);
  const puedeEditar = sesion?.permisos.editar === true;

  const paginas = Math.max(1, Math.ceil(unidades.length / POR_PAGINA));
  const pagina = Math.min(paginas, Math.max(1, Number.parseInt(uno(sp.pagina), 10) || 1));
  const visibles = unidades.slice((pagina - 1) * POR_PAGINA, pagina * POR_PAGINA);
  const desde = unidades.length ? (pagina - 1) * POR_PAGINA + 1 : 0;
  const filas: FilaListadoUnidad[] = visibles.map((e, i) =>
    e.tipo === 'tracto'
      ? {
          id: `tracto:${e.unidad.id}`, tipo: 'tracto', eco: e.unidad.eco, marca: e.unidad.marca, modelo: e.unidad.modelo,
          placas: e.unidad.placas, proveedor: e.unidad.proveedor, estatus: e.unidad.estatus, poliza: e.unidad.poliza,
          tipoRemolque: null
        }
      : {
          id: `remolque:${e.remolque.eco}:${desde + i}`, tipo: 'remolque', eco: e.remolque.eco,
          marca: e.remolque.marca, modelo: e.remolque.modelo, placas: e.remolque.placas,
          proveedor: e.remolque.proveedor, estatus: null, poliza: e.remolque.polizas, tipoRemolque: e.remolque.tipo
        }
  );
  // La primera fila de la página llega ya con foto y documentos firmados.
  const primera = filas[0];
  const vistaInicial = !primera
    ? null
    : await (primera.tipo === 'remolque' ? vistaPreviaRemolque(primera.eco) : vistaPreviaUnidad(primera.eco)).catch(() => null);

  return (
    <div className="mx-auto max-w-[1440px] space-y-5 px-4 py-5 lg:px-5">
      <header className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <h1 className="text-[30px] font-bold leading-tight tracking-tight">Unidades</h1>
          <p className="mt-0.5 text-[15px] text-tinta-suave">Consulta y control de tractos y remolques</p>
        </div>
        <div className="flex gap-3">
          {tipo !== 'remolques' && (
          <a
            href={enlace({ eco: q, estatus }, '/api/unidades/exportar')}
            title="Exporta los tractos con los filtros actuales"
            download
            className="inline-flex items-center gap-2 rounded-lg border border-borde bg-white px-4 py-2.5 text-sm font-semibold text-neutro-texto shadow-sm hover:bg-superficie-suave"
          >
            <svg aria-hidden viewBox="0 0 20 20" className="h-4 w-4" fill="none" stroke="currentColor" strokeWidth="1.8">
              <path d="M10 3v10m0 0 4-4m-4 4-4-4M3 14v2a1 1 0 0 0 1 1h12a1 1 0 0 0 1-1v-2" strokeLinecap="round" strokeLinejoin="round" />
            </svg>
            Exportar tractos
          </a>
          )}
          {puedeEditar && (
            <Link
              href="/unidades/nueva"
              className="inline-flex items-center gap-2 rounded-lg bg-marca-500 px-4 py-2.5 text-sm font-semibold text-white shadow-sm hover:bg-marca-600"
            >
              <span aria-hidden className="text-lg leading-none">+</span> Nueva unidad
            </Link>
          )}
        </div>
      </header>

      <section aria-label="Indicadores" className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        {KPI.map((k) => (
          <div key={k.clave} className={`rounded-tarjeta border p-5 shadow-[0_1px_3px_rgba(6,18,36,0.06)] ${k.estilo}`}>
            <p className="text-sm font-semibold opacity-90">{k.titulo}</p>
            <p className="mt-1 text-[34px] font-bold leading-tight tabular-nums">{resumen[k.clave].toLocaleString('es-MX')}</p>
          </div>
        ))}
      </section>

      <nav aria-label="Tipo de unidad" className="inline-flex rounded-lg border border-borde bg-fondo p-1 shadow-sm">
        {PESTANAS.map((p) => {
          const activa = p.clave === tipo;
          return (
            <Link
              key={p.clave}
              href={enlace({ tipo: p.clave === 'todas' ? undefined : p.clave, q, estatus: p.clave === 'remolques' ? undefined : estatus })}
              aria-current={activa ? 'page' : undefined}
              className={`rounded-lg px-6 py-2 text-sm font-semibold transition-colors ${
                activa ? 'bg-marca-500 text-white shadow-sm' : 'text-tinta-suave hover:bg-white hover:text-tinta'
              }`}
            >
              {p.titulo}
            </Link>
          );
        })}
      </nav>

      <form method="get" className="flex flex-wrap items-center gap-3" role="search">
        {tipoUrl && <input type="hidden" name="tipo" value={tipoUrl} />}
        <label className="relative min-w-64 flex-1">
          <span className="sr-only">Buscar por ECO, placas o proveedor</span>
          <svg aria-hidden viewBox="0 0 20 20" className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-tinta-suave/70" fill="none" stroke="currentColor" strokeWidth="2">
            <circle cx="9" cy="9" r="6" /><path d="m14 14 3 3" strokeLinecap="round" />
          </svg>
          <input
            name="q"
            defaultValue={q}
            maxLength={40}
            placeholder="Buscar por ECO, placas o proveedor"
            className="w-full rounded-lg border border-borde bg-white py-2.5 pl-9 pr-3 text-sm shadow-sm focus:border-marca-500 focus:outline-none focus:ring-2 focus:ring-marca-500/20"
          />
        </label>
        {tipo !== 'remolques' && (
        <label className="flex items-center gap-2 text-sm text-tinta-suave">
          Estatus:
          <select
            name="estatus"
            defaultValue={estatus}
            className="rounded-lg border border-borde bg-white px-3 py-2.5 text-sm shadow-sm focus:border-marca-500 focus:outline-none"
          >
            <option value="">Todos</option>
            {resumen.estatusDisponibles.map((e) => (
              <option key={e} value={e}>{e}</option>
            ))}
          </select>
        </label>
        )}
        <button type="submit" className="rounded-lg bg-lateral-900 px-4 py-2.5 text-sm font-semibold text-white hover:bg-lateral-activo active:bg-lateral-950">
          Filtrar
        </button>
        {(q || estatus) && (
          <Link href={enlace({ tipo: tipoUrl })} className="text-sm font-medium text-marca-600 hover:underline">Limpiar</Link>
        )}
      </form>

      <ListadoUnidades
        unidades={filas}
        puedeEditar={puedeEditar}
        opcionesEstatus={[...new Set([...ESTATUS_UNIDAD, ...resumen.estatusDisponibles])]}
        vistaInicial={vistaInicial}
        pie={
          <footer className="flex flex-wrap items-center justify-between gap-3 border-t border-borde px-4 py-3 text-sm text-tinta-suave">
            <span>
              Mostrando {desde}–{desde ? desde + visibles.length - 1 : 0} de {unidades.length.toLocaleString('es-MX')}
            </span>
            {paginas > 1 && (
              <nav aria-label="Paginación" className="flex items-center gap-1">
                <Link
                  aria-disabled={pagina === 1}
                  href={enlace({ tipo: tipoUrl, q, estatus, pagina: Math.max(1, pagina - 1) })}
                  className={`rounded-lg border border-borde px-3 py-1.5 ${pagina === 1 ? 'pointer-events-none opacity-40' : 'hover:bg-superficie-suave'}`}
                >
                  ‹ Anterior
                </Link>
                <span className="px-3 tabular-nums">Página {pagina} de {paginas}</span>
                <Link
                  aria-disabled={pagina === paginas}
                  href={enlace({ tipo: tipoUrl, q, estatus, pagina: Math.min(paginas, pagina + 1) })}
                  className={`rounded-lg border border-borde px-3 py-1.5 ${pagina === paginas ? 'pointer-events-none opacity-40' : 'hover:bg-superficie-suave'}`}
                >
                  Siguiente ›
                </Link>
              </nav>
            )}
          </footer>
        }
      />
    </div>
  );
}
