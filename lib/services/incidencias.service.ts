import 'server-only';

import type { FilaIncidencia, Prioridad } from '@/lib/types/operacion';
import type { EstadoVisualIncidencia, IncidenciaCruzada, Incidencia, Seguimiento } from '@/lib/types/dominio';
import { claveEco, claveEmpleado } from '@/lib/utils/claves';
import { ErrorServicio, TABLAS, leerTodo, col, verificar } from './base';
import { areaPermitida, puedeValidarCierre } from '@/lib/auth/areas';
import { obtenerSesion, requerirContexto, type Contexto } from './contexto';
import { cargarIndiceFlota } from './flota.service';
import { aFilaIncidencia, aIncidencia, type DatosIncidencia } from './mapeos';
import { cargarIndiceOperadores, variantesEmpleado } from './operadores.service';
import { alertaSeguimiento, estadoVisual, resumirIncidencias } from './reglas';
import { listarSeguimientos } from './seguimientos.service';
import { crearViaje, finalizarViajesAnteriores } from './viajes.service';
import { registrarEventoBitacora } from './bitacora.service';
import { registrarCambio } from './auditoria.service';
import { resumenCambios } from './auditoria-formato';
import { CACHE, invalidarCache, medir } from './cache';
import { buscarTipoIncidencia, calcularProximoSeguimiento, listarSituaciones, listarTiposIncidencia, minutosSeguimientoDe } from './catalogos.service';
import { esSinSeguimiento, minutosDeSituacion, tipoConSituacion } from './catalogos-reglas';
import { accionesArea, mismaArea, textoDuracion, tiemposArea } from './transferencia-reglas';
import { faltantesCierreAseguradora } from '@/components/centro-control/tipos';

/** Columnas sin las que el alta se guarda de todos modos, y el script que las crea. */
const COLUMNAS_OPCIONALES_ALTA = { transferida_en: 'reglas_transferencia.sql', reporta_nombre: 'reporta_nombre_y_cierre.sql' } as const;

/** Columna opcional que la base todavía no tiene (falta ejecutar su script). */
function columnaFaltante(e: { code?: string; message?: string } | null) {
  if (e?.code !== 'PGRST204' && e?.code !== '42703') return undefined;
  return (Object.keys(COLUMNAS_OPCIONALES_ALTA) as (keyof typeof COLUMNAS_OPCIONALES_ALTA)[]).find((c) => e.message?.includes(c));
}

const claveTipo = (v: unknown) =>
  String(v ?? '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').trim().toLowerCase();

/**
 * Índices del catálogo de tipos por clave (descripción y código):
 * - soloRegistro: tipos "sin tiempo de seguimiento (solo registro)".
 * - reglaArea: área destino y meta de respuesta del área (Reglas de transferencia).
 */
async function indiceTipos() {
  const tipos = await listarTiposIncidencia().catch(() => []);
  const soloRegistro = new Set<string>();
  const reglaArea = new Map<string, { area: string | null; meta: number | null }>();
  for (const t of tipos) {
    const claves = [claveTipo(t.descripcion), claveTipo(t.codigo)];
    if (esSinSeguimiento(t.tiempoSeguimientoMinutos)) claves.forEach((k) => soloRegistro.add(k));
    if (t.metaRespuestaAreaMinutos) {
      claves.forEach((k) => reglaArea.set(k, { area: t.areaTransferenciaAuto, meta: t.metaRespuestaAreaMinutos }));
    }
  }
  return { soloRegistro, reglaArea };
}

/**
 * Cruce central de la aplicación:
 *   INCIDENCIAS."NO. EMPLEADO" -> OPERADORES."NO. EMPLEADO"   (Operación)
 *   INCIDENCIAS."UNIDAD"       -> UNIDADES."ECO"              (Flota)
 *   INCIDENCIAS."REMOLQUE 1/2" -> REMOLQUES."ECO"             (Flota)
 */
