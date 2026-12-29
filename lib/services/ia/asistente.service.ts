import 'server-only';

import type { IncidenciaCruzada, Operador, PrestamoMaterial, Remolque, Unidad } from '@/lib/types/dominio';
import type { FilaAnalisis } from '@/lib/types/flota';
import { leerFecha } from '@/lib/utils/fechas';
import { claveEco, claveEmpleado, firmaNombre } from '@/lib/utils/claves';
import { formatearNombreOperador } from '@/lib/utils/nombres';
import { modulosPermitidos } from '@/lib/auth/modulos';
import { interpretarPregunta, normalizar, type ConsultaAsistente } from '@/app/api/asistente-global/interprete';
import { ErrorServicio } from '../base';
import { requerirContexto, type Sesion } from '../contexto';
import { listarIncidencias, obtenerIncidencia, type DetalleIncidencia } from '../incidencias.service';
import { listarMaterial } from '../material.service';
import { listarEntregasTurno } from '../entregas-turno.service';
import { cargarIndiceFlota, leerTablaAnalisis, type IndiceFlota } from '../flota.service';
import { cargarIndiceOperadores, type IndiceOperadores } from '../operadores.service';
import { categoriaEstatus } from '../unidades.service';
import { tipoConSituacion } from '../catalogos-reglas';
import { resumirIncidencias } from '../reglas';
import { campo, estadiaNoAutorizada, fechaFlexible, minutosDuracion, numero, sinAcentos, siniestroValido } from '../analisis.service';
import { leerTelemetria, telemetriaDeOperador } from '../telemetria-operador.service';
import { calcularTelemetriaPatrones, detectarPatrones } from './patrones.service';
import { construirContextoModelo } from './contexto-modelo';
import { PROMPT_ASISTENTE, consultarModelo, modeloConfigurado, type MensajeModelo } from './modelo-ia';

/**
 * Asistente IA global. El motor analítico interno (Next.js + Supabase)
 * interpreta la pregunta en español (app/api/asistente-global/interprete.ts),
 * consulta en tiempo real supabaseOperacion y supabaseFlotaStorage (limitado a
 * los módulos que el perfil puede ver) y arma una respuesta con datos reales.
 * Con GEMINI_API_KEY (o GROQ_API_KEY), un modelo de lenguaje (./modelo-ia.ts) redacta esa
 * respuesta en lenguaje natural; sin token o si falla, se entrega la interna.
 */

export interface MensajeChat {
  rol: 'usuario' | 'asistente';
  texto: string;
}

export const MAX_MENSAJES = 12;
export const MAX_LARGO_MENSAJE = 2000;
const DIA = 86_400_000;
const UMBRAL_VELOCIDAD = 120;
const MAX_LISTA = 12;
const RE_RIESGO = /riesgo|insegur|no\s*segur|peligros|zona\s*roja/;

/* ───────── Formato ───────── */

const corto = (v: unknown, max = 90) => {
  const t = String(v ?? '').replace(/\s+/g, ' ').trim();
  return t ? (t.length > max ? `${t.slice(0, max)}…` : t) : null;
};
const nf = (n: number) => new Intl.NumberFormat('es-MX', { maximumFractionDigits: 1 }).format(n);
const plural = (n: number, uno: string, varios: string) => `${nf(n)} ${n === 1 ? uno : varios}`;

function fechaMx(v: unknown, conHora = true): string {
  const t = typeof v === 'number' ? v : leerFecha(v)?.fecha.getTime() ?? Date.parse(String(v ?? ''));
  if (!Number.isFinite(t)) return corto(v, 30) ?? '—';
  return new Date(t).toLocaleString('es-MX', {
    timeZone: 'America/Mexico_City', dateStyle: 'medium', ...(conHora ? { timeStyle: 'short' } : {})
  });
}

const nombreOperador = (v: string | null | undefined) => formatearNombreOperador(v ?? null) ?? corto(v, 60) ?? 'Sin operador';
const datos = (...partes: (string | null | undefined | false)[]) => partes.filter(Boolean).join(' · ');
const resto = (total: number, mostrados: number, donde: string) =>
  total > mostrados ? [`…y ${nf(total - mostrados)} más (consúltalos en ${donde}).`] : [];

function lineaIncidencia(i: IncidenciaCruzada): string {
  const op = i.operadorFicha?.nombre ?? i.operador;
  return `- ${datos(
    `**${i.folio ?? i.id}**`,
    corto(i.tipo, 50),
    op ? `${nombreOperador(op)}${i.noEmpleado ? ` (${i.noEmpleado})` : ''}` : null,
    i.unidad ? `Unidad ${i.unidad}` : null,
    i.areaEscalamiento ? `Área: ${i.areaEscalamiento}` : 'Sin área asignada',
    i.alerta?.texto ? `**${i.alerta.texto}**` : i.estadoVisual
  )}`;
}

/* ───────── Alcance por perfil ───────── */

export interface Alcance { incidencias: boolean; unidades: boolean; entregas: boolean; analisis: boolean; material: boolean }

function alcanceDe(s: Sesion): Alcance {
  const claves = new Set(modulosPermitidos(s.acceso).map((m) => m.clave));
  const alguno = (...k: string[]) => k.some((x) => claves.has(x));
  return {
    incidencias: alguno('centro-control', 'incidencias', 'bitacoras', 'entrega-turno', 'analisis'),
    unidades: alguno('unidades', 'centro-control', 'analisis'),
    entregas: alguno('entrega-turno', 'centro-control'),
    analisis: alguno('analisis'),
    material: alguno('ficha-360', 'centro-control', 'incidencias')
  };
}

const SIN_ACCESO = (modulo: string) => `Tu perfil no tiene acceso al módulo **${modulo}**, por eso no puedo mostrar esa información.`;

/* ───────── Fuentes (cada una falla de forma aislada) ───────── */

