/**
 * Piezas compartidas de la Ficha 360: pestañas, formato de fechas, tarjetas
 * y píldoras. Sin hooks ni 'use client' para que la página del servidor
 * pueda leer PESTANAS_FICHA.
 */
import type { EstadoMaterial, EstadoVisualIncidencia } from '@/lib/types/dominio';
import type { EstatusViaje, Prioridad } from '@/lib/types/operacion';

export const PESTANAS_FICHA = [
  { clave: 'resumen', nombre: 'Resumen' },
  { clave: 'bitacora', nombre: 'Bitácora' },
  { clave: 'incidencias', nombre: 'Incidencias' },
  { clave: 'viajes', nombre: 'Viajes' },
  { clave: 'evaluacion', nombre: 'Evaluación' },
  { clave: 'material', nombre: 'Material' },
  { clave: 'datos', nombre: 'Datos' }
] as const;

export type PestanaFicha = (typeof PESTANAS_FICHA)[number]['clave'];

/* ───────── Fechas ───────── */

const ZONA = 'America/Mexico_City';
const MESES = ['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'sep', 'oct', 'nov', 'dic'];

/**
 * Interpreta los formatos que conviven en la base: "2026-01-16",
 * "16/01/2026" (heredado de Excel) y marcas de tiempo ISO.
 * Devuelve la fecha y si trae hora.
 */
export function leerFecha(valor: string | null | undefined): { fecha: Date; conHora: boolean } | null {
  const v = valor?.trim();
  if (!v) return null;
  let m = v.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (m) return { fecha: new Date(Date.UTC(+m[1], +m[2] - 1, +m[3], 12)), conHora: false };
  m = v.match(/^(\d{1,2})\/(\d{1,2})\/(\d{2,4})$/);
  if (m) {
    const anio = m[3].length === 2 ? 2000 + +m[3] : +m[3];
    return { fecha: new Date(Date.UTC(anio, +m[2] - 1, +m[1], 12)), conHora: false };
  }
  const d = new Date(v);
  return Number.isNaN(d.getTime()) ? null : { fecha: d, conHora: true };
}

function partes(d: Date) {
  const p = Object.fromEntries(new Intl.DateTimeFormat('en-CA', {
    timeZone: ZONA, year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23'
  }).formatToParts(d).map((x) => [x.type, x.value]));
  return { anio: +p.year, mes: +p.month, dia: +p.day, hora: p.hour, minuto: p.minute };
}

/** "16 ene 2026" o, si el valor trae hora, "16 ene 2026, 10:54". */
export function formatoFecha(valor: string | null | undefined, opciones: { hora?: boolean; vacio?: string } = {}): string {
  const l = leerFecha(valor);
  if (!l) return valor?.trim() || (opciones.vacio ?? '—');
  const p = partes(l.fecha);
  const base = `${p.dia} ${MESES[p.mes - 1]} ${p.anio}`;
  return l.conHora && opciones.hora !== false ? `${base}, ${p.hora}:${p.minuto}` : base;
}

/** Fecha y hora de una incidencia (columnas FECHA + HORA). */
export function fechaIncidencia(fecha: string | null, hora: string | null, creadoEn?: string | null): string {
  if (!fecha) return formatoFecha(creadoEn);
  const base = formatoFecha(fecha, { hora: false });
  return hora ? `${base}, ${hora.slice(0, 5)}` : base;
}

/** "AAAA-MM-DD" para <input type="date"> (o '' si no se puede interpretar). */
export function aFechaInput(valor: string | null | undefined): string {
  const l = leerFecha(valor);
  if (!l) return '';
  const p = partes(l.fecha);
  return `${p.anio}-${String(p.mes).padStart(2, '0')}-${String(p.dia).padStart(2, '0')}`;
}

/** Marca de tiempo comparable (ms) o null. */
export function tiempo(valor: string | null | undefined): number | null {
  return leerFecha(valor)?.fecha.getTime() ?? null;
}

/** "AAAA-MM" en hora de México. */
export function claveMes(d: Date): string {
  const p = partes(d);
  return `${p.anio}-${String(p.mes).padStart(2, '0')}`;
}

export function nombreMes(clave: string): string {
  const [a, m] = clave.split('-');
  return `${MESES[+m - 1]} ${a}`;
}

export const hoyLocal = () => {
  const p = partes(new Date());
  return `${p.anio}-${String(p.mes).padStart(2, '0')}-${String(p.dia).padStart(2, '0')}`;
};

/* ───────── Estilos ───────── */

export const claseCampo =
  'h-11 w-full rounded-lg border border-borde bg-superficie-suave px-3 text-[15px] text-tinta outline-none transition focus:border-marca-500 focus:bg-superficie focus:ring-2 focus:ring-marca-100 disabled:opacity-60';

export const claseBotonPrimario =
  'inline-flex h-11 shrink-0 items-center justify-center gap-2 whitespace-nowrap rounded-lg bg-marca-500 px-5 text-[15px] font-semibold text-white hover:bg-marca-600 disabled:opacity-60';

export const claseBotonSecundario =
  'inline-flex h-11 shrink-0 items-center justify-center gap-2 whitespace-nowrap rounded-lg border border-borde bg-superficie px-5 text-[15px] font-semibold hover:bg-fondo disabled:opacity-60';

/** Botón de acción en tablas ("Registrar seguimiento", "Registrar devolución"). */
export const claseBotonFila =
  'inline-flex h-9 items-center whitespace-nowrap rounded-lg border border-marca-500 bg-superficie px-3 text-sm font-medium text-marca-500 hover:bg-marca-50 disabled:opacity-60';

export function Tarjeta({ children, className = '' }: { children: React.ReactNode; className?: string }) {
  return (
    <section className={`rounded-tarjeta border border-borde bg-superficie shadow-[0_1px_2px_rgba(16,24,40,0.04)] ${className}`}>
      {children}
    </section>
  );
}

/** Ícono en recuadro azul claro (encabezado de tarjetas de la referencia). */
export function IconoTarjeta({ children }: { children: React.ReactNode }) {
  return (
    <span className="grid size-12 shrink-0 place-items-center rounded-xl border border-marca-100 bg-marca-50 text-marca-500 [&>svg]:size-6">
      {children}
    </span>
  );
}

export function Etiqueta({ htmlFor, children, requerido }: { htmlFor?: string; children: React.ReactNode; requerido?: boolean }) {
  return (
    <label htmlFor={htmlFor} className="mb-1.5 block text-sm font-semibold text-tinta">
      {children}
      {requerido && <span className="ml-0.5 text-critico-texto" aria-hidden> *</span>}
    </label>
  );
}

export function Vacio({ children }: { children: React.ReactNode }) {
  return <p className="px-5 py-8 text-center text-sm text-tinta-suave">{children}</p>;
}

/* ───────── Píldoras ───────── */

export type TonoPildora = 'exito' | 'alerta' | 'critico' | 'neutro' | 'marca';

const TONOS: Record<TonoPildora, string> = {
  exito: 'border-exito-borde bg-exito-pildora text-exito-texto',
  alerta: 'border-alerta-borde bg-alerta-pildora text-alerta-texto',
  critico: 'border-critico-borde bg-critico-fondo text-critico-texto',
  neutro: 'border-borde bg-neutro-pildora text-neutro-texto',
  marca: 'border-marca-100 bg-marca-50 text-marca-600'
};

export function Pildora({ tono, children }: { tono: TonoPildora; children: React.ReactNode }) {
  return (
    <span className={`inline-flex h-7 items-center whitespace-nowrap rounded-lg border px-2.5 text-sm font-semibold ${TONOS[tono]}`}>
      {children}
    </span>
  );
}

export const tonoEstadoIncidencia = (e: EstadoVisualIncidencia): TonoPildora =>
  e === 'Cerrada' ? 'exito' : e === 'Cancelada' ? 'neutro' : e === 'Por atender' ? 'critico' : 'alerta';

export const tonoPrioridad = (p: Prioridad): TonoPildora =>
  p === 'Crítica' ? 'critico' : p === 'Alta' ? 'alerta' : p === 'Media' ? 'alerta' : 'neutro';

export const tonoViaje = (e: EstatusViaje): TonoPildora =>
  e === 'En curso' || e === 'Finalizado' ? 'exito' : e === 'Detenido' ? 'alerta' : e === 'Cancelado' ? 'neutro' : 'marca';

export const tonoMaterial = (e: EstadoMaterial): TonoPildora =>
  e === 'Devuelto' ? 'exito' : e === 'Vencido' ? 'critico' : e === 'Reposición' ? 'neutro' : 'alerta';

/* ───────── Barra de avance ───────── */

export function BarraAvance({ pct }: { pct: number }) {
  const v = Math.max(0, Math.min(100, Math.round(pct)));
  return (
    <div className="flex items-center gap-4">
      <div
        className="h-3 flex-1 overflow-hidden rounded-full bg-borde"
        role="progressbar" aria-valuenow={v} aria-valuemin={0} aria-valuemax={100} aria-label="Avance del viaje"
      >
        <div className="h-full rounded-full bg-marca-500 transition-[width]" style={{ width: `${v}%` }} />
      </div>
      <span className="w-12 text-right text-lg font-bold tabular-nums">{v}%</span>
    </div>
  );
}

/** Fila "Etiqueta: valor" de las tarjetas de la referencia. */
export function Dato({ etiqueta, children }: { etiqueta: string; children: React.ReactNode }) {
  return (
    <p className="text-[15px] leading-relaxed">
      <span className="text-tinta-suave">{etiqueta}:</span> <span className="ml-1 text-tinta">{children}</span>
    </p>
  );
}