export async function cruzarIncidencias(lista: Incidencia[], ahora = new Date()): Promise<IncidenciaCruzada[]> {
  const [ops, flota, tipos, situaciones, sesion] = await Promise.all([
    cargarIndiceOperadores(), cargarIndiceFlota(), indiceTipos(), listarSituaciones().catch(() => []), obtenerSesion()
  ]);
  return lista.map((base) => {
    const regla = tipos.reglaArea.get(claveTipo(base.tipo));
    // Sin supabase/tiempos_area.sql: meta actual de la regla, si el área es la suya (o la regla no fija una).
    const meta = regla && (!regla.area || mismaArea(regla.area, base.areaEscalamiento)) ? regla.meta : null;
    // La regla propia de la situación prevalece sobre un tipo "solo registro".
    const soloRegistro = tipos.soloRegistro.has(claveTipo(base.tipo)) && minutosDeSituacion(situaciones, base.situacion) === null;
    // Solo registro: evento informativo ya finalizado aunque la fila siga "abierta" (registros previos al cambio).
    const finalizar = soloRegistro && base.estatus === 'abierta' ? { estatus: 'cerrada' as const, proximoSeguimiento: null } : {};
    const i = { ...base, ...finalizar, soloRegistro, metaRespuestaAreaMin: base.metaRespuestaAreaMin === undefined ? meta : base.metaRespuestaAreaMin };
    const estado = estadoVisual(i);
    const deSuArea = !!sesion?.permisos.editar && !!i.transferidaEn && areaPermitida(i.areaEscalamiento, sesion.areasIncidencias);
    return {
      ...i,
      estadoVisual: estado,
      acciones: accionesArea(estado, deSuArea, deSuArea && puedeValidarCierre(sesion!, i.areaEscalamiento)),
      alerta: alertaSeguimiento(i, ahora),
      operadorFicha: ops.porClave.get(claveEmpleado(i.noEmpleado)) ?? null,
      unidadFicha: flota.unidadPorEco.get(claveEco(i.unidad)) ?? null,
      remolque1Ficha: flota.remolquePorEco.get(claveEco(i.remolque1)) ?? null,
      remolque2Ficha: flota.remolquePorEco.get(claveEco(i.remolque2)) ?? null
    };
  });
}

export interface FiltrosIncidencias {
  estatus?: Incidencia['estatus'] | 'todas';
  prioridad?: Prioridad;
  area?: string | 'sin_asignar';
  tipo?: string;
  noEmpleado?: string;
  unidad?: string;
  viajeCodigo?: string;
  /** Busca en folio, operador, NO. EMPLEADO, UNIDAD y tipo. */
  busqueda?: string;
  /** Rango sobre creado_en (ISO). */
  desde?: string;
  hasta?: string;
  limite?: number;
}

/** Columnas que lee aIncidencia (en lugar de `select('*')`). */
const COLUMNAS_LISTA = [
  'id', 'folio', 'OPERADOR', 'NO. EMPLEADO', 'FECHA', 'HORA', 'INCIDENCIA', 'UNIDAD', 'REMOLQUE 1', 'REMOLQUE 2',
  'UBICACION', 'COORDENADAS', '¿OP CONTESTO?', 'REPORTA', 'COMENTARIOS', 'NO. DE SINIESTRO', 'AJUSTADOR',
  'RESPONSABILIDAD', 'GENERO COSTO', 'estatus', 'area_escalamiento', 'prioridad', 'viaje_codigo',
  'proximo_seguimiento', 'ultimo_seguimiento_fecha', 'ultimo_seguimiento_texto', 'creado_en', 'creado_por'
] as const satisfies readonly (keyof FilaIncidencia)[];
const SELECT_LISTA = COLUMNAS_LISTA.map(col).join(',');
/** Con estado_operativo (estado "Cerrada" elegido en el panel SEGUIMIENTO). */
const SELECT_LISTA_ESTADO = `${SELECT_LISTA},estado_operativo`;
/** Con el cronómetro del área (supabase/reglas_transferencia.sql). */
const SELECT_LISTA_COMPLETA = `${SELECT_LISTA_ESTADO},transferida_en,atendida_area_en`;
/** Con la situación (supabase/situaciones_incidencia.sql). */
const SELECT_LISTA_SITUACION = `${SELECT_LISTA_COMPLETA},situacion`;
/** Con resolución y metas aplicadas (supabase/tiempos_area.sql). */
const SELECT_LISTA_TIEMPOS = `${SELECT_LISTA_SITUACION},resuelta_area_en,meta_respuesta_aplicada_min,meta_resolucion_aplicada_min`;
/** Con nombre de quien reporta y fecha de cierre (supabase/reporta_nombre_y_cierre.sql). */
const SELECT_LISTA_CIERRE = `${SELECT_LISTA_TIEMPOS},reporta_nombre,cerrada_en`;
type NivelSelect = 'cierre' | 'tiempos' | 'situacion' | 'completa' | 'estado' | 'base';
const SELECTS: Record<NivelSelect, string> = { cierre: SELECT_LISTA_CIERRE, tiempos: SELECT_LISTA_TIEMPOS, situacion: SELECT_LISTA_SITUACION, completa: SELECT_LISTA_COMPLETA, estado: SELECT_LISTA_ESTADO, base: SELECT_LISTA };

