'use client';

import { useEffect, useState, useTransition } from 'react';
import { usePathname, useRouter } from 'next/navigation';
import { CalendarDays, ChevronDown, LoaderCircle, MapPinned, UserRound, Users, X } from 'lucide-react';
import { marcarInicioNavegacion } from '@/components/layout/NavegacionRapida';

export interface ValoresFiltros {
  desde: string;
  hasta: string;
  zona: string | null;
  area: string | null;
  operador: string | null;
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

const PRESETS = [
  { clave: '30', nombre: 'Últimos 30 días', rango: () => [fechaMx(-29), fechaMx()] },
  { clave: '90', nombre: 'Últimos 90 días', rango: () => [fechaMx(-89), fechaMx()] },
  { clave: '180', nombre: 'Últimos 6 meses', rango: () => [fechaMx(-179), fechaMx()] },
  { clave: 'ciclo', nombre: 'Ciclo operativo actual', rango: () => [`${inicioCiclo()}-06-30`, fechaMx()] },
  { clave: 'ciclo-ant', nombre: 'Ciclo operativo anterior', rango: () => [`${inicioCiclo() - 1}-06-30`, `${inicioCiclo()}-06-29`] },
  { clave: 'anio', nombre: 'Año calendario', rango: () => [`${fechaMx().slice(0, 4)}-01-01`, fechaMx()] }
] as const;

const caja = 'flex h-10 items-center gap-2 rounded-xl border border-borde bg-superficie px-3 text-sm shadow-sm';

export function FiltrosOperativos({
  pestana, valores, zonas, areas, operadores
}: {
  pestana: string;
  valores: ValoresFiltros;
  zonas: readonly string[];
  /** null oculta el selector (solo aplica a Incidencias). */
  areas: string[] | null;
  operadores: string[];
}) {
  const router = useRouter();
  const ruta = usePathname();
  const [cargando, iniciar] = useTransition();
  const [operador, setOperador] = useState(valores.operador ?? '');
  useEffect(() => { setOperador(valores.operador ?? ''); }, [valores.operador]);

  function ir(cambios: Partial<ValoresFiltros>) {
    const v = { ...valores, ...cambios };
    const q = new URLSearchParams({ tab: pestana, desde: v.desde, hasta: v.hasta });
    if (v.zona) q.set('zona', v.zona);
    if (v.area) q.set('area', v.area);
    if (v.operador) q.set('operador', v.operador);
    marcarInicioNavegacion(`${ruta}?${q}`);
    iniciar(() => router.push(`${ruta}?${q}`, { scroll: false }));
  }

  function aplicarOperador(texto: string) {
    // Se limpian comas y signos del nombre (p. ej. "ESPINOZA,RODRIGUEZ,DAYRON").
    const limpio = texto.replace(/[^\p{L}\p{M}\p{N}'’\-\s]/gu, ' ').replace(/\s+/g, ' ').trim();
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

      {areas && (
        <label className={`${caja} relative pr-8`}>
          <Users className="size-4 text-tinta-suave" aria-hidden />
          <span className="text-tinta-suave">Área:</span>
          <select
            value={valores.area ?? ''}
            onChange={(e) => ir({ area: e.target.value || null })}
            className="max-w-44 appearance-none truncate bg-transparent pr-2 font-medium outline-none"
          >
            <option value="">Todas</option>
            {areas.map((a) => <option key={a} value={a}>{a}</option>)}
          </select>
          <ChevronDown className="pointer-events-none absolute right-2.5 size-4 text-tinta-suave" aria-hidden />
        </label>
      )}

      <form
        className={caja}
        onSubmit={(e) => { e.preventDefault(); aplicarOperador(operador); }}
      >
        <UserRound className="size-4 shrink-0 text-tinta-suave" aria-hidden />
        <span className="text-tinta-suave">Operador:</span>
        <input
          list="lista-operadores-analisis"
          value={operador}
          placeholder="Todos"
          maxLength={120}
          onChange={(e) => {
            setOperador(e.target.value);
            // Elegido de la lista: se aplica de inmediato.
            if (operadores.includes(e.target.value)) aplicarOperador(e.target.value);
          }}
          onBlur={() => aplicarOperador(operador)}
          className="w-52 bg-transparent font-medium outline-none placeholder:font-normal placeholder:text-tinta"
        />
        {valores.operador && (
          <button type="button" aria-label="Quitar filtro de operador" onClick={() => { setOperador(''); ir({ operador: null }); }}
            className="grid size-5 place-items-center rounded-full text-tinta-suave hover:bg-fondo">
            <X className="size-3.5" aria-hidden />
          </button>
        )}
        <datalist id="lista-operadores-analisis">
          {operadores.map((o) => <option key={o} value={o} />)}
        </datalist>
      </form>

      {cargando && <LoaderCircle className="size-5 animate-spin text-marca-500" aria-label="Actualizando" />}
    </div>
  );
}