function seguro<T>(etiqueta: string, p: Promise<T>): Promise<T | null> {
  return p.catch((e: unknown) => {
    console.error(`[asistente] ${etiqueta} no disponible:`, e instanceof Error ? e.message : e);
    return null;
  });
}

/** Carga perezosa y memorizada por respuesta: cada fuente se consulta una sola vez. */
function crearFuentes() {
  const memo = new Map<string, Promise<unknown>>();
  const una = <T,>(k: string, f: () => Promise<T>) => {
    if (!memo.has(k)) memo.set(k, seguro(k, f()));
    return memo.get(k) as Promise<T | null>;
  };
  return {
    abiertas: () => una('INCIDENCIAS abiertas', () => listarIncidencias({ estatus: 'abierta', limite: 5000 })),
    recientes: () => una('INCIDENCIAS recientes', () => listarIncidencias({ estatus: 'todas', desde: new Date(Date.now() - 30 * DIA).toISOString(), limite: 5000 })),
    flota: () => una('UNIDADES/REMOLQUES', () => cargarIndiceFlota()),
    operadores: () => una('OPERADORES', () => cargarIndiceOperadores()),
    material: () => una('MATERIAL', () => listarMaterial()),
    entregas: () => una('entregas_turno', () => listarEntregasTurno(3)),
    telemetria: () => una('ESTADIAS/VELOCIDADES/CAMARAS', () => leerTelemetria()),
    velocidades: () => una('VELOCIDADES', () => leerTablaAnalisis('VELOCIDADES')),
    estadias: () => una('ESTADIAS', () => leerTablaAnalisis('ESTADIAS')),
    /** Histórico completo (hasta 5,000 folios) para el contexto del modelo. */
    todas: () => una('INCIDENCIAS histórico', () => listarIncidencias({ estatus: 'todas', limite: 5000 })),
    /** Rankings de VELOCIDADES / ESTADIAS / CAMARAS (30 días), los mismos de Análisis. */
    telemetria30: () => una('Telemetría 30 días', () => calcularTelemetriaPatrones())
  };
}
export type Fuentes = ReturnType<typeof crearFuentes>;

const NO_DISPONIBLE = (tabla: string) => `No pude leer **${tabla}** en este momento; intenta de nuevo en unos segundos.`;

/* ═════════════════════════ Seguimientos ═════════════════════════ */

async function seccionSeguimientos(f: Fuentes, c: ConsultaAsistente): Promise<string[]> {
  const abiertas = await f.abiertas();
  if (!abiertas) return [NO_DISPONIBLE('INCIDENCIAS')];
  const porMin = (a: IncidenciaCruzada, b: IncidenciaCruzada) => (a.alerta?.minutos ?? 0) - (b.alerta?.minutos ?? 0);
  const vencidos = abiertas.filter((i) => i.alerta?.tipo === 'vencido').sort(porMin);
  const porVencer = abiertas.filter((i) => i.alerta?.tipo === 'por_vencer').sort(porMin);
  const sinArea = abiertas.filter((i) => i.alerta?.tipo === 'critica_sin_area');
  const r: string[] = [];

  if (!c.filtros.soloPorVencer) {
    r.push(`**Seguimientos vencidos: ${nf(vencidos.length)}**`);
    if (vencidos.length) r.push(...vencidos.slice(0, MAX_LISTA).map(lineaIncidencia), ...resto(vencidos.length, MAX_LISTA, 'Centro de control'));
    else r.push('No hay seguimientos vencidos en este momento.');
  }
  if (!c.filtros.soloVencidos) {
    r.push('', `**Por vencer (60 min o menos): ${nf(porVencer.length)}**`);
    if (porVencer.length) r.push(...porVencer.slice(0, MAX_LISTA).map(lineaIncidencia), ...resto(porVencer.length, MAX_LISTA, 'Centro de control'));
    else r.push('Ningún seguimiento vence en la próxima hora.');
  }
  if (sinArea.length) {
    r.push('', `**Críticas sin área asignada: ${nf(sinArea.length)}**`, ...sinArea.slice(0, 6).map(lineaIncidencia));
  }
  r.push('', `Total de folios abiertos: **${nf(abiertas.length)}**.`);
  return r;
}

/* ═════════════════════════ Unidades y remolques ═════════════════════════ */

function lineaUnidad(u: Unidad, ops: IndiceOperadores | null): string {
  const op = u.operadorNoEmpleado ? ops?.porClave.get(claveEmpleado(u.operadorNoEmpleado)) : null;
  return `- ${datos(
    `**${u.eco}**`, u.estatus ?? 'Sin estatus', u.placas ? `Placas ${u.placas}` : 'Sin placas',
    u.proveedor ? `Proveedor: ${u.proveedor}` : null, corto([u.marca, u.modelo].filter(Boolean).join(' '), 40),
    op ? `Operador: ${nombreOperador(op.nombre)} (${op.noEmpleado})` : null
  )}`;
}

function lineaRemolque(r: Remolque): string {
  return `- ${datos(`**${r.eco}**`, r.estatus ?? 'Sin estatus', r.tipo, r.placas ? `Placas ${r.placas}` : 'Sin placas', r.proveedor ? `Proveedor: ${r.proveedor}` : null)}`;
}