/**
 * Consulta base con filtros que PostgREST puede resolver en la base.
 * El estatus se compara sin importar mayúsculas; además, el estado operativo
 * "Cerrada" cuenta como cerrada (se descarta de las abiertas en memoria).
 */
function consultaIncidencias(ctx: Contexto, f: FiltrosIncidencias, nivel: NivelSelect) {
  const conEstado = nivel !== 'base';
  let q = ctx.op.from(TABLAS.incidencias).select(SELECTS[nivel]);
  if (f.estatus === 'abierta') q = q.ilike('estatus', 'abierta');
  else if (f.estatus === 'cancelada') q = q.ilike('estatus', 'cancelad*');
  else if (f.estatus === 'cerrada') {
    q = conEstado ? q.or('estatus.ilike.cerrad*,estatus.ilike.atendid*,estado_operativo.ilike.cerrad*') : q.or('estatus.ilike.cerrad*,estatus.ilike.atendid*');
  }
  if (f.prioridad) q = q.eq('prioridad', f.prioridad);
  if (f.area === 'sin_asignar') q = q.is('area_escalamiento', null);
  else if (f.area) q = q.eq('area_escalamiento', f.area);
  if (f.tipo) q = q.eq(col('INCIDENCIA'), f.tipo);
  if (f.viajeCodigo) q = q.eq('viaje_codigo', f.viajeCodigo);
  if (f.noEmpleado) {
    const v = variantesEmpleado(f.noEmpleado);
    if (v.length) q = q.in(col('NO. EMPLEADO'), v);
  }
  if (f.desde) q = q.gte('creado_en', f.desde);
  if (f.hasta) q = q.lte('creado_en', f.hasta);
  return q;
}

export async function listarIncidencias(filtros: FiltrosIncidencias = {}): Promise<IncidenciaCruzada[]> {
  return medir(`listarIncidencias ${filtros.estatus ?? 'todas'}`, () => leerIncidencias(filtros));
}

async function leerIncidencias(filtros: FiltrosIncidencias): Promise<IncidenciaCruzada[]> {
  const ctx = await requerirContexto();
  const limite = Math.min(Math.max(filtros.limite ?? 500, 1), 50_000);
  // Por páginas: la base entrega como máximo 1000 filas por petición.
  const leer = (nivel: NivelSelect) => leerTodo<FilaIncidencia>(
    (a, b) => consultaIncidencias(ctx, filtros, nivel)
      .order('creado_en', { ascending: false, nullsFirst: false })
      .order('id')
      .range(a, b)
      .returns<FilaIncidencia[]>(),
    'Leer INCIDENCIAS', 1000, limite
  );
  const sinColumna = (nivel: NivelSelect) => (e: unknown) => {
    if ((e as { detalle?: { code?: string } })?.detalle?.code !== '42703') throw e;
    return leer(nivel);
  };
  // reporta_nombre y cerrada_en: supabase/reporta_nombre_y_cierre.sql;
  // resuelta_area_en y metas aplicadas: supabase/tiempos_area.sql;
  // situacion: supabase/situaciones_incidencia.sql;
  // transferida_en / atendida_area_en: supabase/reglas_transferencia.sql;
  // estado_operativo: supabase/administrar_y_reglas_tiempo.sql.
  const filas = await leer('cierre').catch(sinColumna('tiempos')).catch(sinColumna('situacion')).catch(sinColumna('completa')).catch(sinColumna('estado')).catch(sinColumna('base'));

  let lista = await cruzarIncidencias(filas.map(aIncidencia));
  // Estatus normalizado (incluye estado operativo "Cerrada" y mayúsculas/minúsculas).
  if (filtros.estatus && filtros.estatus !== 'todas') lista = lista.filter((i) => i.estatus === filtros.estatus);

  // Filtros que dependen del cruce o de normalización (se aplican en memoria).
  if (filtros.unidad) {
    const k = claveEco(filtros.unidad);
    lista = lista.filter((i) => [i.unidad, i.remolque1, i.remolque2].some((e) => claveEco(e) === k));
  }
  const q = filtros.busqueda?.trim().toUpperCase();
  if (q) {
    lista = lista.filter((i) =>
      [i.folio, i.operador, i.noEmpleado, i.unidad, i.tipo, i.operadorFicha?.nombre]
        .some((v) => (v ?? '').toUpperCase().includes(q))
    );
  }

  // Orden operativo: vencidas -> por vencer -> críticas sin área -> resto.
  const peso = { vencido: 0, por_vencer: 1, critica_sin_area: 2, en_plazo: 3, solo_registro: 4 } as const;
  return lista.sort((a, b) =>
    (a.alerta ? peso[a.alerta.tipo] : 9) - (b.alerta ? peso[b.alerta.tipo] : 9)
  );
}

