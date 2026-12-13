import 'server-only';

import type { IncidenciaCruzada } from '@/lib/types/dominio';
import { claveMes, leerFecha, nombreMes } from '@/lib/utils/fechas';
import { formatearNombreOperador } from '@/lib/utils/nombres';
import { categoriaEstatus } from '../unidades.service';
import { dictamenCosto, legible, responsabilidad, siniestroValido } from '../analisis.service';
import type { Alcance, Fuentes } from './asistente.service';

/**
 * Resumen analítico completo (texto plano, compacto) de ambos proyectos de
 * Supabase para el modelo de lenguaje. Se calcula en el servidor con cifras
 * exactas; el modelo solo redacta. Cada bloque falla de forma aislada.
 */

const ZONA = 'America/Mexico_City';
/** Límite total del contexto (≈ 7,000 tokens, dentro del límite gratuito de Groq) para no exceder la ventana del modelo. */
const MAX_CONTEXTO = 24_000;
const MAX_LISTA_MES = 70;

const nf = (n: number) => new Intl.NumberFormat('es-MX', { maximumFractionDigits: 1 }).format(n);
const pctDe = (a: number, b: number) => (b ? `${Math.round((a / b) * 1000) / 10}%` : '0%');
const limpio = (v: unknown, max = 60) => {
  const t = String(v ?? '').replace(/\s+/g, ' ').trim();
  return t ? (t.length > max ? `${t.slice(0, max)}…` : t) : '—';
};
const op = (v: string | null | undefined) => (v ? formatearNombreOperador(v) ?? limpio(v) : '—');

function contar<T>(xs: T[], clave: (x: T) => string | null | undefined, n = 12, minimo = 1): string {
  const m = new Map<string, number>();
  for (const x of xs) {
    const k = clave(x)?.trim();
    if (k) m.set(k, (m.get(k) ?? 0) + 1);
  }
  const top = [...m.entries()].filter(([, v]) => v >= minimo).sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0], 'es')).slice(0, n);
  if (!top.length) return minimo > 1 && m.size ? `ninguno con ${minimo} o más` : 'sin registros';
  return top.map(([k, v]) => `${k}: ${nf(v)}`).join(' | ');
}

const tipoDe = (i: IncidenciaCruzada) => (i.tipo ? legible(i.tipo) : 'Sin tipo');
const costoDe = (i: IncidenciaCruzada) => dictamenCosto(i.generoCosto);
const mesDe = (i: IncidenciaCruzada): string | null => {
  const f = leerFecha(i.fecha)?.fecha ?? (i.creadoEn ? new Date(i.creadoEn) : null);
  return f && !Number.isNaN(f.getTime()) ? claveMes(f) : null;
};

function fechaHoy(): string {
  return new Date().toLocaleString('es-MX', { timeZone: ZONA, dateStyle: 'full', timeStyle: 'short' });
}

/** Indicadores de un conjunto de incidencias (mes actual, mes anterior o histórico). */
function bloqueIndicadores(xs: IncidenciaCruzada[]): string[] {
  const abiertas = xs.filter((i) => i.estatus === 'abierta').length;
  const percances = xs.filter((i) => /percance/i.test(i.tipo ?? ''));
  return [
    `- Total: ${nf(xs.length)} · abiertas ${nf(abiertas)} · cerradas ${nf(xs.length - abiertas)}`,
    `- Por tipo (INCIDENCIA): ${contar(xs, tipoDe, 15)}`,
    `- GENERO COSTO (todas): ${contar(xs, costoDe)}`,
    `- Percances: ${nf(percances.length)} · con costo ${nf(percances.filter((i) => costoDe(i) === 'Con costo').length)} · sin costo ${nf(percances.filter((i) => costoDe(i) === 'Sin costo').length)} · otro/sin dato ${nf(percances.filter((i) => !['Con costo', 'Sin costo'].includes(costoDe(i))).length)}`,
    `- Tipo con costo: ${contar(xs.filter((i) => costoDe(i) === 'Con costo'), tipoDe)}`,
    `- Con número de siniestro: ${nf(xs.filter((i) => siniestroValido(i.noSiniestro)).length)}`,
    `- RESPONSABILIDAD: ${contar(xs, (i) => responsabilidad(i.responsabilidad))}`,
    `- Área de escalamiento: ${contar(xs, (i) => i.areaEscalamiento ?? 'Sin área', 8)}`,
    `- Operadores con 2+ incidencias: ${contar(xs, (i) => (i.operadorFicha?.nombre ?? i.operador) ? `${op(i.operadorFicha?.nombre ?? i.operador)}${i.noEmpleado ? ` (${i.noEmpleado})` : ''}` : null, 8, 2)}`,
    `- Unidades con 2+ incidencias: ${contar(xs, (i) => i.unidad, 8, 2)}`,
    `- Ubicaciones repetidas (2+): ${contar(xs, (i) => (i.ubicacion ? limpio(i.ubicacion, 50) : null), 6, 2)}`
  ];
}

