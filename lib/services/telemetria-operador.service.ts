import 'server-only';

import type { FilaAnalisis } from '@/lib/types/flota';
import type { TelemetriaOperador } from '@/lib/types/dominio';
import { claveEco, claveEmpleado, firmaNombre } from '@/lib/utils/claves';
import { formatearNombreOperador } from '@/lib/utils/nombres';
import { campo, estadiaNoAutorizada, fechaFlexible, minutosDuracion, numero, porcentaje, sinAcentos } from './analisis.service';
import { leerTablaAnalisis, type TablaAnalisis } from './flota.service';

/**
 * Telemetría de UN operador (supabaseFlotaStorage, solo lectura):
 *   ESTADIAS / VELOCIDADES -> por "Operador" (nombre) o NO. EMPLEADO
 *   CAMARAS                -> por "Conductor principal" o "Unidad" asignada
 *
 * El nombre se compara limpio (sin comas ni signos, sin acentos y sin importar
 * el orden de las palabras), así coincide aunque una base traiga
 * "ESPINOZA,RODRIGUEZ,DAYRON" y la otra "ESPINOZA RODRIGUEZ DAYRON".
 * Se devuelven registros mínimos con su fecha para que la pantalla filtre por
 * el período elegido sin volver a consultar.
 */

const DIA = 86_400_000;
/** Máximo que ofrece el selector de período de la pestaña Evaluación. */
const VENTANA_DIAS = 366;

const firma = (v: unknown) => firmaNombre(formatearNombreOperador(v == null ? null : String(v)) ?? '');
/** "T-441 (ACTIVO)" -> "T441". */
const eco = (v: unknown) => claveEco(String(v ?? '').replace(/\(.*?\)/g, ''));
const texto = (v: unknown) => sinAcentos(String(v ?? '')).toLowerCase();

const RE_RIESGO = /riesgo|insegur|no\s*segur|peligros|zona\s*roja/;

export interface CriteriosOperador {
  nombre: string;
  noEmpleado: string;
  /** ECO de la unidad asignada (para CAMARAS). */
  unidadEco: string | null;
}

