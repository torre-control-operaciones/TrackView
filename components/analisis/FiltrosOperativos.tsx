'use client';

import { useEffect, useId, useMemo, useRef, useState, useTransition } from 'react';
import { usePathname, useRouter } from 'next/navigation';
import { CalendarDays, ChevronDown, ListFilter, LoaderCircle, MapPinned, UserRound, Users } from 'lucide-react';
import { marcarInicioNavegacion } from '@/components/layout/NavegacionRapida';
import { Combobox, type OpcionCombobox } from '@/components/comunes/Combobox';

export interface ValoresFiltros {
  desde: string;
  hasta: string;
  zona: string | null;
  area: string | null;
  operador: string | null;
  /** Vacío = todos los tipos. */
  tipos: string[];
}

/** Fecha AAAA-MM-DD en hora de México, desplazada `dias`. */
function fechaMx(dias = 0, base = Date.now()): string {
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Mexico_City', year: 'numeric', month: '2-digit', day: '2-digit' })
    .format(new Date(base + dias * 86_400_000));
}

/** Inicio del ciclo operativo vigente (30 de junio). */
function inicioCiclo(): number {
  const hoy = fechaMx();
  const [a, m, d] = hoy.split('-').map(Number);
  return m > 6 || (m === 6 && d >= 30) ? a : a - 1;
}

/** Día 1 del mes en curso (hora de México). */
const inicioMes = () => `${fechaMx().slice(0, 8)}01`;

const PRESETS = [
  { clave: 'mes', nombre: 'Este mes', rango: () => [inicioMes(), fechaMx()] },
  { clave: '7', nombre: 'Últimos 7 días', rango: () => [fechaMx(-6), fechaMx()] },
  { clave: '30', nombre: 'Últimos 30 días', rango: () => [fechaMx(-29), fechaMx()] },
  { clave: '90', nombre: 'Últimos 90 días', rango: () => [fechaMx(-89), fechaMx()] },
  { clave: '180', nombre: 'Últimos 6 meses', rango: () => [fechaMx(-179), fechaMx()] },
  { clave: 'ciclo', nombre: 'Ciclo operativo actual', rango: () => [`${inicioCiclo()}-06-30`, fechaMx()] },
  { clave: 'ciclo-ant', nombre: 'Ciclo operativo anterior', rango: () => [`${inicioCiclo() - 1}-06-30`, `${inicioCiclo()}-06-29`] },
  { clave: 'anio', nombre: 'Año calendario', rango: () => [`${fechaMx().slice(0, 4)}-01-01`, fechaMx()] }
] as const;

const caja = 'flex h-10 items-center gap-2 rounded-xl border border-borde bg-superficie px-3 text-sm shadow-sm';