function lineaDetalle(i: IncidenciaCruzada): string {
  return [
    i.folio ?? `ID ${i.id}`,
    limpio(i.fecha, 12),
    tipoDe(i),
    `${op(i.operadorFicha?.nombre ?? i.operador)}${i.noEmpleado ? ` (${i.noEmpleado})` : ''}`,
    i.unidad ? `Unidad ${i.unidad}` : 'Sin unidad',
    i.estatus,
    `Costo: ${costoDe(i)}`,
    `Siniestro: ${siniestroValido(i.noSiniestro) ? i.noSiniestro : 'no'}`,
    `Resp.: ${responsabilidad(i.responsabilidad)}`,
    `Área: ${i.areaEscalamiento ?? 'sin área'}`,
    i.ubicacion ? `Ubic.: ${limpio(i.ubicacion, 45)}` : null
  ].filter(Boolean).join(' | ');
}

async function seccionIncidencias(f: Fuentes): Promise<string[]> {
  const [todas, abiertas] = await Promise.all([f.todas(), f.abiertas()]);
  if (!todas) return ['## INCIDENCIAS', 'No disponible en este momento (error al leer Supabase).'];
  const ahora = new Date();
  const mesActual = claveMes(ahora);
  const mesAnterior = claveMes(new Date(Date.UTC(ahora.getUTCFullYear(), ahora.getUTCMonth() - 1, 15)));
  const delMes = todas.filter((i) => mesDe(i) === mesActual);
  const anterior = todas.filter((i) => mesDe(i) === mesAnterior);
  const meses = [...new Set(todas.map(mesDe).filter((m): m is string => !!m))].sort().slice(-12);

  const r = [
    `## INCIDENCIAS — MES ACTUAL (${nombreMes(mesActual)}, del día 1 a hoy)`,
    ...bloqueIndicadores(delMes),
    '',
    `### Listado de incidencias de ${nombreMes(mesActual)} (folio | fecha | tipo | operador | unidad | estatus | costo | siniestro | responsabilidad | área | ubicación)`,
    ...(delMes.length
      ? delMes
        .slice()
        .sort((a, b) => String(b.fecha ?? '').localeCompare(String(a.fecha ?? '')))
        .slice(0, MAX_LISTA_MES)
        .map((i) => `- ${lineaDetalle(i)}`)
      : ['- Sin incidencias registradas este mes.']),
    ...(delMes.length > MAX_LISTA_MES ? [`- …y ${nf(delMes.length - MAX_LISTA_MES)} más (no listadas).`] : []),
    '',
    `## INCIDENCIAS — MES ANTERIOR (${nombreMes(mesAnterior)})`,
    ...bloqueIndicadores(anterior),
    '',
    `## INCIDENCIAS — HISTÓRICO (${nf(todas.length)} registros leídos${todas.length >= 5000 ? ', límite de lectura' : ''})`,
    ...bloqueIndicadores(todas),
    `- Por mes (total / percances / con costo): ${meses.map((m) => {
      const xs = todas.filter((i) => mesDe(i) === m);
      return `${nombreMes(m)}: ${xs.length}/${xs.filter((i) => /percance/i.test(i.tipo ?? '')).length}/${xs.filter((i) => costoDe(i) === 'Con costo').length}`;
    }).join(' | ')}`
  ];

  if (abiertas) {
    const vencidos = abiertas.filter((i) => i.alerta?.tipo === 'vencido');
    const porVencer = abiertas.filter((i) => i.alerta?.tipo === 'por_vencer');
    const sinArea = abiertas.filter((i) => i.alerta?.tipo === 'critica_sin_area');
    r.push(
      '',
      '## SEGUIMIENTOS (folios abiertos y su SLA)',
      `- Abiertos: ${nf(abiertas.length)} · seguimientos vencidos ${nf(vencidos.length)} · por vencer ${nf(porVencer.length)} · críticos sin área ${nf(sinArea.length)}`,
      `- Vencidos por área: ${contar(vencidos, (i) => i.areaEscalamiento ?? 'Sin área', 8)}`,
      ...[...vencidos, ...porVencer].slice(0, 20).map((i) =>
        `- ${i.folio ?? i.id} | ${tipoDe(i)} | ${op(i.operadorFicha?.nombre ?? i.operador)} | Área: ${i.areaEscalamiento ?? 'sin área'} | ${i.alerta?.texto ?? i.estadoVisual}${i.ultimoSeguimientoTexto ? ` | Último seguimiento: ${limpio(i.ultimoSeguimientoTexto, 80)}` : ''}`)
    );
  }
  return r;
}