export async function resumenIncidencias(filtros: FiltrosIncidencias = {}) {
  return resumirIncidencias(await listarIncidencias({ ...filtros, limite: filtros.limite ?? 5000 }));
}

export interface DetalleIncidencia {
  incidencia: IncidenciaCruzada;
  seguimientos: Seguimiento[];
}

async function leerFila(ctx: Contexto, id: string): Promise<FilaIncidencia | null> {
  const r = await ctx.op.from(TABLAS.incidencias).select('*').eq('id', id).maybeSingle();
  if (r.error && r.error.code !== '22P02') verificar(r, `Leer incidencia ${id}`);
  if (r.data) return r.data as FilaIncidencia;
  // También se acepta el folio (INC-1042).
  const porFolio = verificar(
    await ctx.op.from(TABLAS.incidencias).select('*').eq('folio', id).maybeSingle(),
    `Leer incidencia ${id}`
  );
  return (porFolio as FilaIncidencia | null) ?? null;
}

/** Detalle por id o folio, con cruces y línea de seguimientos. */
export async function obtenerIncidencia(idOFolio: string): Promise<DetalleIncidencia | null> {
  const ctx = await requerirContexto();
  const fila = await leerFila(ctx, idOFolio);
  if (!fila) return null;
  const [incidencia] = await cruzarIncidencias([aIncidencia(fila)]);
  return { incidencia, seguimientos: await listarSeguimientos(incidencia.id) };
}

/** Normaliza ECO al valor del catálogo de flota cuando hay coincidencia. */
async function ecoCanonico(valor: string | null | undefined, tipo: 'unidad' | 'remolque') {
  if (valor === undefined) return undefined;
  if (!valor?.trim()) return null;
  const flota = await cargarIndiceFlota();
  const m = tipo === 'unidad' ? flota.unidadPorEco : flota.remolquePorEco;
  return m.get(claveEco(valor))?.eco ?? valor.trim();
}

export type NuevaIncidencia = DatosIncidencia & { tipo: string; noEmpleado: string };

/**
 * Alta de incidencia. El folio lo asigna el trigger de la base.
 * Completa OPERADOR desde OPERADORES, calcula el próximo seguimiento con la
 * regla de tiempo de la situación o, si no tiene, la del tipo
 * y registra el evento en la bitácora.
 *
 * Con `ruta` (origen y destino) abre además un viaje "En curso" y finaliza el
 * anterior del operador. Si el viaje falla, la incidencia ya quedó guardada:
 * se devuelve `aviso` en lugar de un error, para que no se registre dos veces.
 */