async function seccionUnidades(f: Fuentes, c: ConsultaAsistente): Promise<string[]> {
  const [flota, ops] = await Promise.all([f.flota(), f.operadores()]);
  if (!flota) return [NO_DISPONIBLE('UNIDADES / REMOLQUES')];
  const r: string[] = [];
  const quiere = (cat: 'mantenimiento' | 'fuera') =>
    cat === 'mantenimiento' ? !c.filtros.soloFuera : !c.filtros.soloMantenimiento;

  if (!c.filtros.soloRemolques) {
    const { unidades } = flota;
    const cat = (k: string) => unidades.filter((u) => categoriaEstatus(u.estatus) === k);
    const mant = cat('mantenimiento'), fuera = cat('fuera');
    r.push(`**Tractos (UNIDADES):** ${nf(unidades.length)} en total · ${nf(cat('activa').length)} activos · ${nf(mant.length)} en mantenimiento/taller · ${nf(fuera.length)} fuera de servicio.`);
    if (quiere('mantenimiento')) {
      r.push('', `**En mantenimiento / taller: ${nf(mant.length)}**`);
      r.push(...(mant.length ? [...mant.slice(0, MAX_LISTA).map((u) => lineaUnidad(u, ops)), ...resto(mant.length, MAX_LISTA, 'Unidades')] : ['Ninguna unidad en mantenimiento.']));
    }
    if (quiere('fuera')) {
      r.push('', `**Fuera de servicio: ${nf(fuera.length)}**`);
      r.push(...(fuera.length ? [...fuera.slice(0, MAX_LISTA).map((u) => lineaUnidad(u, ops)), ...resto(fuera.length, MAX_LISTA, 'Unidades')] : ['Ninguna unidad fuera de servicio.']));
    }
  }

  if (!c.filtros.soloTractos) {
    const { remolques } = flota;
    const conEstatus = remolques.filter((x) => x.estatus);
    r.push('', `**Remolques (REMOLQUES):** ${nf(remolques.length)} en total.`);
    if (!conEstatus.length) {
      r.push('La tabla de remolques no tiene un estatus capturado, así que no puedo distinguir cuáles están en taller.');
    } else {
      const mant = remolques.filter((x) => categoriaEstatus(x.estatus) === 'mantenimiento');
      const fuera = remolques.filter((x) => categoriaEstatus(x.estatus) === 'fuera');
      const bloque = (titulo: string, xs: Remolque[]) => [
        `${titulo}: **${nf(xs.length)}**`,
        ...(xs.length ? [...xs.slice(0, MAX_LISTA).map(lineaRemolque), ...resto(xs.length, MAX_LISTA, 'Unidades')] : ['Ninguno.'])
      ];
      if (quiere('mantenimiento')) r.push(...bloque('En mantenimiento / taller', mant));
      if (quiere('fuera')) r.push(...bloque('Fuera de servicio', fuera));
    }
  }
  return r;
}

/* ═════════════════════════ Material ═════════════════════════ */

function lineaMaterial(m: PrestamoMaterial): string {
  return `- ${datos(
    `**${corto(m.material, 50) ?? 'Material'}**`,
    `${nombreOperador(m.operador)}${m.noEmpleado ? ` (${m.noEmpleado})` : ''}`,
    m.fechaPrestamo ? `Prestado: ${fechaMx(m.fechaPrestamo, false)}` : null,
    m.fechaPrevistaDevolucion ? `Devolver: ${fechaMx(m.fechaPrevistaDevolucion, false)}` : 'Sin fecha de devolución',
    m.condicionesPrestamo ? `Condiciones: ${corto(m.condicionesPrestamo, 60)}` : null,
    m.estado === 'Vencido' ? '**Vencido**' : null
  )}`;
}

async function seccionMaterial(f: Fuentes, filtro?: (m: PrestamoMaterial) => boolean): Promise<string[]> {
  const material = await f.material();
  if (!material) return [NO_DISPONIBLE('MATERIAL')];
  const lista = filtro ? material.filter(filtro) : material;
  const vencidos = lista.filter((m) => m.estado === 'Vencido');
  const porDevolver = lista.filter((m) => m.estado === 'Por devolver');
  const r = [`**Material por devolver: ${nf(porDevolver.length + vencidos.length)}** (${nf(vencidos.length)} vencidos).`];
  if (vencidos.length) r.push('', '**Vencidos (pasó la fecha prevista):**', ...vencidos.slice(0, MAX_LISTA).map(lineaMaterial), ...resto(vencidos.length, MAX_LISTA, 'Ficha 360'));
  if (porDevolver.length) r.push('', '**Por devolver:**', ...porDevolver.slice(0, MAX_LISTA).map(lineaMaterial), ...resto(porDevolver.length, MAX_LISTA, 'Ficha 360'));
  if (!vencidos.length && !porDevolver.length) r.push('No hay préstamos pendientes de devolución.');
  return r;
}

/* ═════════════════════════ Entregas de turno ═════════════════════════ */

async function seccionEntregas(f: Fuentes): Promise<string[]> {
  const entregas = await f.entregas();
  if (!entregas) return [NO_DISPONIBLE('entregas_turno')];
  const e = entregas[0];
  if (!e) return ['Todavía no hay entregas de turno registradas.'];
  const r = [
    `**Última entrega de turno:** ${fechaMx(e.entregado_en)} · Turno ${e.turno_saliente} → ${e.turno_entrante}`,
    `- Entrega: **${e.entrega_nombre ?? '—'}** · Recibe: **${e.recibe_nombre ?? 'pendiente'}** · Estatus: **${e.estatus}**`,
    `- Folios abiertos al entregar: **${nf(e.abiertas)}** (${nf(e.criticas)} críticos)`
  ];
  const areas = (e.pendientes_por_area ?? []).filter((a) => a.pendientes > 0);
  if (areas.length) {
    r.push('', '**Pendientes por área:**', ...areas.map((a) => `- ${a.area}: **${nf(a.pendientes)}**${a.folios?.length ? ` (${a.folios.slice(0, 6).join(', ')}${a.folios.length > 6 ? '…' : ''})` : ''}`));
  }
  if (e.observaciones?.trim()) r.push('', `**Observaciones:** ${corto(e.observaciones, 400)}`);
  if (entregas[1]) r.push('', `Entrega anterior: ${fechaMx(entregas[1].entregado_en)} (${entregas[1].estatus}).`);
  return r;
}

/* ═════════════════════════ Patrones y siniestros ═════════════════════════ */