async function seccionFlota(f: Fuentes): Promise<string[]> {
  const [flota, ops] = await Promise.all([f.flota(), f.operadores()]);
  const r: string[] = [];
  if (flota) {
    const por = (k: string) => flota.unidades.filter((u) => categoriaEstatus(u.estatus) === k);
    const taller = por('mantenimiento');
    const fuera = por('fuera');
    r.push(
      '## UNIDADES (tractos) y REMOLQUES',
      `- Tractos: ${nf(flota.unidades.length)} · activos ${nf(por('activa').length)} · en taller ${nf(taller.length)} · fuera de servicio ${nf(fuera.length)}`,
      `- Estatus de tractos: ${contar(flota.unidades, (u) => u.estatus ?? 'Sin estatus', 8)}`,
      `- En taller: ${taller.slice(0, 40).map((u) => u.eco).join(', ') || 'ninguno'}`,
      `- Fuera de servicio: ${fuera.slice(0, 40).map((u) => u.eco).join(', ') || 'ninguno'}`,
      `- Remolques: ${nf(flota.remolques.length)} · estatus: ${contar(flota.remolques, (x) => x.estatus ?? 'Sin estatus', 6)} · tipos: ${contar(flota.remolques, (x) => x.tipo, 6)}`
    );
  } else r.push('## UNIDADES y REMOLQUES', 'No disponible en este momento.');
  if (ops) {
    r.push('', '## OPERADORES', `- Total: ${nf(ops.operadores.length)} · por estatus: ${contar(ops.operadores, (o) => o.estatus || 'Sin estatus', 6)}`);
  }
  return r;
}

async function seccionMaterial(f: Fuentes): Promise<string[]> {
  const m = await f.material();
  if (!m) return ['## MATERIAL (préstamos de equipo)', 'No disponible en este momento.'];
  const pend = m.filter((x) => x.estado === 'Por devolver' || x.estado === 'Vencido');
  return [
    '## MATERIAL (préstamos de equipo: manivelas, extintores, herramienta)',
    `- Registros: ${nf(m.length)} · por estado: ${contar(m, (x) => x.estado)}`,
    `- Material más prestado: ${contar(m, (x) => (x.material ? legible(x.material) : null), 8)}`,
    `- Pendientes de devolver (${nf(pend.length)}):`,
    ...pend.slice(0, 25).map((x) =>
      `- ${op(x.operador)}${x.noEmpleado ? ` (${x.noEmpleado})` : ''} | ${limpio(x.material, 40)} | prestado ${limpio(x.fechaPrestamo, 12)} | devolver ${limpio(x.fechaPrevistaDevolucion, 12)} | ${x.estado}`)
  ];
}

