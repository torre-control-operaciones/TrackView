/**
 * Historial de incidencias: fila de la tabla, filtros, orden, contadores y cierre.
 * Funciones puras compartidas por el servidor, la pantalla y la exportación a Excel.
 */
import { FECHA_INICIO_HISTORIAL } from '@/lib/config/operacion';
import { tipoConSituacion } from '@/lib/services/catalogos-reglas';
import { esCerrada } from '@/lib/services/reglas';
import { separarEstado } from '@/lib/reportes/plantillas';
import { normalizarBusqueda } from '@/lib/types/bitacoras';
import type { AvanceArea } from '@/lib/services/seguimientos.service';
import type { IncidenciaCruzada, Seguimiento, Viaje } from '@/lib/types/dominio';
import { claveEco } from './claves';
import { leerFecha, marcaIncidencia, partesFecha } from './fechas';
import { leerCoordenadas } from './geo-mexico';
import { formatearNombreOperador } from './nombres';

export const SIN_REGISTRO = 'Sin registro';

/** Excluyentes entre sí: su suma es el total. "Abierta" = todavía sin seguimiento ni avance del área. */
export const ESTADOS_HISTORIAL = ['Abierta', 'En seguimiento', 'Cerrada', 'Cancelada'] as const;
export type EstadoHistorial = (typeof ESTADOS_HISTORIAL)[number];

export interface IncidenciaHistorial {
  id: string;
  folio: string | null;
  /** Tipo tal como está registrado (filtro) y con su situación (tabla y Excel). */
  tipo: string | null;
  tipoCompleto: string | null;
  /** Fecha y hora del evento en hora de México; hora null = no se capturó. */
  dia: string;
  hora: string | null;
  tracto: string | null;
  remolques: string[];
  ubicacion: string | null;
  coordenadas: string | null;
  urlMapa: string | null;
  origen: string | null;
  destino: string | null;
  /** Área o función que reporta (catálogo) y nombre de la persona. */
  reporta: string | null;
  reportaNombre: string | null;
  comentarios: string | null;
  estado: EstadoHistorial;
  soloRegistro: boolean;
  cerradaEn: string | null;
  /** Solo en la ficha. */
  operador: string | null;
  creadoEn: string | null;
  viajeCodigo: string | null;
  prioridad: string;
  area: string | null;
  contesto: string | null;
  noSiniestro: string | null;
  ajustador: string | null;
  responsabilidad: string | null;
  generoCosto: string | null;
}

/** Ocurrió el 1 de diciembre de 2026 o después (FECHA capturada; sin ella, la fecha de alta). */
export function enHistorial(i: Pick<IncidenciaCruzada, 'fecha' | 'hora' | 'creadoEn'>): boolean {
  return (marcaIncidencia(i.fecha, i.hora, i.creadoEn) ?? -Infinity) >= Date.parse(FECHA_INICIO_HISTORIAL);
}