export async function crearIncidencia(
  datos: NuevaIncidencia, ruta?: { origen: string; destino: string } | null
): Promise<IncidenciaCruzada & { aviso?: string }> {
  const ctx = await requerirContexto('editar');
  if (!datos.tipo?.trim()) throw new ErrorServicio('DATOS_INVALIDOS', 'El tipo de incidencia es obligatorio.');
  if (!claveEmpleado(datos.noEmpleado)) throw new ErrorServicio('DATOS_INVALIDOS', 'El número de empleado es obligatorio.');

  const operador = (await cargarIndiceOperadores()).porClave.get(claveEmpleado(datos.noEmpleado));
  const tipoCatalogo = await buscarTipoIncidencia(datos.tipo);
  // Regla efectiva "Sin seguimiento (solo registro)": se registra ya finalizada (nunca Por atender / En seguimiento).
  const estatus = esSinSeguimiento(await minutosSeguimientoDe(datos.tipo, datos.situacion))
    ? 'cerrada' : datos.estatus ?? 'abierta';
  // Reglas de transferencia: el tipo se asigna solo a su área destino y arranca el cronómetro del área.
  const transferir = estatus === 'abierta' && !datos.areaEscalamiento?.trim()
    && !!tipoCatalogo?.transferenciaAutomatica && !!tipoCatalogo.areaTransferenciaAuto;
  const ahora = new Date().toISOString();
  const fila = aFilaIncidencia({
    ...datos,
    // Área capturada a mano o asignada por la regla: en ambos casos inicia el cronómetro del área.
    ...(transferir ? { areaEscalamiento: tipoCatalogo!.areaTransferenciaAuto } : {}),
    ...(transferir || (datos.areaEscalamiento?.trim() && estatus === 'abierta') ? { transferidaEn: ahora } : {}),
    noEmpleado: operador?.noEmpleado ?? datos.noEmpleado,
    operador: datos.operador ?? operador?.nombre ?? null,
    unidad: await ecoCanonico(datos.unidad, 'unidad'),
    remolque1: await ecoCanonico(datos.remolque1, 'remolque'),
    remolque2: await ecoCanonico(datos.remolque2, 'remolque'),
    estatus,
    prioridad: datos.prioridad ?? 'Media',
    // Hora límite automática: no se captura a mano.
    proximoSeguimiento: estatus === 'abierta' ? await calcularProximoSeguimiento(datos.tipo, datos.situacion) : null
  });

  let alta = await ctx.op.from(TABLAS.incidencias).insert(fila).select('*').single();
  let sinNombre = false;
  for (let falta = columnaFaltante(alta.error); falta && falta in fila; falta = columnaFaltante(alta.error)) {
    console.error(`[incidencias] Falta ejecutar supabase/${COLUMNAS_OPCIONALES_ALTA[falta]}: se registra sin ${falta}.`);
    if (falta === 'reporta_nombre') sinNombre = true;
    delete fila[falta];
    alta = await ctx.op.from(TABLAS.incidencias).insert(fila).select('*').single();
  }
  const creada = verificar(alta, 'Registrar incidencia') as FilaIncidencia;
  const [incidencia] = await cruzarIncidencias([aIncidencia(creada)]);
  const aviso = [
    sinNombre && 'no se guardó el nombre de quien reporta: falta ejecutar supabase/reporta_nombre_y_cierre.sql.',
    ruta && await iniciarViaje(ctx, incidencia, ruta)
  ].filter(Boolean).join(' Además, ') || undefined;

  await registrarEventoBitacora({
    tipo: 'incidencia',
    titulo: `${incidencia.folio ?? 'Incidencia'} · ${tipoConSituacion(incidencia) ?? ''}`.trim(),
    detalle: incidencia.comentarios,
    noEmpleado: incidencia.noEmpleado,
    unidadEco: incidencia.unidad,
    viajeCodigo: incidencia.viajeCodigo,
    incidenciaId: incidencia.id,
    ubicacion: incidencia.ubicacion,
    coordenadas: incidencia.coordenadas
  }, { silencioso: true });

  await registrarCambio('incidencia_creada',
    [`Alta de incidencia ${incidencia.folio ?? ''}`.trim(), tipoConSituacion(incidencia), incidencia.operador && `operador ${incidencia.operador}`,
      incidencia.unidad && `unidad ${incidencia.unidad}`,
      transferir && `transferida automáticamente al área ${incidencia.areaEscalamiento}`].filter(Boolean).join(' · '),
    {
      tabla: TABLAS.incidencias, registroId: incidencia.id,
      datos: { folio: incidencia.folio, tipo: incidencia.tipo, ...(incidencia.situacion ? { situacion: incidencia.situacion } : {}), ...(transferir ? { transferencia_automatica: incidencia.areaEscalamiento } : {}) }
    });

  invalidarCache(CACHE.operacion);
  return { ...incidencia, aviso };
}

