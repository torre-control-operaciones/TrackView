import 'server-only';

import type { EstatusViaje, FilaViaje } from '@/lib/types/operacion';
import type { Viaje } from '@/lib/types/dominio';
import { claveEco, normalizarNumeroEmpleado } from '@/lib/utils/claves';
import { ErrorServicio, TABLAS, sinIndefinidos, verificar } from './base';
import { requerirContexto } from './contexto';
import { cargarIndiceFlota } from './flota.service';
import { aViaje } from './mapeos';
import { variantesEmpleado } from './operadores.service';

export interface FiltrosViajes {
  noEmpleado?: string;
  unidadEco?: string;
  estatus?: EstatusViaje;
  limite?: number;
}

/** PGRST205 = tabla fuera del schema cache de PostgREST; 42P01 = relación inexistente. */
function tablaNoExiste(error: { code?: string } | null): boolean {
  return !!error && (error.code === 'PGRST205' || error.code === '42P01');
}

let avisado = false;
function avisarTablaFaltante() {
  if (avisado) return;
  avisado = true;
  console.warn(`[viajes] La tabla "${TABLAS.viajes}" no existe en supabaseOperacion; se omiten los viajes vinculados.`);
}

export async function listarViajes(f: FiltrosViajes = {}): Promise<Viaje[]> {
  const ctx = await requerirContexto();
  let q = ctx.op.from(TABLAS.viajes).select('*');
  if (f.noEmpleado) q = q.in('no_empleado', variantesEmpleado(f.noEmpleado));
  if (f.estatus) q = q.eq('estatus', f.estatus);
  const resultado = await q
    .order('fecha_salida', { ascending: false, nullsFirst: false })
    .limit(Math.min(f.limite ?? 200, 2000));
  // La tabla "viajes" aún no existe en supabaseOperacion: sin viajes, no es un error.
  if (tablaNoExiste(resultado.error)) {
    avisarTablaFaltante();
    return [];
  }
  const filas = verificar(resultado, 'Leer viajes') as FilaViaje[];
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
  const fila = verificar(
    await ctx.op.from(TABLAS.viajes).select('*').eq('codigo', codigo).maybeSingle(),
    `Leer viaje ${codigo}`
  ) as FilaViaje | null;
  return fila ? aViaje(fila) : null;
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
  return aViaje(fila);
}

export async function actualizarViaje(codigo: string, d: DatosViaje): Promise<Viaje> {
  const ctx = await requerirContexto('editar');
  const data = verificar(
    await ctx.op.from(TABLAS.viajes).update(aFila(await normalizarEcos(d))).eq('codigo', codigo).select('*'),
    `Actualizar viaje ${codigo}`
  ) as FilaViaje[];
  if (!data.length) throw new ErrorServicio('NO_ENCONTRADO', `No existe el viaje ${codigo}.`);
  return aViaje(data[0]);
}