export function filaHistorial(i: IncidenciaCruzada, viaje: Viaje | null): IncidenciaHistorial {
  const p = partesFecha(new Date(marcaIncidencia(i.fecha, i.hora, i.creadoEn)!));
  const f = leerFecha(i.fecha);
  const conHora = !f || f.conHora || /^(\d{1,2}:\d{2}|0?\.\d+$)/.test(i.hora?.trim() ?? '');
  // Remolques de la incidencia y, si el viaje registra otros, también los del viaje.
  const remolques = new Map<string, string>();
  for (const eco of [i.remolque1Ficha?.eco ?? i.remolque1, i.remolque2Ficha?.eco ?? i.remolque2, viaje?.remolque1, viaje?.remolque2]) {
    if (eco && !remolques.has(claveEco(eco))) remolques.set(claveEco(eco), eco);
  }
  const punto = leerCoordenadas(i.coordenadas);
  const coordenadas = punto ? `${punto.lat}, ${punto.lng}` : i.coordenadas;
  return {
    id: i.id,
    folio: i.folio,
    tipo: i.tipo,
    tipoCompleto: tipoConSituacion(i) || null,
    dia: `${p.anio}-${String(p.mes).padStart(2, '0')}-${String(p.dia).padStart(2, '0')}`,
    hora: conHora ? `${p.hora}:${p.minuto}` : null,
    tracto: i.unidadFicha?.eco ?? i.unidad,
    remolques: [...remolques.values()],
    ubicacion: i.ubicacion,
    coordenadas,
    urlMapa: coordenadas && `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(coordenadas)}`,
    origen: viaje?.origen ?? null,
    destino: viaje?.destino ?? null,
    reporta: i.reporta,
    // Reporta el operador: es la misma persona ya registrada en la incidencia.
    reportaNombre: i.reportaNombre ?? (normalizarBusqueda(i.reporta) === 'OPERADOR' ? formatearNombreOperador(i.operadorFicha?.nombre ?? i.operador) : null),
    comentarios: i.comentarios,
    estado: i.estatus === 'cerrada' ? 'Cerrada' : i.estatus === 'cancelada' ? 'Cancelada'
      // En proceso / Resuelta (avance del área) también son seguimiento, aunque no haya notas.
      : i.ultimoSeguimientoFecha || i.estadoVisual !== 'Por atender' ? 'En seguimiento' : 'Abierta',
    soloRegistro: i.soloRegistro ?? false,
    cerradaEn: i.cerradaEn ?? null,
    operador: i.operadorFicha?.nombre ?? i.operador,
    creadoEn: i.creadoEn,
    viajeCodigo: i.viajeCodigo,
    prioridad: i.prioridad,
    area: i.areaEscalamiento,
    contesto: i.contesto,
    noSiniestro: i.noSiniestro,
    ajustador: i.ajustador,
    responsabilidad: i.responsabilidad,
    generoCosto: i.generoCosto
  };
}

/** "29/12/2026 06:58"; sin hora capturada, solo la fecha. */
export function fechaHoraHistorial(i: Pick<IncidenciaHistorial, 'dia' | 'hora'>): string {
  return [i.dia.split('-').reverse().join('/'), i.hora].filter(Boolean).join(' ');
}

/** Las 11 columnas, en el orden solicitado (tabla y Excel). */
export const COLUMNAS_HISTORIAL = [
  { clave: 'folio', titulo: 'Número de incidencia', valor: (i) => i.folio },
  { clave: 'tipo', titulo: 'Tipo de incidencia', valor: (i) => i.tipoCompleto },
  { clave: 'fecha', titulo: 'Fecha y hora', valor: fechaHoraHistorial },
  { clave: 'tracto', titulo: 'Tracto', valor: (i) => i.tracto },
  { clave: 'remolques', titulo: 'Remolques', valor: (i) => i.remolques.join(', ') || null },
  { clave: 'ubicacion', titulo: 'Ubicación', valor: (i) => i.ubicacion },
  { clave: 'coordenadas', titulo: 'Coordenadas', valor: (i) => i.coordenadas },
  { clave: 'origen', titulo: 'Origen', valor: (i) => i.origen },
  { clave: 'destino', titulo: 'Destino', valor: (i) => i.destino },
  { clave: 'reporta', titulo: 'Reportado por', valor: (i) => [i.reporta, i.reportaNombre].filter(Boolean).join(' · ') || null },
  { clave: 'comentarios', titulo: 'Comentarios', valor: (i) => i.comentarios }
] as const satisfies readonly { clave: string; titulo: string; valor: (i: IncidenciaHistorial) => string | null }[];
export type ColumnaHistorial = (typeof COLUMNAS_HISTORIAL)[number]['clave'];

export const FILTROS_VACIOS = {
  busqueda: '', desde: '', hasta: '', folio: '', tipo: '', tracto: '', remolque: '',
  ubicacion: '', origen: '', destino: '', reporta: '', reportaNombre: '', estado: ''
};
export type FiltrosHistorial = typeof FILTROS_VACIOS;

