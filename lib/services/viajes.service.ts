import 'server-only';

import type { PostgrestError } from '@supabase/supabase-js';
import type { EstatusViaje, FilaViaje } from '@/lib/types/operacion';
import type { Viaje } from '@/lib/types/dominio';
import { claveEco, normalizarNumeroEmpleado } from '@/lib/utils/claves';
import { ErrorServicio, TABLAS, sinIndefinidos, verificar } from './base';
import { requerirContexto } from './contexto';
import { cargarIndiceFlota } from './flota.service';
import { aViaje } from './mapeos';
import { variantesEmpleado } from './operadores.service';
import { registrarCambio } from './auditoria.service';
import { CACHE, invalidarCache } from './cache';

export interface FiltrosViajes {
  noEmpleado?: string;
  unidadEco?: string;
  estatus?: EstatusViaje;
  limite?: number;
}

/**
 * La tabla "viajes" es opcional: si todavía no se creó en la base
 * (supabase/crear_tabla_viajes.sql), las lecturas devuelven vacío en lugar de
 * romper Bitácoras, Ficha 360 y Unidades.
 */
function tablaViajesFalta(error: PostgrestError | null): boolean {
  return !!error && (error.code === 'PGRST205' || error.code === '42P01');
}

let avisoTablaFaltante = false;
function avisarTablaFaltante() {
  if (avisoTablaFaltante) return;
  avisoTablaFaltante = true;
  console.warn('[viajes] La tabla public.viajes no existe; se muestran sin viajes. Ejecuta supabase/crear_tabla_viajes.sql.');
}

export async function listarViajes(f: FiltrosViajes = {}): Promise<Viaje[]> {
  const ctx = await requerirContexto();
  let q = ctx.op.from(TABLAS.viajes).select('*');
  if (f.noEmpleado) q = q.in('no_empleado', variantesEmpleado(f.noEmpleado));
  if (f.estatus) q = q.eq('estatus', f.estatus);
  const r = await q.order('fecha_salida', { ascending: false, nullsFirst: false }).limit(Math.min(f.limite ?? 200, 2000));
  if (tablaViajesFalta(r.error)) {
    avisarTablaFaltante();
    return [];
  }
  const filas = verificar(r, 'Leer viajes') as FilaViaje[];
  let lista = filas.map(aViaje);
  if (f.unidadEco) {
    const k = claveEco(f.unidadEco);
    lista = lista.filter((v) => claveEco(v.unidadEco) === k);
  }
  return lista;
}

/** Viaje en curso (o detenido) más reciente. */
export function elegirViajeActual(viajes: Viaje[]): Viaje | null {
  return viajes.find((v) => v.estatus === 'En curso' || v.estatus === 'Detenido') ?? null;
}

export async function obtenerViaje(codigo: string): Promise<Viaje | null> {
  const ctx = await requerirContexto();
  const r = await ctx.op.from(TABLAS.viajes).select('*').eq('codigo', codigo).maybeSingle();
  if (tablaViajesFalta(r.error)) {
    avisarTablaFaltante();
    return null;
  }
  const fila = verificar(r, `Leer viaje ${codigo}`) as FilaViaje | null;
  return fila ? aViaje(fila) : null;
}

/** Viajes por código (Historial de incidencias), en lotes para no exceder la longitud de URL de PostgREST. */
export async function listarViajesPorCodigo(codigos: string[]): Promise<Viaje[]> {
  if (!codigos.length) return [];
  const ctx = await requerirContexto();
  const lotes: string[][] = [];
  for (let i = 0; i < codigos.length; i += 150) lotes.push(codigos.slice(i, i + 150));
  const respuestas = await Promise.all(lotes.map((lote) => ctx.op.from(TABLAS.viajes).select('*').in('codigo', lote)));
  if (respuestas.some((r) => tablaViajesFalta(r.error))) {
    avisarTablaFaltante();
    return [];
  }
  return respuestas.flatMap((r) => (verificar(r, 'Leer viajes') as FilaViaje[]).map(aViaje));
}

export type DatosViaje = Partial<Omit<Viaje, 'id'>> & { codigo?: string };

