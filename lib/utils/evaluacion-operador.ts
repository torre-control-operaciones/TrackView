/**
 * Evaluación del operador (Ficha 360 → Evaluación). Función pura compartida
 * por la pantalla y el expediente PDF para que ambos muestren lo mismo.
 */
import { PRIORIDADES } from '@/lib/types/operacion';
import type { Ficha360, IncidenciaCruzada } from '@/lib/types/dominio';
import { leerFecha } from './fechas';

export const PERIODOS_EVALUACION = [
  { dias: 30, nombre: 'Últimos 30 días' },
  { dias: 90, nombre: 'Últimos 90 días' },
  { dias: 180, nombre: 'Últimos 6 meses' },
  { dias: 365, nombre: 'Último año' }
] as const;
export const PERIODO_INICIAL = 90;

export const SIN_REGISTROS = 'Sin registros';

export type ClaveKpi =
  | 'incidencias' | 'camaras' | 'velocidad' | 'noAutorizadas' | 'respuesta' | 'detenido' | 'cerca' | 'riesgo';

export interface KpiOperador {
  clave: ClaveKpi;
  titulo: string;
  valor: string;
  detalle: string[];
  /** Dato que se resalta al final del detalle ("135 km/h"). */
  destacado?: string;
}

const sinAcentos = (v: string | null | undefined) => (v ?? '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').trim().toUpperCase();

/** Tipos catalogados como sanción laboral o medida disciplinaria. */
const CLAVES_SANCION = ['SANCION', 'DISCIPLIN', 'AMONESTA', 'ACTA ADMIN', 'SUSPENSION', 'LLAMADA DE ATENCION', 'MEDIDA CORRECTIVA'];
export const esSancion = (i: Pick<IncidenciaCruzada, 'tipo'>) => CLAVES_SANCION.some((c) => sinAcentos(i.tipo).includes(c));

const pctTexto = (n: number, d: number) => `${Math.round((n / d) * 100)}%`;
const fmtNum = (n: number) => n.toLocaleString('es-MX');

/** 135 -> "2h 15m"; 45 -> "0h 45m". */
function horasMinutos(min: number): string {
  const total = Math.round(min);
  return `${Math.floor(total / 60)}h ${total % 60}m`;
}

/** "Sí" / "Si" / "SI" -> true; "No" -> false; otro valor ("No intentado", vacío) -> null. */
function contesto(v: string | null): boolean | null {
  const k = sinAcentos(v);
  if (k === 'SI') return true;
  if (k === 'NO') return false;
  return null;
}

const tiempo = (v: string | null | undefined) => leerFecha(v)?.fecha.getTime() ?? null;