function esDelOperador(f: FilaAnalisis, c: { firma: string; empleado: string }, ...columnasNombre: string[]): boolean {
  const emp = campo(f, 'NO. EMPLEADO', 'No Empleado', 'no_empleado', 'Numero de empleado', 'operador_no_empleado');
  if (emp != null && c.empleado && claveEmpleado(emp) === c.empleado) return true;
  const nombre = campo(f, ...columnasNombre);
  if (nombre == null) return false;
  // "Operador" puede traer el NO. EMPLEADO en lugar del nombre.
  if (/^\s*'?\d+(\.0+)?\s*$/.test(String(nombre))) return !!c.empleado && claveEmpleado(nombre) === c.empleado;
  return !!c.firma && firma(nombre) === c.firma;
}

/** Lunes de la semana ISO `semana` del año en curso (o del anterior si aún no llega). */
function inicioSemanaIso(semana: number, ahora: Date): number {
  const semanaIso = (anio: number, s: number) => {
    const ene4 = Date.UTC(anio, 0, 4);
    const lunes1 = ene4 - (((new Date(ene4).getUTCDay() + 6) % 7) * DIA);
    return lunes1 + (s - 1) * 7 * DIA;
  };
  const anio = ahora.getUTCFullYear();
  const t = semanaIso(anio, semana);
  return t > ahora.getTime() ? semanaIso(anio - 1, semana) : t;
}

async function leer(tabla: TablaAnalisis) {
  try {
    return { ok: true as const, filas: await leerTablaAnalisis(tabla) };
  } catch (e) {
    console.error(`[ficha360] ${tabla}`, e instanceof Error ? e.message : e);
    return { ok: false as const, filas: [] as FilaAnalisis[] };
  }
}

export type LecturaTelemetria = Awaited<ReturnType<typeof leerTelemetria>>;

/** Lee las tres tablas (se puede lanzar en paralelo con el resto de la ficha). */
export async function leerTelemetria() {
  const [estadias, velocidades, camaras] = await Promise.all([leer('ESTADIAS'), leer('VELOCIDADES'), leer('CAMARAS')]);
  return { estadias, velocidades, camaras };
}

export function telemetriaDeOperador(
  { estadias, velocidades, camaras }: LecturaTelemetria,
  op: CriteriosOperador
): TelemetriaOperador {
  const ahora = new Date();
  const desde = ahora.getTime() - VENTANA_DIAS * DIA;
  const vigente = (t: number | null): t is number => t !== null && t >= desde && t <= ahora.getTime() + DIA;
  const c = { firma: firma(op.nombre), empleado: claveEmpleado(op.noEmpleado) };
  const ecoUnidad = eco(op.unidadEco);

  const r: TelemetriaOperador = { estadias: [], velocidades: [], camaras: [], noDisponibles: [] };
  if (!estadias.ok) r.noDisponibles.push('ESTADIAS');
  if (!velocidades.ok) r.noDisponibles.push('VELOCIDADES');
  if (!camaras.ok) r.noDisponibles.push('CAMARAS');

  for (const f of estadias.filas) {
    if (!esDelOperador(f, c, 'Operador', 'operador', 'Conductor', 'Conductor principal')) continue;
    const t = fechaFlexible(campo(f, 'Fecha Inicio', 'fecha_inicio', 'Fecha', 'fecha'));
    if (!vigente(t)) continue;
    const zona = texto(campo(f, 'Tipo de Zona', 'tipo_zona', 'Zona'));
    const min = numero(campo(f, 'Duracion (min)', 'duracion_min')) ?? minutosDuracion(campo(f, 'Duracion (h:mm)', 'Duracion'));
    r.estadias.push({
      t,
      minutos: min !== null && min >= 0 ? min : null,
      noAutorizada: estadiaNoAutorizada(f) || /no[\s-]?autoriz/.test(zona),
      distanciaM: numero(campo(f, 'Distancia al sitio (m)', 'distancia_sitio_m', 'Distancia al sitio')),
      zonaRiesgo: RE_RIESGO.test(zona)
    });
  }

  for (const f of velocidades.filas) {
    if (!esDelOperador(f, c, 'Operador', 'operador', 'Conductor', 'Conductor principal')) continue;
    const t = fechaFlexible(campo(f, 'Fecha', 'fecha', 'Fecha Inicio'));
    if (!vigente(t)) continue;
    const v = numero(campo(f, 'Velocidad', 'velocidad_max', 'Velocidad maxima'));
    r.velocidades.push({ t, kmh: v !== null && v > 0 ? v : null });
  }

  for (const f of camaras.filas) {
    const conductor = campo(f, 'Conductor principal', 'conductor_principal', 'Conductor', 'Operador');
    const porNombre = conductor != null && esDelOperador(f, c, 'Conductor principal', 'conductor_principal', 'Conductor', 'Operador');
    const porUnidad = !!ecoUnidad && eco(campo(f, 'Unidad', 'unidad', 'ECO', 'Eco')) === ecoUnidad;
    if (!porNombre && !porUnidad) continue;
    // Columnas semanales "Visibilidad S40" ... "Visibilidad S48".
    for (const [k, v] of Object.entries(f)) {
      const m = sinAcentos(k).match(/^visibilidad\s*s(?:em(?:ana)?)?\.?\s*(\d{1,2})$/i);
      if (!m) continue;
      const pct = porcentaje(v);
      const semana = Number(m[1]);
      if (pct === null || semana < 1 || semana > 53) continue;
      const t = inicioSemanaIso(semana, ahora);
      if (!vigente(t)) continue;
      r.camaras.push({ t, semana, pct: Math.max(0, Math.min(100, pct)) });
    }
  }
  return r;
}
