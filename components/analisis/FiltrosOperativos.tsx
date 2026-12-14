'use client';

import { useEffect, useMemo, useState, useTransition } from 'react';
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
  tipo: string | null;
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
  useEffect(() => { setOperador(valores.operador ?? ''); }, [valores.operador]);
  useEffect(() => { setArea(valores.area ?? ''); }, [valores.area]);

  // Opciones precargadas y memorizadas: abrir el selector no recalcula ni recarga nada.
  const opcionesOperador = useMemo<OpcionCombobox[]>(() => operadores.map((o) => ({ valor: o, texto: o })), [operadores]);
  const opcionesArea = useMemo<OpcionCombobox[] | null>(() => areas && areas.map((a) => ({ valor: a, texto: a })), [areas]);

  function ir(cambios: Partial<ValoresFiltros>) {
    const v = { ...valores, ...cambios };
    const q = new URLSearchParams({ tab: pestana, desde: v.desde, hasta: v.hasta });
    if (v.zona) q.set('zona', v.zona);
    if (v.area) q.set('area', v.area);
    if (v.operador) q.set('operador', v.operador);
    if (v.tipo && tipos) q.set('tipo', v.tipo);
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
        <label className={`${caja} relative pr-8`}>
          <ListFilter className="size-4 text-tinta-suave" aria-hidden />
          <span className="text-tinta-suave">Incidencia:</span>
          <select
            value={valores.tipo ?? ''}
            onChange={(e) => ir({ tipo: e.target.value || null })}
            className="max-w-[12rem] appearance-none truncate bg-transparent pr-2 font-medium outline-none"
          >
            <option value="">Todas</option>
            {tipos.map((t) => <option key={t} value={t}>{t}</option>)}
          </select>
          <ChevronDown className="pointer-events-none absolute right-2.5 size-4 text-tinta-suave" aria-hidden />
        </label>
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
