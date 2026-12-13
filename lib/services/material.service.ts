import 'server-only';

import type { FilaMaterial } from '@/lib/types/operacion';
import type { PrestamoMaterial } from '@/lib/types/dominio';
import { claveEmpleado } from '@/lib/utils/claves';
import { ErrorServicio, TABLAS, col, leerTodo, verificar } from './base';
import { requerirContexto } from './contexto';
import { aMaterial } from './mapeos';
import { cargarIndiceOperadores, variantesEmpleado } from './operadores.service';
import { registrarEventoBitacora } from './bitacora.service';
import { CACHE, invalidarCache } from './cache';
import { registrarCambio } from './auditoria.service';

export async function listarMaterial(f: { noEmpleado?: string } = {}): Promise<PrestamoMaterial[]> {
  const ctx = await requerirContexto();
  const filas = await leerTodo<FilaMaterial>((a, b) => {
    let q = ctx.op.from(TABLAS.material).select('*');
    if (f.noEmpleado) q = q.in(col('NO. EMPLEADO'), variantesEmpleado(f.noEmpleado));
    return q.order('id', { ascending: false }).range(a, b);
  }, 'Leer MATERIAL');
  const hoy = new Date();
  return filas.map((x) => aMaterial(x, hoy));
}

export interface NuevoPrestamo {
  noEmpleado: string;
  material: string;
  fechaPrestamo: string;
  condicionesPrestamo?: string | null;
  comentarios?: string | null;
}

export async function registrarPrestamo(d: NuevoPrestamo): Promise<PrestamoMaterial> {
  const ctx = await requerirContexto('editar');
  if (!d.material?.trim()) throw new ErrorServicio('DATOS_INVALIDOS', 'Indica el material prestado.');
  const operador = (await cargarIndiceOperadores()).porClave.get(claveEmpleado(d.noEmpleado));
  if (!operador) throw new ErrorServicio('NO_ENCONTRADO', `No existe el operador ${d.noEmpleado}.`);

  const fila = {
    OPERADOR: operador.nombre,
    'NO. EMPLEADO': operador.noEmpleado,
    material: d.material.trim(),
    'FECHA DE PRESTAMO': d.fechaPrestamo,
    'CONDICIONES DEL PRESTAMO': d.condicionesPrestamo ?? null,
    ESTATUS: 'Por devolver',
    COMENTARIOS: d.comentarios ?? null,
    usuario_registra: ctx.sesion.nombre
  };
  const creado = verificar(
    await ctx.op.from(TABLAS.material).insert(fila).select('*').single(),
    'Registrar préstamo'
  ) as FilaMaterial;

  await registrarEventoBitacora({
    tipo: 'material', titulo: `Préstamo de ${fila.material}`, noEmpleado: operador.noEmpleado,
    detalle: d.condicionesPrestamo ? `Condiciones: ${d.condicionesPrestamo}` : null
  }, { silencioso: true });

  await registrarCambio('material_prestamo', `Préstamo de ${fila.material} a ${operador.nombre} (No. ${operador.noEmpleado})`, {
    tabla: TABLAS.material, registroId: creado.id, datos: { material: fila.material, no_empleado: operador.noEmpleado }
  });

  invalidarCache(CACHE.operacion);
  return aMaterial(creado);
}

export async function registrarDevolucion(
  id: string,
  d: { fechaEntrega: string; condicionesEntrega?: string | null; reposicion?: boolean }
): Promise<PrestamoMaterial> {
  const ctx = await requerirContexto('editar');
  const data = verificar(
    await ctx.op.from(TABLAS.material).update({
      'FECHA DE ENTREGA': d.fechaEntrega,
      'CONDICIONES DE LA ENTREGA': d.condicionesEntrega ?? null,
      ESTATUS: d.reposicion ? 'Reposicion' : 'Entregado'
    }).eq('id', id).select('*'),
    'Registrar devolución'
  ) as FilaMaterial[];
  if (!data.length) throw new ErrorServicio('NO_ENCONTRADO', 'El préstamo no existe.');
  const m = aMaterial(data[0]);

  await registrarEventoBitacora({
    tipo: 'material', titulo: `Devolución de ${m.material ?? 'material'}`,
    noEmpleado: m.noEmpleado, detalle: d.condicionesEntrega ?? null
  }, { silencioso: true });

  await registrarCambio('material_devolucion',
    `Devolución de ${m.material ?? 'material'}${m.operador ? ` de ${m.operador}` : ''}${m.noEmpleado ? ` (No. ${m.noEmpleado})` : ''}${d.reposicion ? ' · con reposición' : ''}`,
    { tabla: TABLAS.material, registroId: id, datos: { material: m.material, no_empleado: m.noEmpleado } });

  invalidarCache(CACHE.operacion);
  return m;
}