async function seccionPatrones(): Promise<string[]> {
  const p = await seguro('patrones', detectarPatrones());
  if (!p) return [NO_DISPONIBLE('las fuentes del análisis de patrones')];
  const r = [`**Patrones y focos rojos (últimos 30 días):** ${p.resumen}`];
  const etiqueta = { alta: 'Foco rojo', media: 'Atención', baja: 'Observación' } as const;
  for (const h of p.hallazgos.slice(0, 8)) {
    r.push(`- **${h.titulo}** (${etiqueta[h.severidad]}): ${h.descripcion}${h.evidencia ? ` ${h.evidencia}.` : ''} Acción: ${h.recomendacion}`);
  }
  if (!p.hallazgos.length) r.push('No se detectaron patrones repetitivos en el período.');
  if (p.aviso) r.push('', p.aviso);
  r.push('', 'El detalle con gráficas y mapas está en **Análisis**.');
  return r;
}

async function seccionSiniestros(f: Fuentes): Promise<string[]> {
  const recientes = await f.recientes();
  if (!recientes) return [NO_DISPONIBLE('INCIDENCIAS')];
  const sin = recientes.filter((i) => siniestroValido(i.noSiniestro));
  const conCosto = sin.filter((i) => /^(si|con)/i.test(sinAcentos(String(i.generoCosto ?? '')).trim()));
  const r = [`**Siniestros (últimos 30 días): ${nf(sin.length)}** · ${nf(conCosto.length)} con costo.`];
  r.push(...sin.slice(0, MAX_LISTA).map((i) => `- ${datos(
    `**${i.folio ?? i.id}**`, `Siniestro ${i.noSiniestro}`, corto(i.tipo, 40), i.unidad ? `Unidad ${i.unidad}` : null,
    i.ajustador ? `Ajustador: ${corto(i.ajustador, 40)}` : null, i.responsabilidad ? `Responsabilidad: ${corto(i.responsabilidad, 30)}` : null,
    i.generoCosto ? `Costo: ${corto(i.generoCosto, 20)}` : null
  )}`), ...resto(sin.length, MAX_LISTA, 'Incidencias'));
  return r;
}

/* ═════════════════════════ Expedientes ═════════════════════════ */

interface TelemetriaResumen { excesos: number; maxKmh: number | null; estadias: number; noAutorizadas: number; enRiesgo: number; horas: number; camaras: number | null }

function lineasTelemetria(t: TelemetriaResumen | null): string[] {
  if (!t) return ['- Telemetría: no disponible en este momento.'];
  return [
    `- Excesos de velocidad > ${UMBRAL_VELOCIDAD} km/h (30 días): **${nf(t.excesos)}**${t.maxKmh !== null ? ` · máxima ${Math.round(t.maxKmh)} km/h` : ''}`,
    `- Estadías (30 días): **${nf(t.estadias)}** · ${nf(t.noAutorizadas)} no autorizadas · ${nf(t.enRiesgo)} en zona de riesgo${t.horas ? ` · ${nf(t.horas)} h acumuladas` : ''}`,
    ...(t.camaras !== null ? [`- Visibilidad de cámaras (últimas semanas): **${nf(t.camaras)} %** (meta 80 %)`] : [])
  ];
}

async function telemetriaDeOp(f: Fuentes, o: Operador, eco: string | null): Promise<TelemetriaResumen | null> {
  const lectura = await f.telemetria();
  if (!lectura) return null;
  const t = telemetriaDeOperador(lectura, { nombre: o.nombre, noEmpleado: o.noEmpleado, unidadEco: eco });
  const desde = Date.now() - 30 * DIA;
  const vel = t.velocidades.filter((v) => v.t >= desde && v.kmh !== null);
  const est = t.estadias.filter((e) => e.t >= desde);
  const cam = t.camaras.filter((x) => x.t >= Date.now() - 42 * DIA);
  return {
    excesos: vel.filter((v) => (v.kmh as number) > UMBRAL_VELOCIDAD).length,
    maxKmh: vel.length ? Math.max(...vel.map((v) => v.kmh as number)) : null,
    estadias: est.length,
    noAutorizadas: est.filter((e) => e.noAutorizada).length,
    enRiesgo: est.filter((e) => e.zonaRiesgo).length,
    horas: Math.round(est.reduce((s, e) => s + (e.minutos ?? 0), 0) / 6) / 10,
    camaras: cam.length ? cam.reduce((s, x) => s + x.pct, 0) / cam.length : null
  };
}

async function telemetriaDeUnidad(f: Fuentes, eco: string): Promise<TelemetriaResumen | null> {
  const [vel, est] = await Promise.all([f.velocidades(), f.estadias()]);
  if (!vel && !est) return null;
  const k = claveEco(eco);
  const desde = Date.now() - 30 * DIA;
  const deUnidad = (x: FilaAnalisis) => claveEco(String(campo(x, 'Unidad', 'unidad', 'unidad_eco', 'ECO', 'Eco', 'Economico', 'Vehiculo') ?? '').replace(/\(.*?\)/g, '')) === k;
  let excesos = 0, maxKmh: number | null = null, estadias = 0, noAut = 0, riesgo = 0, minutos = 0;
  for (const x of vel ?? []) {
    const t = fechaFlexible(campo(x, 'Fecha', 'fecha', 'Fecha Inicio', 'fecha_hora'));
    if (t === null || t < desde || !deUnidad(x)) continue;
    const v = numero(campo(x, 'Velocidad', 'velocidad_max', 'Velocidad maxima', 'Velocidad Máxima'));
    if (v === null || v <= 0) continue;
    maxKmh = maxKmh === null ? v : Math.max(maxKmh, v);
    if (v > UMBRAL_VELOCIDAD) excesos++;
  }
  for (const x of est ?? []) {
    const t = fechaFlexible(campo(x, 'Fecha Inicio', 'fecha_inicio', 'Fecha', 'fecha'));
    if (t === null || t < desde || !deUnidad(x)) continue;
    estadias++;
    const zona = sinAcentos(String(campo(x, 'Tipo de Zona', 'tipo_zona', 'Zona') ?? '')).toLowerCase();
    if (estadiaNoAutorizada(x) || /no[\s-]?autoriz/.test(zona)) noAut++;
    if (RE_RIESGO.test(zona)) riesgo++;
    minutos += numero(campo(x, 'Duracion (min)', 'duracion_min')) ?? minutosDuracion(campo(x, 'Duracion (h:mm)', 'Duracion')) ?? 0;
  }
  return { excesos, maxKmh, estadias, noAutorizadas: noAut, enRiesgo: riesgo, horas: Math.round(minutos / 6) / 10, camaras: null };
}