/** Viaje nuevo de la incidencia (código V-#### = folio INC-####). Devuelve el aviso si algo falló. */
async function iniciarViaje(
  ctx: Contexto, i: IncidenciaCruzada, ruta: { origen: string; destino: string }
): Promise<string | undefined> {
  const codigo = `V-${(i.folio ?? i.id).replace(/^INC-/i, '')}`;
  // Primero el nuevo: si no se puede crear, el viaje vigente del operador queda intacto.
  let viaje;
  try {
    viaje = await crearViaje({
      codigo, ...ruta, noEmpleado: i.noEmpleado, unidadEco: i.unidad, remolque1: i.remolque1, remolque2: i.remolque2,
      fechaSalida: new Date().toISOString(), estatus: 'En curso'
    });
  } catch (e) {
    console.error('[incidencias] Crear viaje:', e);
    return 'no se pudo crear el viaje con el origen y destino; el viaje anterior no se modificó.';
  }
  const fallos: string[] = [];
  const enlace = await ctx.op.from(TABLAS.incidencias).update({ viaje_codigo: codigo }).eq('id', i.id);
  if (enlace.error) {
    console.error('[incidencias] Vincular viaje:', enlace.error.message);
    fallos.push(`no quedó ligada a su viaje nuevo ${codigo}`);
  } else i.viajeCodigo = codigo;
  try {
    await finalizarViajesAnteriores(i.noEmpleado ?? '', viaje);
  } catch (e) {
    console.error('[incidencias] Finalizar viaje anterior:', e);
    fallos.push(`no se pudo finalizar el viaje anterior del operador al iniciar el ${codigo}`);
  }
  return fallos.length ? `${fallos.join(' y ')}.` : undefined;
}

/** Edición parcial (área, prioridad, estatus, datos de aseguradora...). */
export async function actualizarIncidencia(id: string, cambios: DatosIncidencia): Promise<IncidenciaCruzada> {
  const ctx = await requerirContexto('editar');
  const fila = aFilaIncidencia({
    ...cambios,
    unidad: await ecoCanonico(cambios.unidad, 'unidad'),
    remolque1: await ecoCanonico(cambios.remolque1, 'remolque'),
    remolque2: await ecoCanonico(cambios.remolque2, 'remolque')
  });
  if (!Object.keys(fila).length) throw new ErrorServicio('DATOS_INVALIDOS', 'No hay cambios que guardar.');

  // Valores previos: describen el cambio en el Historial y deciden el cronómetro del área.
  const previa = (await ctx.op.from(TABLAS.incidencias).select('*').eq('id', id).maybeSingle()).data as Record<string, unknown> | null;
  const ahora = new Date().toISOString();
  const cronometro: Record<string, unknown> = {};
  if (previa && 'transferida_en' in previa) {
    const nuevaArea = cambios.areaEscalamiento?.trim();
    if (nuevaArea && !mismaArea(nuevaArea, previa.area_escalamiento as string | null)) {
      // Transferencia a otra área: el cronómetro vuelve a empezar.
      Object.assign(cronometro, { transferida_en: ahora, atendida_area_en: null });
    } else if (fila.estatus === 'cerrada' && previa.transferida_en && !previa.atendida_area_en) {
      // El cierre detiene el cronómetro del área.
      cronometro.atendida_area_en = ahora;
    }
  }
  const data = verificar(
    await ctx.op.from(TABLAS.incidencias).update({ ...fila, ...cronometro }).eq('id', id).select('*'),
    `Actualizar incidencia ${id}`
  ) as FilaIncidencia[];
  if (!data.length) throw new ErrorServicio('NO_ENCONTRADO', `No existe la incidencia ${id} o no tienes acceso.`);
  const [incidencia] = await cruzarIncidencias([aIncidencia(data[0])]);

  const cierra = fila.estatus === 'cerrada' && previa?.estatus !== 'cerrada';
  const antes = previa ? Object.fromEntries(Object.keys(fila).map((k) => [k, previa[k]])) : null;
  const resumen = resumenCambios(antes, fila as Record<string, unknown>);
  const nombre = [incidencia.folio ?? id, incidencia.tipo].filter(Boolean).join(' · ');
  await registrarCambio(cierra ? 'incidencia_cerrada' : 'incidencia_editada',
    cierra ? `Se cerró la incidencia ${nombre}` : `Edición de la incidencia ${nombre}${resumen ? ` — ${resumen}` : ''}`,
    { tabla: TABLAS.incidencias, registroId: id, antes, datos: { folio: incidencia.folio, ...fila } });
  invalidarCache(CACHE.operacion);
  return incidencia;
}