function aFila(d: DatosViaje) {
  return sinIndefinidos({
    codigo: d.codigo?.trim(),
    no_empleado: d.noEmpleado === undefined ? undefined : (normalizarNumeroEmpleado(d.noEmpleado) || null),
    unidad_eco: d.unidadEco, remolque_1: d.remolque1, remolque_2: d.remolque2,
    origen: d.origen, destino: d.destino, cliente: d.cliente, ruta: d.ruta,
    fecha_salida: d.fechaSalida, eta: d.eta, fecha_llegada: d.fechaLlegada,
    avance_pct: d.avancePct, estatus: d.estatus, comentarios: d.comentarios
  });
}

async function normalizarEcos(d: DatosViaje): Promise<DatosViaje> {
  const flota = await cargarIndiceFlota();
  const u = (v: string | null | undefined) => v ? (flota.unidadPorEco.get(claveEco(v))?.eco ?? v) : v;
  const r = (v: string | null | undefined) => v ? (flota.remolquePorEco.get(claveEco(v))?.eco ?? v) : v;
  return { ...d, unidadEco: u(d.unidadEco), remolque1: r(d.remolque1), remolque2: r(d.remolque2) };
}

export async function crearViaje(d: DatosViaje & { codigo: string }): Promise<Viaje> {
  const ctx = await requerirContexto('editar');
  if (!d.codigo?.trim()) throw new ErrorServicio('DATOS_INVALIDOS', 'El código del viaje es obligatorio.');
  const fila = verificar(
    await ctx.op.from(TABLAS.viajes).insert(aFila(await normalizarEcos(d))).select('*').single(),
    'Registrar viaje'
  ) as FilaViaje;
  await registrarCambio('viaje_creado',
    [`Alta del viaje ${fila.codigo} (${fila.estatus})`, `${fila.origen ?? '—'} → ${fila.destino ?? '—'}`,
      fila.no_empleado && `operador No. ${fila.no_empleado}`, fila.unidad_eco && `unidad ${fila.unidad_eco}`].filter(Boolean).join(' · '),
    { tabla: TABLAS.viajes, registroId: fila.id, datos: { ...fila } });
  invalidarCache(CACHE.operacion);
  return aViaje(fila);
}

/**
 * Finaliza los viajes abiertos del operador anteriores a `nuevo`. Solo los de id menor:
 * así, dos altas simultáneas no se cierran entre sí y el más reciente queda abierto.
 * Incluye "Detenido": la app también lo muestra como viaje actual.
 */
export async function finalizarViajesAnteriores(noEmpleado: string, nuevo: Pick<Viaje, 'id' | 'codigo'>): Promise<void> {
  const ctx = await requerirContexto('editar');
  const cambios = { estatus: 'Finalizado', fecha_llegada: new Date().toISOString() };
  const cerrados = verificar(
    await ctx.op.from(TABLAS.viajes).update(cambios)
      .in('no_empleado', variantesEmpleado(noEmpleado))
      .in('estatus', ['En curso', 'Activo', 'Detenido'])
      .lt('id', nuevo.id)
      .select('*'),
    'Finalizar viaje anterior'
  ) as FilaViaje[];
  for (const v of cerrados) {
    await registrarCambio('viaje_editado',
      `Viaje ${v.codigo} finalizado automáticamente al iniciar el viaje ${nuevo.codigo} · operador No. ${v.no_empleado}`,
      { tabla: TABLAS.viajes, registroId: v.id, datos: { codigo: v.codigo, ...cambios } });
  }
  invalidarCache(CACHE.operacion);
}

export async function actualizarViaje(codigo: string, d: DatosViaje): Promise<Viaje> {
  const ctx = await requerirContexto('editar');
  const data = verificar(
    await ctx.op.from(TABLAS.viajes).update(aFila(await normalizarEcos(d))).eq('codigo', codigo).select('*'),
    `Actualizar viaje ${codigo}`
  ) as FilaViaje[];
  if (!data.length) throw new ErrorServicio('NO_ENCONTRADO', `No existe el viaje ${codigo}.`);
  invalidarCache(CACHE.operacion);
  return aViaje(data[0]);
}