/** Busca un folio aceptando INC-42, INC-0042 o el id interno. */
async function buscarFolio(folio: string): Promise<DetalleIncidencia | null> {
  const n = folio.replace(/\D/g, '');
  const variantes = [...new Set([folio, `INC-${n}`, `INC-${n.padStart(4, '0')}`, `INC-${Number(n)}`, n])];
  for (const v of variantes) {
    const d = await seguro(`folio ${v}`, obtenerIncidencia(v));
    if (d) return d;
  }
  return null;
}

async function expedienteFolio(f: Fuentes, folio: string): Promise<string[]> {
  const d = await buscarFolio(folio);
  if (!d) return [`No encontré el folio **${folio}**. Verifica el número en el módulo Incidencias.`];
  const i = d.incidencia;
  const op = i.operadorFicha?.nombre ?? i.operador;
  const r = [
    `**Expediente ${i.folio ?? i.id}** · ${i.estadoVisual}${i.alerta?.texto ? ` · **${i.alerta.texto}**` : ''}`,
    `- Tipo: **${corto(tipoConSituacion(i), 100) ?? '—'}** · Prioridad: **${i.prioridad}** · Fecha: ${datos(i.fecha, i.hora) || '—'}`,
    `- Área asignada: **${i.areaEscalamiento ?? 'Sin asignar'}**${i.estadoOperativo ? ` · Estado operativo: ${i.estadoOperativo}` : ''}`,
    `- Operador: **${op ? nombreOperador(op) : '—'}**${i.noEmpleado ? ` (${i.noEmpleado})` : ''}`,
    `- Unidad: **${i.unidad ?? '—'}**${i.unidadFicha?.estatus ? ` (${i.unidadFicha.estatus})` : ''}${i.remolque1 ? ` · Remolque 1: ${i.remolque1}` : ''}${i.remolque2 ? ` · Remolque 2: ${i.remolque2}` : ''}`,
    `- Ubicación: ${corto(i.ubicacion, 120) ?? '—'}`
  ];
  if (i.reporta || i.contesto) r.push(`- ${datos(i.reporta ? `Reporta: ${corto(i.reporta, 40)}` : null, i.contesto ? `¿Operador contestó?: ${corto(i.contesto, 20)}` : null)}`);
  if (i.comentarios) r.push(`- Comentarios: ${corto(i.comentarios, 220)}`);

  const ultimo = [...d.seguimientos].sort((a, b) => Date.parse(b.fechaHora) - Date.parse(a.fechaHora))[0];
  r.push('', `**Seguimientos registrados: ${nf(d.seguimientos.length)}**`);
  if (ultimo) {
    r.push(`- Último: ${fechaMx(ultimo.fechaHora)}${ultimo.coordinador ? ` por ${nombreOperador(ultimo.coordinador)}` : ''}`);
    if (ultimo.siguientePaso) r.push(`- Siguiente paso: ${corto(ultimo.siguientePaso, 220)}`);
    if (ultimo.fechaLimite) r.push(`- Próximo seguimiento: ${fechaMx(ultimo.fechaLimite)}`);
  } else if (i.ultimoSeguimientoTexto) {
    r.push(`- Último: ${corto(i.ultimoSeguimientoTexto, 220)}`);
  } else r.push('- Sin seguimientos todavía.');

  if (siniestroValido(i.noSiniestro) || i.ajustador || i.responsabilidad) {
    r.push('', '**Siniestro / aseguradora:**',
      `- No. de siniestro: **${siniestroValido(i.noSiniestro) ?? '—'}** · Ajustador: ${corto(i.ajustador, 60) ?? '—'}`,
      `- Responsabilidad: ${corto(i.responsabilidad, 40) ?? '—'} · Generó costo: ${corto(i.generoCosto, 30) ?? '—'}`);
  }

  const tele = i.operadorFicha
    ? await telemetriaDeOp(f, i.operadorFicha, i.unidadFicha?.eco ?? i.unidad)
    : i.unidad ? await telemetriaDeUnidad(f, i.unidad) : null;
  if (i.operadorFicha || i.unidad) r.push('', `**Telemetría reciente ${i.operadorFicha ? 'del operador' : 'de la unidad'}:**`, ...lineasTelemetria(tele));
  return r;
}

function estadoLicencia(o: Operador): string | null {
  const l = leerFecha(o.vigenciaLicencia);
  if (!l) return o.vigenciaLicencia ? null : 'sin vigencia registrada';
  const dias = Math.floor((l.fecha.getTime() - Date.now()) / DIA);
  if (dias < 0) return `**vencida hace ${dias * -1} días**`;
  if (dias <= 30) return `**vence en ${dias} días**`;
  return null;
}