/** Todos los filtros se combinan (Y). Los de texto ignoran acentos, mayúsculas y guiones. */
export function filtrarHistorial(lista: IncidenciaHistorial[], f: FiltrosHistorial): IncidenciaHistorial[] {
  const textos = ([
    [f.busqueda, (i) => [...COLUMNAS_HISTORIAL.map((c) => c.valor(i)), i.operador, i.estado].join('|')],
    [f.folio, (i) => i.folio],
    [f.tracto, (i) => i.tracto],
    [f.remolque, (i) => i.remolques.join('|')],
    [f.ubicacion, (i) => i.ubicacion],
    [f.origen, (i) => i.origen],
    [f.destino, (i) => i.destino],
    [f.reportaNombre, (i) => i.reportaNombre]
  ] satisfies [string, (i: IncidenciaHistorial) => string | null][])
    .map(([q, valor]) => [normalizarBusqueda(q), valor] as const).filter(([q]) => q);
  return lista.filter((i) =>
    (!f.desde || i.dia >= f.desde) && (!f.hasta || i.dia <= f.hasta)
    && (!f.tipo || i.tipo === f.tipo) && (!f.reporta || i.reporta === f.reporta) && (!f.estado || i.estado === f.estado)
    && textos.every(([q, valor]) => normalizarBusqueda(valor(i)).includes(q)));
}

const comparador = new Intl.Collator('es', { numeric: true, sensitivity: 'base' });

/** Los vacíos quedan siempre al final; a igual valor, de la más reciente a la más antigua. */
export function ordenarHistorial(lista: IncidenciaHistorial[], clave: ColumnaHistorial, ascendente: boolean): IncidenciaHistorial[] {
  const momento = (i: IncidenciaHistorial) => `${i.dia} ${i.hora ?? ''}`;
  const valor = clave === 'fecha' ? momento : COLUMNAS_HISTORIAL.find((c) => c.clave === clave)!.valor;
  const comparar = (a: string, b: string) => clave === 'fecha' ? (a < b ? -1 : a > b ? 1 : 0) : comparador.compare(a, b);
  return [...lista].sort((a, b) => {
    const [x, y] = [valor(a), valor(b)];
    if (!x !== !y) return x ? -1 : 1;
    return (x && y ? comparar(x, y) * (ascendente ? 1 : -1) : 0)
      || (momento(b) > momento(a) ? 1 : momento(b) < momento(a) ? -1 : 0)
      || comparador.compare(b.folio ?? '', a.folio ?? '');
  });
}

export function contarHistorial(lista: IncidenciaHistorial[]): Record<EstadoHistorial, number> {
  const r = { Abierta: 0, 'En seguimiento': 0, Cerrada: 0, Cancelada: 0 };
  for (const i of lista) r[i.estado]++;
  return r;
}

/** Un renglón de la cronología: nota de SEGUIMIENTOS o cambio de estado del área (incidencia_avances). */
export interface EventoHistorial { id: string; origen: 'Seguimiento' | 'Cambio de estado'; fecha: string; persona: string | null; estado: string | null; detalle: string | null }

/** Seguimientos y avances juntos, del primero al último. */
export function cronologiaHistorial(
  seguimientos: Pick<Seguimiento, 'id' | 'fechaHora' | 'coordinador' | 'siguientePaso'>[],
  avances: Pick<AvanceArea, 'id' | 'area' | 'usuario_nombre' | 'estado_anterior' | 'estado_nuevo' | 'cambiado_en'>[]
): EventoHistorial[] {
  return [
    ...seguimientos.map((s) => ({ id: `s${s.id}`, origen: 'Seguimiento' as const, fecha: s.fechaHora, persona: s.coordinador, ...separarEstado(s.siguientePaso) })),
    ...avances.map((a) => ({
      id: `a${a.id}`, origen: 'Cambio de estado' as const, fecha: a.cambiado_en, persona: a.usuario_nombre, estado: a.estado_nuevo,
      detalle: [a.estado_anterior ? `${a.estado_anterior} → ${a.estado_nuevo}` : a.estado_nuevo, a.area && `área ${a.area}`].filter(Boolean).join(' · ')
    }))
  ].sort((a, b) => Date.parse(a.fecha) - Date.parse(b.fecha));
}

/** cerrada_en; en cierres anteriores a esa columna, la del último evento "Cerrada". null = no consta. */
export function fechaCierre({ estado, cerradaEn }: Pick<IncidenciaHistorial, 'estado' | 'cerradaEn'>, eventos: Pick<EventoHistorial, 'fecha' | 'estado'>[]): string | null {
  if (estado !== 'Cerrada') return null;
  return cerradaEn ?? eventos.findLast((e) => esCerrada(e.estado))?.fecha ?? null;
}