export function evaluarOperador(
  ficha: Pick<Ficha360, 'incidencias' | 'seguimientos' | 'viajes' | 'telemetria'>, dias: number, ahora = Date.now()
): { incidencias: number; seguimientos: number; viajes: number; kpis: KpiOperador[] } {
  const desde = ahora - dias * 86_400_000;
  const enPeriodo = (t: number | null) => t !== null && t >= desde && t <= ahora + 86_400_000;
  const tel = ficha.telemetria;

  // INCIDENCIAS (Operación)
  const incidencias = ficha.incidencias.filter((i) => enPeriodo(tiempo(i.fecha) ?? tiempo(i.creadoEn)));
  const porPrioridad = PRIORIDADES.map((p) => ({ p, n: incidencias.filter((i) => i.prioridad === p).length })).filter((x) => x.n);
  const tipos = new Map<string, number>();
  for (const i of incidencias) {
    const t = i.tipo?.trim() || 'Sin tipo';
    tipos.set(t, (tipos.get(t) ?? 0) + 1);
  }
  const topTipos = [...tipos.entries()].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0], 'es')).slice(0, 3);
  const respuestas = incidencias.map((i) => contesto(i.contesto)).filter((x): x is boolean => x !== null);
  const contestadas = respuestas.filter(Boolean).length;

  // CAMARAS
  const camaras = tel.camaras.filter((c) => enPeriodo(c.t));
  const semanas = [...new Set(camaras.map((c) => c.semana))].sort((a, b) => a - b);
  const rangoSemanas = semanas.length === 1
    ? `semana S${semanas[0]}`
    : `${semanas.length} semanas (S${semanas[0]}–S${semanas[semanas.length - 1]})`;

  // VELOCIDADES
  const velocidades = tel.velocidades.filter((v) => enPeriodo(v.t));
  const conKmh = velocidades.map((v) => v.kmh).filter((v): v is number => v !== null);

  // ESTADIAS
  const estadias = tel.estadias.filter((e) => enPeriodo(e.t));
  const total = estadias.length;
  const noAutorizadas = estadias.filter((e) => e.noAutorizada).length;
  const duraciones = estadias.map((e) => e.minutos).filter((m): m is number => m !== null);
  const cerca = estadias.filter((e) => e.distanciaM !== null && e.distanciaM < 500).length;
  const riesgo = estadias.filter((e) => e.zonaRiesgo).length;

  return {
    incidencias: incidencias.length,
    seguimientos: ficha.seguimientos.filter((s) => enPeriodo(tiempo(s.fechaHora))).length,
    viajes: ficha.viajes.filter((v) => v.estatus === 'Finalizado' && enPeriodo(tiempo(v.fechaLlegada ?? v.fechaSalida))).length,
    kpis: [
      {
        clave: 'incidencias', titulo: 'Incidencias presentadas', valor: fmtNum(incidencias.length),
        detalle: incidencias.length
          ? [porPrioridad.map((x) => `${x.p} ${x.n}`).join(' · '), topTipos.map(([t, n]) => `${t} (${n})`).join(', ')]
          : ['Sin incidencias en el período.']
      },
      {
        clave: 'camaras', titulo: 'Cámaras visibles',
        valor: camaras.length ? `${Math.round(camaras.reduce((s, c) => s + c.pct, 0) / camaras.length)}%` : SIN_REGISTROS,
        detalle: [camaras.length ? `Promedio de visibilidad · ${rangoSemanas}` : 'Sin semanas de visibilidad en el período.']
      },
      {
        clave: 'velocidad', titulo: 'Excesos de velocidad', valor: fmtNum(velocidades.length),
        ...(conKmh.length
          ? { detalle: ['Velocidad máxima: '], destacado: `${fmtNum(Math.round(Math.max(...conKmh)))} km/h` }
          : { detalle: ['Velocidad máxima: sin registros'] })
      },
      {
        clave: 'noAutorizadas', titulo: 'Estadías no autorizadas', valor: total ? pctTexto(noAutorizadas, total) : SIN_REGISTROS,
        detalle: total ? [`${fmtNum(noAutorizadas)} de ${fmtNum(total)} estadías`] : []
      },
      {
        clave: 'respuesta', titulo: 'Respuesta telefónica (¿OP contestó?)',
        valor: respuestas.length ? pctTexto(contestadas, respuestas.length) : SIN_REGISTROS,
        detalle: respuestas.length ? [`Contestó ${fmtNum(contestadas)} de ${fmtNum(respuestas.length)} intentos`] : []
      },
      {
        clave: 'detenido', titulo: 'Tiempo máximo detenido',
        valor: duraciones.length ? horasMinutos(Math.max(...duraciones)) : SIN_REGISTROS,
        detalle: duraciones.length ? [`Mayor estadía de ${fmtNum(total)} registradas`] : []
      },
      {
        clave: 'cerca', titulo: 'Estadías a menos de 500 m del sitio', valor: total ? fmtNum(cerca) : SIN_REGISTROS,
        detalle: total ? [`${pctTexto(cerca, total)} de ${fmtNum(total)} estadías`] : []
      },
      {
        clave: 'riesgo', titulo: 'Estadías en zonas de riesgo', valor: total ? fmtNum(riesgo) : SIN_REGISTROS,
        detalle: total ? [`De ${fmtNum(total)} estadías en el período`] : []
      }
    ]
  };
}