async function expedienteOperador(f: Fuentes, a: Alcance, o: Operador): Promise<string[]> {
  const flota = await f.flota();
  const unidad = flota?.unidadPorOperador.get(claveEmpleado(o.noEmpleado)) ?? null;
  const [incs, tele] = await Promise.all([
    a.incidencias ? seguro('INCIDENCIAS del operador', listarIncidencias({ estatus: 'todas', noEmpleado: o.noEmpleado, limite: 500 })) : null,
    telemetriaDeOp(f, o, unidad?.eco ?? null)
  ]);
  const licencia = estadoLicencia(o);
  const r = [
    `**${nombreOperador(o.nombre)}** · No. empleado ${o.noEmpleado} · Estatus: **${o.estatus || 'Sin estatus'}**`,
    `- Licencia: ${o.vigenciaLicencia ? `vigente al ${fechaMx(o.vigenciaLicencia, false)}` : '—'}${licencia ? ` (${licencia})` : ''}${o.antiguedad ? ` · Antigüedad: ${o.antiguedad}` : ''}`,
    `- Unidad asignada: ${unidad ? `**${unidad.eco}** (${unidad.estatus ?? 'sin estatus'}${unidad.placas ? `, placas ${unidad.placas}` : ''})` : 'ninguna'}`
  ];
  if (incs) {
    const abiertas = incs.filter((i) => i.estatus === 'abierta');
    const recientes = incs.filter((i) => i.creadoEn && Date.parse(i.creadoEn) >= Date.now() - 30 * DIA);
    const sin = incs.filter((i) => siniestroValido(i.noSiniestro));
    r.push('', `**Incidencias:** ${nf(incs.length)} en total · ${nf(recientes.length)} en 30 días · ${nf(abiertas.length)} abiertas · ${nf(sin.length)} con siniestro`);
    r.push(...(abiertas.length ? abiertas : incs).slice(0, 5).map(lineaIncidencia));
  } else if (!a.incidencias) r.push('', SIN_ACCESO('Incidencias'));
  if (a.material) {
    const k = claveEmpleado(o.noEmpleado);
    const material = (await f.material())?.filter((m) => claveEmpleado(m.noEmpleado) === k && (m.estado === 'Por devolver' || m.estado === 'Vencido'));
    if (material?.length) r.push('', `**Material por devolver: ${nf(material.length)}**`, ...material.slice(0, 6).map(lineaMaterial));
  }
  r.push('', '**Telemetría reciente:**', ...lineasTelemetria(tele), '', 'Expediente completo en **Ficha 360**.');
  return r;
}

async function expedienteUnidad(f: Fuentes, a: Alcance, u: Unidad, ops: IndiceOperadores | null): Promise<string[]> {
  const [incs, tele] = await Promise.all([
    a.incidencias ? seguro('INCIDENCIAS de la unidad', listarIncidencias({ estatus: 'todas', unidad: u.eco, limite: 1000 })) : null,
    telemetriaDeUnidad(f, u.eco)
  ]);
  const op = u.operadorNoEmpleado ? ops?.porClave.get(claveEmpleado(u.operadorNoEmpleado)) : null;
  const r = [
    `**Unidad ${u.eco}** · Estatus: **${u.estatus ?? 'Sin estatus'}**`,
    `- ${datos(u.placas ? `Placas ${u.placas}` : 'Sin placas', corto([u.marca, u.modelo].filter(Boolean).join(' '), 50), u.proveedor ? `Proveedor: ${u.proveedor}` : null, u.capacidad ? `Capacidad: ${u.capacidad}` : null)}`,
    `- Operador asignado: ${op ? `**${nombreOperador(op.nombre)}** (${op.noEmpleado})` : u.operadorNoEmpleado ? `No. ${u.operadorNoEmpleado}` : 'ninguno'}`
  ];
  if (incs) {
    const abiertas = incs.filter((i) => i.estatus === 'abierta');
    r.push('', `**Incidencias de la unidad:** ${nf(incs.length)} en total · ${nf(abiertas.length)} abiertas · ${nf(incs.filter((i) => siniestroValido(i.noSiniestro)).length)} con siniestro`);
    r.push(...(abiertas.length ? abiertas : incs).slice(0, 5).map(lineaIncidencia));
  }
  r.push('', '**Telemetría (30 días):**', ...lineasTelemetria(tele));
  return r;
}

async function expedienteRemolque(a: Alcance, x: Remolque): Promise<string[]> {
  const incs = a.incidencias ? await seguro('INCIDENCIAS del remolque', listarIncidencias({ estatus: 'todas', unidad: x.eco, limite: 1000 })) : null;
  const r = [
    `**Remolque ${x.eco}** · Estatus: **${x.estatus ?? 'Sin estatus'}**`,
    `- ${datos(x.tipo, x.placas ? `Placas ${x.placas}` : 'Sin placas', corto([x.marca, x.modelo].filter(Boolean).join(' '), 50), x.proveedor ? `Proveedor: ${x.proveedor}` : null)}`
  ];
  if (incs) {
    r.push('', `**Incidencias con este remolque:** ${nf(incs.length)} (${nf(incs.filter((i) => i.estatus === 'abierta').length)} abiertas)`);
    r.push(...incs.slice(0, 5).map(lineaIncidencia));
  }
  return r;
}

/** Operadores cuyo nombre coincide con las palabras de la pregunta (orden indistinto). */
function operadoresPorNombre(ops: IndiceOperadores, palabras: string[]): Operador[] {
  if (!palabras.length) return [];
  const claves = new Set(palabras.map((p) => normalizar(p)));
  let mejor = 0;
  const puntaje = ops.operadores.map((o) => {
    const partes = firmaNombre(o.nombre).toLowerCase().split(' ').filter((p) => p.length >= 3);
    const n = partes.filter((p) => claves.has(p)).length;
    if (n > mejor) mejor = n;
    return { o, n, partes: partes.length };
  });
  // Al menos dos palabras del nombre, o una si el nombre solo tiene esa palabra significativa.
  const minimo = Math.max(1, Math.min(2, palabras.length));
  if (mejor < minimo) return [];
  return puntaje.filter((x) => x.n === mejor).map((x) => x.o).slice(0, 6);
}

function resolverEmpleado(ops: IndiceOperadores, valor: string): Operador | null {
  const sinPrefijo = valor.replace(/^[a-z]{1,3}-?/i, '');
  for (const v of [valor, sinPrefijo]) {
    const o = ops.porClave.get(claveEmpleado(v));
    if (o) return o;
  }
  return null;
}