async function seccionTelemetria(f: Fuentes): Promise<string[]> {
  const t = await f.telemetria30();
  if (!t) return ['## TELEMETRÍA (Naanix / Mapp)', 'No disponible en este momento.'];
  const r = ['## TELEMETRÍA — ÚLTIMOS 30 DÍAS (Naanix / Mapp)'];
  const v = t.velocidad;
  if (v) {
    r.push(
      `- VELOCIDADES: ${nf(v.total)} eventos · excesos > 120 km/h: ${nf(v.criticos)} (${pctDe(v.criticos, v.total)}) · promedio ${v.promedio != null ? `${nf(v.promedio)} km/h` : '—'}`,
      v.maxima ? `- Velocidad máxima: ${Math.round(v.maxima.kmh)} km/h · ${op(v.maxima.operador)} · unidad ${v.maxima.unidad} · ${limpio(v.maxima.fecha, 20)} · ${limpio(v.maxima.sitio, 50)}` : '',
      `- Operadores con más excesos: ${v.topReincidencia.slice(0, 8).map((x) => `${op(x.operador)}: ${nf(x.valor)} eventos${x.extra != null ? ` (${nf(x.extra)} > 120)` : ''}`).join(' | ') || '—'}`,
      `- Tramos con más excesos > 120: ${v.topSitios.filter((s) => s.criticos > 0).slice(0, 6).map((s) => `${limpio(s.etiqueta, 50)}: ${s.criticos}`).join(' | ') || '—'}`
    );
  } else r.push('- VELOCIDADES: no disponible.');
  const e = t.estadias;
  if (e) {
    r.push(
      `- ESTADIAS: ${nf(e.registradas)} registradas · no autorizadas ${nf(e.noAutorizadas)} · en zona de riesgo ${nf(e.riesgo.total)} · duración promedio ${e.promedioMin != null ? `${nf(e.promedioMin)} min` : '—'}`,
      e.mayorEstadia ? `- Estadía más larga: ${nf(e.mayorEstadia.min)} min · ${op(e.mayorEstadia.operador)} · unidad ${e.mayorEstadia.unidad ?? '—'} · ${limpio(e.mayorEstadia.lugar, 50)}` : '',
      `- Operadores con más estadías: ${e.topReincidencia.slice(0, 6).map((x) => `${op(x.operador)}: ${nf(x.valor)}`).join(' | ') || '—'}`,
      `- Estados con más estadías: ${e.porEstado.slice(0, 5).map((x) => `${x.etiqueta}: ${x.valor}`).join(' | ') || '—'}`
    );
  } else r.push('- ESTADIAS: no disponible.');
  const c = t.camaras;
  if (c) {
    r.push(
      `- CAMARAS: visibilidad promedio ${c.general != null ? `${nf(c.general)}%` : '—'} (meta ${c.meta}%) · ${nf(c.cumplenMeta)} de ${nf(c.evaluaciones)} evaluados cumplen la meta · ${nf(c.semanasEvaluadas)} semanas evaluadas`,
      `- Menor visibilidad: ${c.top.slice(0, 8).map((x) => `${op(x.operador)}: ${nf(x.valor)}%`).join(' | ') || '—'}`
    );
  } else r.push('- CAMARAS: no disponible.');
  return r.filter(Boolean);
}

/**
 * Contexto completo para el system prompt del modelo. `expedientes` trae los
 * registros específicos de los folios, unidades u operadores mencionados.
 */
export async function construirContextoModelo(f: Fuentes, a: Alcance, expedientes: string | null): Promise<string> {
  const ahora = new Date();
  const bloques: Promise<string[]>[] = [
    Promise.resolve([
      '## FECHA Y HORA ACTUAL (México, America/Mexico_City)',
      `- Hoy es ${fechaHoy()}. Mes en curso: ${nombreMes(claveMes(ahora))}. "Este mes" = del día 1 de ${nombreMes(claveMes(ahora))} a hoy.`
    ])
  ];
  const sinAcceso = (m: string) => Promise.resolve([`## ${m}`, 'El perfil del usuario no tiene acceso a este módulo.']);
  bloques.push(a.incidencias ? seccionIncidencias(f) : sinAcceso('INCIDENCIAS y SEGUIMIENTOS'));
  bloques.push(a.unidades ? seccionFlota(f) : sinAcceso('UNIDADES, REMOLQUES y OPERADORES'));
  bloques.push(a.material ? seccionMaterial(f) : sinAcceso('MATERIAL'));
  bloques.push(a.analisis ? seccionTelemetria(f) : sinAcceso('TELEMETRÍA (VELOCIDADES, ESTADIAS, CAMARAS)'));

  const partes = (await Promise.all(bloques.map((p) => p.catch((e: unknown) => {
    console.error('[asistente/contexto] bloque no disponible:', e instanceof Error ? e.message : e);
    return ['(Bloque no disponible en este momento.)'];
  })))).map((b) => b.join('\n'));

  // Los registros específicos van primero: son lo que el usuario preguntó.
  if (expedientes) partes.splice(1, 0, `## REGISTROS ESPECÍFICOS DE LO QUE MENCIONA LA PREGUNTA\n${expedientes.replace(/\*\*/g, '')}`);

  let texto = partes.join('\n\n');
  if (texto.length > MAX_CONTEXTO) texto = `${texto.slice(0, MAX_CONTEXTO)}\n…(contexto recortado por longitud)`;
  return texto;
}