export function FiltrosOperativos({
  pestana, valores, zonas, areas, operadores, tipos = null
}: {
  pestana: string;
  valores: ValoresFiltros;
  zonas: readonly string[];
  /** null oculta el selector (solo aplica a Incidencias). */
  areas: string[] | null;
  operadores: string[];
  /** Tipos de incidencia; null oculta el selector (solo aplica a Incidencias). */
  tipos?: string[] | null;
}) {
  const router = useRouter();
  const ruta = usePathname();
  const [cargando, iniciar] = useTransition();
  // Valores mostrados al instante (la navegación con los datos nuevos llega después).
  const [operador, setOperador] = useState(valores.operador ?? '');
  const [area, setArea] = useState(valores.area ?? '');
  const [elegidos, setElegidos] = useState(valores.tipos);
  useEffect(() => { setOperador(valores.operador ?? ''); }, [valores.operador]);
  useEffect(() => { setArea(valores.area ?? ''); }, [valores.area]);
  // Mientras carga no se sincroniza: marcar varias casillas seguidas no debe perder ninguna.
  useEffect(() => { if (!cargando) setElegidos(valores.tipos); }, [valores.tipos, cargando]);

  // Opciones precargadas y memorizadas: abrir el selector no recalcula ni recarga nada.
  const opcionesOperador = useMemo<OpcionCombobox[]>(() => operadores.map((o) => ({ valor: o, texto: o })), [operadores]);
  const opcionesArea = useMemo<OpcionCombobox[] | null>(() => areas && areas.map((a) => ({ valor: a, texto: a })), [areas]);

  function ir(cambios: Partial<ValoresFiltros>) {
    const v = { ...valores, tipos: elegidos, ...cambios };
    const q = new URLSearchParams({ tab: pestana, desde: v.desde, hasta: v.hasta });
    if (v.zona) q.set('zona', v.zona);
    if (v.area) q.set('area', v.area);
    if (v.operador) q.set('operador', v.operador);
    if (tipos) v.tipos.forEach((t) => q.append('tipo', t));
    marcarInicioNavegacion(`${ruta}?${q}`);
    iniciar(() => router.push(`${ruta}?${q}`, { scroll: false }));
  }

  function aplicarOperador(texto: string) {
    // Se limpian comas y signos del nombre (p. ej. "ESPINOZA,RODRIGUEZ,DAYRON").
    const limpio = texto.replace(/[^\p{L}\p{M}\p{N}'’\-\s]/gu, ' ').replace(/\s+/g, ' ').trim();
    setOperador(limpio);
    if ((limpio || null) !== valores.operador) ir({ operador: limpio || null });
  }

  const preset = PRESETS.find((p) => {
    const [d, h] = p.rango();
    return d === valores.desde && h === valores.hasta;
  })?.clave ?? '';

  return (
    <div className="flex flex-wrap items-center gap-3" aria-busy={cargando}>
      <div className={caja}>
        <CalendarDays className="size-4 shrink-0 text-tinta-suave" aria-hidden />
        <input
          type="date" aria-label="Desde" value={valores.desde} max={valores.hasta}
          onChange={(e) => e.target.value && ir({ desde: e.target.value })}
          className="w-[8.6rem] bg-transparent text-sm outline-none"
        />
        <span className="text-tinta-suave">–</span>
        <input
          type="date" aria-label="Hasta" value={valores.hasta} min={valores.desde}
          onChange={(e) => e.target.value && ir({ hasta: e.target.value })}
          className="w-[8.6rem] bg-transparent text-sm outline-none"
        />
      </div>

      <label className={`${caja} relative pr-8`}>
        <span className="sr-only">Rango rápido</span>
        <select
          value={preset}
          onChange={(e) => {
            const p = PRESETS.find((x) => x.clave === e.target.value);
            if (p) { const [desde, hasta] = p.rango(); ir({ desde, hasta }); }
          }}
          className="appearance-none bg-transparent pr-2 text-sm outline-none"
        >
          <option value="">Personalizado</option>
          {PRESETS.map((p) => <option key={p.clave} value={p.clave}>{p.nombre}</option>)}
        </select>
        <ChevronDown className="pointer-events-none absolute right-2.5 size-4 text-tinta-suave" aria-hidden />
      </label>

      <label className={`${caja} relative pr-8`}>
        <MapPinned className="size-4 text-tinta-suave" aria-hidden />
        <span className="text-tinta-suave">Zona:</span>
        <select
          value={valores.zona ?? ''}
          onChange={(e) => ir({ zona: e.target.value || null })}
          className="appearance-none bg-transparent pr-2 font-medium outline-none"
        >
          <option value="">Todas</option>
          {zonas.map((z) => <option key={z} value={z}>{z}</option>)}
        </select>
        <ChevronDown className="pointer-events-none absolute right-2.5 size-4 text-tinta-suave" aria-hidden />
      </label>

      {tipos && (
        <SelectorTipos
          opciones={tipos}
          elegidos={elegidos}
          alCambiar={(t) => { setElegidos(t); ir({ tipos: t }); }}
        />
      )}

      {opcionesArea && (
        <div className={`${caja} pr-1`}>
          <Users className="size-4 shrink-0 text-tinta-suave" aria-hidden />
          <span className="text-tinta-suave">Área:</span>
          <Combobox
            valor={area}
            alCambiar={(v) => { setArea(v); if ((v || null) !== valores.area) ir({ area: v || null }); }}
            opciones={opcionesArea}
            textoVacio="Todas"
            placeholder="Todas"
            etiquetaAria="Filtrar por área"
            className="w-44"
            claseEntrada="h-8 w-full bg-transparent font-medium outline-none placeholder:font-normal placeholder:text-tinta"
          />
        </div>
      )}

      <div className={`${caja} pr-1`}>
        <UserRound className="size-4 shrink-0 text-tinta-suave" aria-hidden />
        <span className="text-tinta-suave">Operador:</span>
        <Combobox
          valor={operador}
          alCambiar={aplicarOperador}
          opciones={opcionesOperador}
          textoVacio="Todos"
          placeholder="Todos"
          permitirLibre
          limite={40}
          etiquetaAria="Filtrar por operador"
          className="w-60"
          claseEntrada="h-8 w-full bg-transparent font-medium outline-none placeholder:font-normal placeholder:text-tinta"
        />
      </div>

      {cargando && <LoaderCircle className="size-5 animate-spin text-marca-500" aria-label="Actualizando" />}
    </div>
  );
}

/** Tipos de incidencia con casillas; sin ninguna marcada se incluyen todos. */
function SelectorTipos({ opciones, elegidos, alCambiar }: {
  opciones: string[]; elegidos: string[]; alCambiar: (tipos: string[]) => void;
}) {
  const [abierto, setAbierto] = useState(false);
  const id = useId();
  const contenedor = useRef<HTMLDivElement>(null);
  const boton = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    if (!abierto) return;
    const fuera = (e: PointerEvent) => {
      if (!contenedor.current?.contains(e.target as Node)) setAbierto(false);
    };
    document.addEventListener('pointerdown', fuera);
    return () => document.removeEventListener('pointerdown', fuera);
  }, [abierto]);

  const claseOpcion = 'flex cursor-pointer items-center gap-2.5 px-3 py-2 text-sm hover:bg-marca-50';
  const claseCasilla = 'size-4 shrink-0 accent-[var(--color-marca-500)]';

  return (
    <div
      ref={contenedor}
      className="relative"
      onKeyDown={(e) => { if (e.key === 'Escape' && abierto) { setAbierto(false); boton.current?.focus(); } }}
      onBlur={(e) => { if (e.relatedTarget && !e.currentTarget.contains(e.relatedTarget)) setAbierto(false); }}
    >
      <button ref={boton} type="button" aria-expanded={abierto} aria-controls={id} onClick={() => setAbierto(!abierto)} className={caja}>
        <ListFilter className="size-4 shrink-0 text-tinta-suave" aria-hidden />
        <span className="text-tinta-suave">Incidencia:</span>
        <span className="max-w-[12rem] truncate font-medium">
          {elegidos.length > 1 ? `${elegidos.length} seleccionadas` : elegidos[0] ?? 'Todas'}
        </span>
        <ChevronDown className="size-4 shrink-0 text-tinta-suave" aria-hidden />
      </button>
      {abierto && (
        <div
          id={id}
          role="group"
          aria-label="Filtrar por tipo de incidencia"
          className="absolute left-0 z-30 mt-1 max-h-72 w-72 max-w-[calc(100vw-2rem)] overflow-y-auto rounded-lg border border-borde bg-superficie py-1 shadow-lg"
        >
          <label className={`${claseOpcion} border-b border-borde font-semibold`}>
            <input type="checkbox" checked={!elegidos.length} onChange={() => elegidos.length && alCambiar([])} className={claseCasilla} />
            Todas
          </label>
          {opciones.map((t) => (
            <label key={t} className={claseOpcion}>
              <input
                type="checkbox"
                checked={elegidos.includes(t)}
                onChange={(e) => alCambiar(e.target.checked ? [...elegidos, t] : elegidos.filter((x) => x !== t))}
                className={claseCasilla}
              />
              <span className="min-w-0 flex-1">{t}</span>
            </label>
          ))}
        </div>
      )}
    </div>
  );
}