async function seccionExpedientes(f: Fuentes, a: Alcance, c: ConsultaAsistente): Promise<string[] | null> {
  const bloques: string[][] = [];
  const noEncontrados: string[] = [];

  for (const folio of c.folios.slice(0, 3)) {
    bloques.push(a.incidencias ? await expedienteFolio(f, folio) : [SIN_ACCESO('Incidencias')]);
  }

  const [ops, flota] = await Promise.all([f.operadores(), c.ecos.length ? f.flota() : Promise.resolve(null as IndiceFlota | null)]);
  for (const e of c.empleados.slice(0, 3)) {
    const o = ops ? resolverEmpleado(ops, e) : null;
    if (o) bloques.push(await expedienteOperador(f, a, o));
    else noEncontrados.push(`el empleado **${e}**`);
  }

  for (const e of c.ecos.slice(0, 3)) {
    const k = claveEco(e);
    const u = flota?.unidadPorEco.get(k);
    const x = flota?.remolquePorEco.get(k);
    if (u) bloques.push(a.unidades ? await expedienteUnidad(f, a, u, ops) : [SIN_ACCESO('Unidades')]);
    else if (x) bloques.push(a.unidades ? await expedienteRemolque(a, x) : [SIN_ACCESO('Unidades')]);
    else if (!c.folios.length && !c.empleados.length) noEncontrados.push(`la unidad o remolque **${e}**`);
  }

  // Búsqueda por nombre de operador (solo si no se identificó otra entidad).
  if (!bloques.length && ops && c.palabras.length) {
    const coincidencias = operadoresPorNombre(ops, c.palabras);
    if (coincidencias.length === 1) bloques.push(await expedienteOperador(f, a, coincidencias[0]));
    else if (coincidencias.length > 1) {
      bloques.push([
        `Encontré **${coincidencias.length} operadores** con ese nombre. ¿Cuál de ellos?`,
        ...coincidencias.map((o) => `- **${nombreOperador(o.nombre)}** · No. empleado ${o.noEmpleado} · ${o.estatus || 'Sin estatus'}`),
        '', 'Pregunta por su número de empleado, por ejemplo: "expediente del empleado ' + coincidencias[0].noEmpleado + '".'
      ]);
    }
  }

  if (noEncontrados.length) bloques.push([`No encontré ${noEncontrados.join(', ')} en los catálogos.`]);
  if (!bloques.length) return null;
  return bloques.flatMap((b, i) => (i ? ['', '———', '', ...b] : b));
}

/* ═════════════════════════ Ayuda / resumen ejecutivo ═════════════════════════ */

const EJEMPLOS = [
  '"¿Qué seguimientos están vencidos?"',
  '"Unidades en taller" o "remolques fuera de servicio"',
  '"Expediente del folio INC-1042"',
  '"Operador OP-01234" o el nombre del operador',
  '"Unidad T-441"',
  '"Material por devolver"',
  '"Última entrega de turno"',
  '"Focos rojos del mes"'
];

async function seccionResumen(f: Fuentes, a: Alcance): Promise<string[]> {
  const [abiertas, flota, material, entregas] = await Promise.all([
    a.incidencias ? f.abiertas() : null,
    a.unidades ? f.flota() : null,
    a.material ? f.material() : null,
    a.entregas ? f.entregas() : null
  ]);
  const r = [`**Estado de la operación en vivo** (${fechaMx(Date.now())})`];
  if (abiertas) {
    const s = resumirIncidencias(abiertas);
    r.push(`- Folios abiertos: **${nf(s.abiertas)}** · vencidos **${nf(s.vencidas)}** · por vencer **${nf(s.porVencer)}** · críticos **${nf(s.criticasAbiertas)}** (${nf(s.criticasSinArea)} sin área)`);
    const porArea = new Map<string, number>();
    for (const i of abiertas) porArea.set(i.areaEscalamiento ?? 'Sin asignar', (porArea.get(i.areaEscalamiento ?? 'Sin asignar') ?? 0) + 1);
    const areas = [...porArea.entries()].sort((x, y) => y[1] - x[1]).slice(0, 4);
    if (areas.length) r.push(`- Carga por área: ${areas.map(([k, v]) => `${k} (${nf(v)})`).join(', ')}`);
  }
  if (flota) {
    const cat = (k: string) => flota.unidades.filter((u) => categoriaEstatus(u.estatus) === k).length;
    r.push(`- Tractos: **${nf(flota.unidades.length)}** · activos ${nf(cat('activa'))} · en taller ${nf(cat('mantenimiento'))} · fuera de servicio ${nf(cat('fuera'))} · remolques ${nf(flota.remolques.length)}`);
  }
  if (material) {
    const pend = material.filter((m) => m.estado === 'Por devolver' || m.estado === 'Vencido');
    r.push(`- Material por devolver: **${nf(pend.length)}** (${nf(pend.filter((m) => m.estado === 'Vencido').length)} vencidos)`);
  }
  if (entregas?.[0]) r.push(`- Última entrega de turno: ${fechaMx(entregas[0].entregado_en)} · ${entregas[0].estatus}`);
  if (r.length === 1) r.push('- No pude leer las fuentes operativas en este momento.');
  r.push('', '**Puedes preguntarme, por ejemplo:**', ...EJEMPLOS.map((e) => `- ${e}`));
  return r;
}

/* ═════════════════════════ Orquestador ═════════════════════════ */

/** Mensajes previos (usuario y asistente) que se envían al modelo para entender repreguntas. */
const MAX_HISTORIAL_MODELO = 4;

export interface RespuestaAsistente {
  respuesta: string;
  /** 'ia': redactada por el modelo de lenguaje (Gemini / Groq). 'interno': motor de reglas local (respaldo). */
  motor: 'ia' | 'interno';
  modelo?: string;
  /** Motivo breve por el que no respondió el modelo (solo con motor 'interno'). */
  aviso?: string;
}

