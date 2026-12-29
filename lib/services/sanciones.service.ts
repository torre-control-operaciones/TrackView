import 'server-only';

import { formatoFecha } from '@/components/ficha-360/comunes';
import { diasEnLetra, fechaSancion, fechaTermino, type DatosSancion, type NuevaSancion } from '@/lib/reportes/plantillas';
import { claveEmpleado } from '@/lib/utils/claves';
import { fechaHoraCompletaOperacion } from '@/lib/utils/formato';
import { leerFecha, partesFecha } from '@/lib/utils/fechas';
import { formatearNombreOperador } from '@/lib/utils/nombres';
import { ErrorServicio } from './base';
import { buscarTipoIncidencia } from './catalogos.service';
import { requerirContexto } from './contexto';
import { crearIncidencia } from './incidencias.service';
import { cargarIndiceOperadores } from './operadores.service';

const TIPO_SANCION = 'Sanción laboral';

/**
 * Registra la sanción como incidencia cerrada de tipo "Sanción laboral" (de ahí la leen la tarjeta
 * de la Ficha 360 y el expediente PDF) y devuelve los datos del documento.
 */
export async function registrarSancion(d: NuevaSancion): Promise<DatosSancion> {
  await requerirContexto('editar');
  const operador = (await cargarIndiceOperadores()).porClave.get(claveEmpleado(d.noEmpleado));
  if (!operador) throw new ErrorServicio('NO_ENCONTRADO', 'El operador no existe.');
  const termino = fechaTermino(d.fechaInicio, d.dias);
  if (!termino) throw new ErrorServicio('DATOS_INVALIDOS', 'Revisa la fecha de inicio y los días de sanción.');

  const ahora = new Date();
  const p = partesFecha(ahora);
  const dos = (n: number) => String(n).padStart(2, '0');
  const incidencia = await crearIncidencia({
    noEmpleado: operador.noEmpleado,
    tipo: (await buscarTipoIncidencia(TIPO_SANCION))?.descripcion ?? TIPO_SANCION,
    fecha: `${p.anio}-${dos(p.mes)}-${dos(p.dia)}`,
    hora: `${p.hora}:${p.minuto}`,
    unidad: d.unidad,
    comentarios: [
      d.motivo, `Sanción de ${d.dias} ${d.dias === 1 ? 'día' : 'días'}: inicia ${formatoFecha(d.fechaInicio)}, termina ${formatoFecha(termino)}`,
      `Evaluación: ${formatoFecha(d.fechaEvaluacion)}`, `Puesto: ${d.puesto}`
    ].join(' · '),
    // Es un registro: no entra a Centro de control ni a seguimiento.
    estatus: 'cerrada'
  });

  const trabajador = formatearNombreOperador(operador.nombre) ?? 'Sin nombre';
  const ingreso = leerFecha(operador.fechaIngreso);
  return {
    folio: incidencia.folio ?? 'Sin folio',
    emitido: fechaHoraCompletaOperacion(ahora.toISOString()) ?? '',
    noEmpleado: operador.noEmpleado,
    trabajador,
    campos: [
      ['Nombre', trabajador],
      ['Unidad asignada', incidencia.unidad],
      ['Número de empleado', operador.noEmpleado],
      ['Fecha de ingreso', ingreso ? ingreso.fecha.toISOString().slice(0, 10).split('-').reverse().join('/') : operador.fechaIngreso],
      ['Puesto', d.puesto],
      ['Departamento', 'Transportación'],
      ['Fecha de evaluación', fechaSancion(d.fechaEvaluacion)],
      ['Fecha de inicio', fechaSancion(d.fechaInicio)],
      ['Fecha de término', fechaSancion(termino)],
      ['Número de días', diasEnLetra(d.dias)],
      ['Motivo', d.motivo]
    ]
  };
}