/**
 * Botón "Actualizar estado": pasa la incidencia de `desde` a `hacia` en un clic
 * (Por atender -> En proceso -> Resuelta -> Cerrada, o Resuelta -> En proceso al rechazar).
 * Solo guarda si nadie la cambió antes; el historial (incidencia_avances) lo escribe la base.
 */
export async function cambiarEstadoArea(id: string, desde: EstadoVisualIncidencia, hacia: EstadoVisualIncidencia): Promise<void> {
  const ctx = await requerirContexto('editar');
  const fila = await leerFila(ctx, id);
  if (!fila) throw new ErrorServicio('NO_ENCONTRADO', 'La incidencia no existe.');
  const [i] = await cruzarIncidencias([aIncidencia(fila)]);
  const YA_CAMBIO = `${i.folio ?? 'La incidencia'} ya fue actualizada por otra persona. Revisa su estado actual.`;
  if (i.estadoVisual !== desde) throw new ErrorServicio('DATOS_INVALIDOS', YA_CAMBIO);
  if (!i.acciones.includes(hacia)) throw new ErrorServicio('SIN_PERMISO', 'Tu perfil no puede hacer este cambio en esta incidencia.');

  // Nunca antes de la fecha previa (relojes de servidores distintos).
  const marca = (previa: string | null | undefined) => new Date(Math.max(Date.now(), Date.parse(previa ?? '') || 0)).toISOString();
  let cambios: Partial<FilaIncidencia>;
  if (hacia === 'Resuelta') cambios = { resuelta_area_en: marca(i.atendidaAreaEn) };
  else if (hacia === 'Cerrada') {
    const faltan = faltantesCierreAseguradora(i);
    if (faltan.length) throw new ErrorServicio('DATOS_INVALIDOS', `No se puede cerrar: completa ${faltan.join(', ')} en "Ver seguimiento".`);
    cambios = { estatus: 'cerrada', estado_operativo: 'Cerrada', proximo_seguimiento: null };
  } else cambios = desde === 'Resuelta' ? { resuelta_area_en: null } : { atendida_area_en: marca(i.transferidaEn) };

  let q = ctx.op.from(TABLAS.incidencias).update(cambios).eq('id', fila.id);
  for (const c of ['estatus', 'transferida_en', 'atendida_area_en', 'resuelta_area_en'] as const) {
    const v = fila[c] ?? null;
    q = v === null ? q.is(c, null) : q.eq(c, v);
  }
  const r = await q.select('*');
  if (r.error && /resuelta_area_en/.test(r.error.message)) {
    throw new ErrorServicio('DATOS_INVALIDOS', 'Falta ejecutar supabase/tiempos_area.sql en la base de Operación.');
  }
  const guardadas = verificar(r, 'Actualizar estado') as FilaIncidencia[];
  if (!guardadas.length) throw new ErrorServicio('DATOS_INVALIDOS', YA_CAMBIO);

  const t = tiemposArea(aIncidencia(guardadas[0]));
  const rechazo = desde === 'Resuelta' && hacia === 'En proceso';
  const tiempo = rechazo ? null : hacia === 'En proceso' ? t?.respuesta : t?.resolucion;
  await registrarCambio(hacia === 'Cerrada' ? 'incidencia_cerrada' : 'incidencia_editada',
    `${rechazo ? 'Se rechazó la resolución de' : 'Avance de'} la incidencia ${[i.folio ?? id, i.tipo].filter(Boolean).join(' · ')} — ${desde} → ${hacia} · área ${i.areaEscalamiento}${
      tiempo ? ` · ${hacia === 'En proceso' ? 'respuesta' : 'resolución'} en ${textoDuracion(tiempo.minutos)}` : ''}`,
    { tabla: TABLAS.incidencias, registroId: i.id, antes: { estado: desde }, datos: { folio: i.folio, estado: hacia, area: i.areaEscalamiento } });
  invalidarCache(CACHE.operacion);
}

export interface DatosCierre {
  responsabilidad?: string | null;
  generoCosto?: string | null;
  noSiniestro?: string | null;
  ajustador?: string | null;
  comentarios?: string | null;
}

export async function cerrarIncidencia(id: string, datos: DatosCierre = {}): Promise<IncidenciaCruzada> {
  return actualizarIncidencia(id, { ...datos, estatus: 'cerrada', proximoSeguimiento: null });
}