const tieneEntidades = (c: ConsultaAsistente) => c.folios.length > 0 || c.empleados.length > 0 || c.ecos.length > 0;

/**
 * Responde un turno de chat.
 *   - Con una llave de modelo configurada, el modelo es SIEMPRE el que redacta: el
 *     servidor calcula un resumen analítico completo de ambos proyectos de
 *     Supabase (más los registros de los folios / unidades / operadores
 *     mencionados), lo pasa en el system prompt junto con los últimos
 *     mensajes, y el modelo contesta exactamente lo que se preguntó.
 *   - El motor de reglas local solo responde si no hay llave o si la llamada
 *     al modelo falla (error HTTP, red o tiempo de espera).
 */
export async function responderAsistente(mensajes: MensajeChat[]): Promise<RespuestaAsistente> {
  const ctx = await requerirContexto();
  const usuario = mensajes.filter((m) => m.rol === 'usuario' && m.texto.trim());
  const ultima = usuario.at(-1);
  if (!ultima) throw new ErrorServicio('DATOS_INVALIDOS', 'Escribe una pregunta.');
  const pregunta = ultima.texto.trim().slice(0, MAX_LARGO_MENSAJE);
  const consulta = interpretarPregunta(pregunta);

  const f = crearFuentes();
  const fallos: string[] = [];
  if (modeloConfigurado()) {
    const a = alcanceDe(ctx.sesion);
    // Entidades de la pregunta; en repreguntas ("dame sus folios") se toman de la pregunta anterior.
    let entidades = consulta;
    const anterior = usuario.at(-2);
    if (!tieneEntidades(consulta) && anterior) {
      const previa = interpretarPregunta(anterior.texto.slice(0, MAX_LARGO_MENSAJE));
      if (tieneEntidades(previa)) entidades = previa;
    }
    const buscarExpedientes = tieneEntidades(entidades) || entidades.palabras.length >= 2;
    const expedientes = buscarExpedientes ? await seccionExpedientes(f, a, entidades).catch(() => null) : null;
    const datos = await construirContextoModelo(f, a, expedientes?.join('\n') ?? null);

    const historial = mensajes.slice(0, -1).filter((m) => m.texto.trim()).slice(-MAX_HISTORIAL_MODELO);
    const r = await consultarModelo([
      { role: 'system', content: `${PROMPT_ASISTENTE}\n\n# DATOS REALES DE SUPABASE (calculados en este momento)\n\n${datos}` },
      ...historial.map((m): MensajeModelo => ({ role: m.rol === 'usuario' ? 'user' : 'assistant', content: m.texto.slice(0, 1500) })),
      { role: 'user', content: pregunta }
    ], { maxTokens: 900, temperatura: 0.4, presupuestoMs: 38_000, intentoMs: 24_000, fallos });
    if (r) return { respuesta: r.texto, motor: 'ia', modelo: r.modelo };
    console.warn(`[asistente] El modelo de IA no respondió (${fallos.join('; ')}); se usa el motor de reglas local.`);
  } else fallos.push('sin llave de modelo configurada (GEMINI_API_KEY o GROQ_API_KEY)');

  return { respuesta: await responderConsulta(ctx.sesion, consulta, f), motor: 'interno', aviso: fallos.join('; ') || undefined };
}

export async function responderConsulta(sesion: Sesion, c: ConsultaAsistente, f: Fuentes = crearFuentes()): Promise<string> {
  const a = alcanceDe(sesion);
  const secciones: string[][] = [];
  const quiere = (i: ConsultaAsistente['intenciones'][number]) => c.intenciones.includes(i);

  // Expedientes (folio, empleado, ECO o nombre de operador).
  const tieneEntidad = c.folios.length > 0 || c.empleados.length > 0 || c.ecos.length > 0;
  // También se busca por nombre cuando la pregunta trae 2+ palabras que podrían ser un nombre
  // ("seguimientos de Juan Pérez"); sin coincidencia en OPERADORES no se agrega nada.
  if (tieneEntidad || !c.intenciones.length || c.intenciones.every((i) => i === 'expediente') || c.palabras.length >= 2) {
    const exp = await seccionExpedientes(f, a, c);
    if (exp) secciones.push(exp);
  }
  // Si hubo expediente de una entidad, no se repiten listados genéricos (seguimientos, material, siniestros).
  const conExpediente = secciones.length > 0;

  if (quiere('seguimientos') && !conExpediente) secciones.push(a.incidencias ? await seccionSeguimientos(f, c) : [SIN_ACCESO('Centro de control')]);
  if (quiere('unidades')) secciones.push(a.unidades ? await seccionUnidades(f, c) : [SIN_ACCESO('Unidades')]);
  if (quiere('material') && !conExpediente) secciones.push(a.material ? await seccionMaterial(f) : [SIN_ACCESO('Ficha 360')]);
  if (quiere('entregas')) secciones.push(a.entregas ? await seccionEntregas(f) : [SIN_ACCESO('Entrega de turno')]);
  if (quiere('siniestros') && !conExpediente && !quiere('patrones')) secciones.push(a.incidencias ? await seccionSiniestros(f) : [SIN_ACCESO('Incidencias')]);
  if (quiere('patrones')) secciones.push(a.analisis ? await seccionPatrones() : [SIN_ACCESO('Análisis')]);

  if (!secciones.length) {
    const intro = quiere('ayuda') || !c.palabras.length
      ? []
      : ['No identifiqué un folio, operador, unidad o tema específico en tu pregunta. Este es el panorama actual:', ''];
    secciones.push([...intro, ...(await seccionResumen(f, a))]);
  }
  return secciones.flatMap((s, i) => (i ? ['', ...s] : s)).join('\n').replace(/\n{3,}/g, '\n\n').trim();
}
