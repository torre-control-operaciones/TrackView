import 'server-only';

import { crearAdminOperacion } from '@/lib/supabase/operacion';
import { normalizarPerfil } from '@/lib/auth/perfil';
import { esDesarrollador } from '@/lib/auth/modulos';
import type { FilaAuditoriaEvento } from '@/lib/types/operacion';
import type { EventoAuditoria } from '@/lib/types/dominio';
import type { TonoPildora } from '@/components/ficha-360/comunes';
import { TABLAS, leerTodo, verificar } from './base';
import { requerirContexto } from './contexto';
import {
  EVENTOS, camposCambiados, esEventoCambio, moduloDeTabla, resumenCambios, valorLegible,
  type EventoCambio, type ModuloAuditoria
} from './auditoria-formato';

export interface FiltrosAuditoria {
  tabla?: string;
  registroId?: string;
  usuarioId?: string;
  desde?: string;
  limite?: number;
}

/** Consulta cruda de auditoría (solo administradores; además lo exige RLS). */
export async function listarAuditoria(f: FiltrosAuditoria = {}): Promise<EventoAuditoria[]> {
  const ctx = await requerirContexto('administrar');
  let q = ctx.op.from(TABLAS.auditoria).select('*');
  if (f.tabla) q = q.eq('tabla', f.tabla);
  if (f.registroId) q = q.eq('registro_id', f.registroId);
  if (f.usuarioId) q = q.eq('usuario_id', f.usuarioId);
  if (f.desde) q = q.gte('fecha_hora', f.desde);
  return verificar(
    await q.order('fecha_hora', { ascending: false }).limit(Math.min(f.limite ?? 200, 2000)),
    'Leer auditoria_eventos'
  ) as FilaAuditoriaEvento[];
}

/* ───────────────────────── Registro ───────────────────────── */

export interface ExtraCambio {
  tabla?: string;
  registroId?: string | number | null;
  /** Datos de contexto (folio, ECO, usuario afectado...). Se guardan en datos_nuevos. */
  datos?: Record<string, unknown>;
  antes?: Record<string, unknown> | null;
  /** Id del usuario afectado (PERFILES): permite ocultar movimientos sobre cuentas protegidas. */
  afectadoId?: string | null;
}

/**
 * Registra un movimiento de la aplicación en auditoria_eventos con una
 * descripción legible. Se escribe con service_role (la tabla no admite INSERT
 * por RLS) y con el usuario ya verificado por la sesión. Nunca interrumpe la
 * operación principal: si falla, solo se informa en el log del servidor.
 */
export async function registrarCambio(evento: EventoCambio, descripcion: string, extra: ExtraCambio = {}): Promise<void> {
  try {
    const ctx = await requerirContexto();
    const { error } = await crearAdminOperacion().from(TABLAS.auditoria).insert({
      usuario_id: ctx.sesion.usuarioId === 'sistema' ? null : ctx.sesion.usuarioId,
      usuario_email: ctx.sesion.email,
      tabla: extra.tabla ?? 'app',
      registro_id: extra.registroId === null || extra.registroId === undefined ? null : String(extra.registroId),
      accion: EVENTOS[evento].sql,
      datos_anteriores: extra.antes ?? null,
      datos_nuevos: { evento, ...(extra.afectadoId ? { afectado_id: extra.afectadoId } : {}), ...(extra.datos ?? {}) },
      descripcion: descripcion.slice(0, 1000)
    });
    if (error) console.error('[auditoria] No se pudo registrar el movimiento:', evento, error.message);
  } catch (e) {
    console.error('[auditoria] No se pudo registrar el movimiento:', evento, e);
  }
}

/** Compatibilidad: eventos sin cambio de datos (exportación, etc.). */
export async function registrarEventoAuditoria(
  accion: 'LOGIN' | 'EXPORT' | 'OTRO',
  descripcion: string,
  extra: { tabla?: string; registroId?: string; datos?: Record<string, unknown> } = {}
): Promise<void> {
  await registrarCambio(accion === 'EXPORT' ? 'exportacion' : 'otro', descripcion, extra);
}

/* ───────────────────────── Lectura (Historial de cambios) ───────────────────────── */

export interface RegistroHistorial {
  id: string;
  /** ISO, para ordenar. */
  fechaHora: string;
  /** "dd/mm/aaaa · HH:mm:ss" en hora de México. */
  fechaTexto: string;
  usuarioNombre: string;
  usuarioCorto: string | null;
  modulo: ModuloAuditoria;
  accion: string;
  tono: TonoPildora;
  detalle: string;
}

const LIMITE_LECTURA = 3000;
/** Ventana en la que un registro explícito absorbe los registros automáticos del mismo movimiento. */
const VENTANA_ANTES_MS = 20_000;
const VENTANA_DESPUES_MS = 3_000;
/** Registros automáticos del mismo usuario y registro con esta separación forman un solo movimiento. */
const VENTANA_GRUPO_MS = 6_000;

function fechaTexto(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '—';
  const p = Object.fromEntries(new Intl.DateTimeFormat('en-CA', {
    timeZone: 'America/Mexico_City', year: 'numeric', month: '2-digit', day: '2-digit',
    hour: '2-digit', minute: '2-digit', second: '2-digit', hourCycle: 'h23'
  }).formatToParts(d).map((x) => [x.type, x.value]));
  return `${p.day}/${p.month}/${p.year} · ${p.hour}:${p.minute}:${p.second}`;
}

/** Agrupa tablas que cambian juntas en un mismo movimiento. */
function familia(tabla: string): string {
  return tabla === 'INCIDENCIAS' || tabla === 'SEGUIMIENTOS' ? 'incidencias' : tabla;
}

function str(v: unknown): string | null {
  if (v === null || v === undefined) return null;
  const s = String(v).trim();
  return s || null;
}

/** Incidencia a la que pertenece un registro automático de INCIDENCIAS o SEGUIMIENTOS. */
function incidenciaDe(f: FilaAuditoriaEvento): string | null {
  if (f.tabla === 'INCIDENCIAS') return f.registro_id;
  if (f.tabla === 'SEGUIMIENTOS') return str(f.datos_nuevos?.id_incidencia) ?? str(f.datos_anteriores?.id_incidencia);
  return null;
}

/** Evento de los registros explícitos anteriores a datos_nuevos.evento. */
function eventoHeredado(f: FilaAuditoriaEvento): EventoCambio | null {
  const evento = f.datos_nuevos?.evento;
  if (esEventoCambio(evento)) return evento;
  if (!f.descripcion) return null;
  const d = f.descripcion;
  if (f.accion === 'EXPORT') return 'exportacion';
  if (/^Alta de usuario/i.test(d)) return 'usuario_creado';
  if (/^Edición de usuario/i.test(d)) return 'usuario_editado';
  if (/^Baja de usuario/i.test(d)) return 'usuario_baja';
  if (/^Reactivación de usuario/i.test(d)) return 'usuario_reactivado';
  if (/^Acceso a paneles/i.test(d)) return 'permisos';
  return 'otro';
}

/** Descripción guardada; los registros anteriores de paneles se completan con la lista de paneles. */
function detalleExplicito(f: FilaAuditoriaEvento, evento: EventoCambio): string {
  const d = f.descripcion ?? 'Movimiento registrado';
  const secciones = f.datos_nuevos?.secciones;
  if (evento === 'permisos' && !esEventoCambio(f.datos_nuevos?.evento) && Array.isArray(secciones)) {
    return `${d} — paneles: ${secciones.map(String).join(', ') || 'ninguno'}`;
  }
  return d;
}

interface Contexto {
  folios: Map<string, { folio: string | null; tipo: string | null }>;
}

function etiquetaIncidencia(ctx: Contexto, id: string | null): string {
  const i = id ? ctx.folios.get(id) : undefined;
  if (!i) return 'incidencia';
  return [i.folio ? `incidencia ${i.folio}` : 'incidencia', i.tipo].filter(Boolean).join(' · ');
}

/** Interpreta un grupo de registros automáticos (triggers) como un solo movimiento legible. */
function interpretarAutomaticos(grupo: FilaAuditoriaEvento[], ctx: Contexto): { evento: EventoCambio; detalle: string } {
  const f = grupo[0];
  switch (familia(f.tabla)) {
    case 'incidencias': {
      const idInc = grupo.map(incidenciaDe).find(Boolean) ?? null;
      const inc = etiquetaIncidencia(ctx, idInc);
      const seguimiento = grupo.find((g) => g.tabla === 'SEGUIMIENTOS' && g.accion === 'INSERT');
      const alta = grupo.find((g) => g.tabla === 'INCIDENCIAS' && g.accion === 'INSERT');
      const cierre = grupo.find((g) => g.tabla === 'INCIDENCIAS' && g.accion === 'UPDATE' && g.datos_nuevos?.estatus === 'cerrada');
      if (alta) {
        const n = alta.datos_nuevos ?? {};
        const folio = str(n.folio);
        const partes = [folio ? `Alta de incidencia ${folio}` : 'Alta de incidencia', str(n.INCIDENCIA), str(n.OPERADOR) && `operador ${str(n.OPERADOR)}`, str(n.UNIDAD) && `unidad ${str(n.UNIDAD)}`];
        return { evento: 'incidencia_creada', detalle: partes.filter(Boolean).join(' · ') };
      }
      const paso = str(seguimiento?.datos_nuevos?.siguiente_paso);
      if (cierre) {
        return { evento: 'incidencia_cerrada', detalle: `Se cerró la ${inc}${paso ? ` — “${valorLegible(paso)}”` : ''}` };
      }
      if (seguimiento) {
        return { evento: 'seguimiento_registrado', detalle: `Seguimiento a la ${inc}${paso ? `: “${valorLegible(paso)}”` : ''}` };
      }
      const cambios = grupo
        .filter((g) => g.accion === 'UPDATE')
        .map((g) => resumenCambios(g.datos_anteriores, g.datos_nuevos))
        .filter(Boolean)
        .join('; ');
      if (f.accion === 'DELETE') return { evento: 'otro', detalle: `Se eliminó la ${inc}` };
      return { evento: 'incidencia_editada', detalle: `Edición de la ${inc}${cambios ? ` — ${cambios}` : ''}` };
    }
    case 'MATERIAL': {
      const n = f.datos_nuevos ?? {};
      const material = str(n.material) ?? 'material';
      const operador = str(n.OPERADOR);
      if (f.accion === 'INSERT') {
        return { evento: 'material_prestamo', detalle: `Préstamo de ${material}${operador ? ` a ${operador}` : ''}${str(n['NO. EMPLEADO']) ? ` (No. ${str(n['NO. EMPLEADO'])})` : ''}` };
      }
      if (n.ESTATUS === 'Entregado' || n.ESTATUS === 'Reposicion') {
        return { evento: 'material_devolucion', detalle: `Devolución de material registrada${n.ESTATUS === 'Reposicion' ? ' (reposición)' : ''}` };
      }
      return { evento: 'otro', detalle: `Préstamo de material actualizado — ${resumenCambios(f.datos_anteriores, f.datos_nuevos) || 'sin detalle'}` };
    }
    case 'OPERADORES': {
      const campos = camposCambiados(f.datos_anteriores, f.datos_nuevos);
      return { evento: 'operador_editado', detalle: `Datos del operador No. ${f.registro_id ?? '—'}${campos.length ? ` — ${campos.join(', ')}` : ''}` };
    }
    case 'entregas_turno': {
      const n = f.datos_nuevos ?? {};
      if (f.accion === 'INSERT') {
        return {
          evento: 'entrega_turno',
          detalle: `Turno ${valorLegible(n.turno_saliente)} → ${valorLegible(n.turno_entrante)} · ${valorLegible(n.abiertas)} abiertas, ${valorLegible(n.criticas)} críticas`
        };
      }
      if (n.estatus === 'Recibida') return { evento: 'recepcion_turno', detalle: `Recepción de la entrega de turno #${f.registro_id ?? '—'}` };
      return { evento: 'otro', detalle: `Entrega de turno #${f.registro_id ?? '—'} — ${resumenCambios(f.datos_anteriores, f.datos_nuevos)}` };
    }
    case 'viajes': {
      const n = f.datos_nuevos ?? {};
      const codigo = str(n.codigo) ?? str(f.datos_anteriores?.codigo) ?? '';
      if (f.accion === 'INSERT') return { evento: 'viaje_creado', detalle: `Alta del viaje ${codigo}`.trim() };
      return { evento: 'viaje_editado', detalle: `Edición del viaje ${codigo} — ${resumenCambios(f.datos_anteriores, f.datos_nuevos) || 'sin detalle'}`.replace('  ', ' ') };
    }
    default:
      return { evento: 'otro', detalle: resumenCambios(f.datos_anteriores, f.datos_nuevos) || 'Movimiento registrado' };
  }
}

async function leerFolios(ids: string[]): Promise<Contexto['folios']> {
  const folios: Contexto['folios'] = new Map();
  const unicos = [...new Set(ids)].filter((i) => /^[0-9a-f-]{8,64}$/i.test(i));
  const cliente = crearAdminOperacion();
  for (let i = 0; i < unicos.length; i += 150) {
    const { data, error } = await cliente.from(TABLAS.incidencias).select('id, folio, "INCIDENCIA"').in('id', unicos.slice(i, i + 150));
    if (error) { console.error('[auditoria] Folios:', error.message); break; }
    for (const r of (data ?? []) as { id: unknown; folio: unknown; INCIDENCIA: unknown }[]) {
      folios.set(String(r.id), { folio: str(r.folio), tipo: str(r.INCIDENCIA) });
    }
  }
  return folios;
}

/**
 * Historial de cambios para la pestaña de Administrar (solo lectura).
 *
 * - Combina los registros explícitos de la aplicación (con descripción) y los
 *   que generan los triggers de la base; los automáticos que pertenecen a un
 *   movimiento ya descrito se ocultan y el resto se agrupa por movimiento.
 * - Privacidad: si el usuario conectado no es Desarrollador, se excluye todo
 *   registro hecho por una cuenta Desarrollador o que la afecte.
 */
export async function listarHistorialCambios(): Promise<RegistroHistorial[]> {
  const ctx = await requerirContexto('administrar');
  const cliente = crearAdminOperacion();

  const [filas, perfilesR] = await Promise.all([
    leerTodo<FilaAuditoriaEvento>(
      (a, b) => cliente.from(TABLAS.auditoria).select('*').order('fecha_hora', { ascending: false }).order('id', { ascending: false }).range(a, b),
      'Leer historial de cambios', 1000, LIMITE_LECTURA
    ),
    cliente.from(TABLAS.perfiles).select('*').limit(5000)
  ]);
  const perfiles = (verificar(perfilesR, 'Leer usuarios') as Record<string, unknown>[] ?? []).map(normalizarPerfil);

  const porId = new Map(perfiles.map((p) => [p.id, p]));
  const porEmail = new Map(perfiles.filter((p) => p.email).map((p) => [String(p.email).toLowerCase(), p]));
  const autor = (f: FilaAuditoriaEvento) =>
    (f.usuario_id ? porId.get(f.usuario_id) : undefined) ?? (f.usuario_email ? porEmail.get(f.usuario_email.toLowerCase()) : undefined);

  // Privacidad: cuentas Desarrollador (por id, usuario y correo).
  const veDesarrolladores = esDesarrollador(ctx.sesion.rol);
  const devs = perfiles.filter((p) => esDesarrollador(p.rol));
  const marcasDev = devs.flatMap((p) => [p.id, p.usuario, p.email].filter((x): x is string => !!x && x.length >= 3).map((x) => x.toLowerCase()));
  const idsDev = new Set(devs.map((p) => p.id));
  const afectaDesarrollador = (f: FilaAuditoriaEvento) => {
    const a = autor(f);
    if (a && esDesarrollador(a.rol)) return true;
    if (f.usuario_id && idsDev.has(f.usuario_id)) return true;
    if (f.tabla === TABLAS.perfiles && f.registro_id && idsDev.has(f.registro_id)) return true;
    const afectado = str(f.datos_nuevos?.afectado_id);
    if (afectado && idsDev.has(afectado)) return true;
    if (!marcasDev.length) return false;
    const textoFila = `${f.descripcion ?? ''} ${JSON.stringify(f.datos_nuevos ?? {})} ${JSON.stringify(f.datos_anteriores ?? {})}`.toLowerCase();
    return marcasDev.some((m) => new RegExp(`(^|[^a-z0-9])${m.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}([^a-z0-9]|$)`).test(textoFila));
  };
  const visibles = veDesarrolladores ? filas : filas.filter((f) => !afectaDesarrollador(f));

  // Registros explícitos y automáticos.
  const explicitos = visibles.filter((f) => eventoHeredado(f));
  const automaticos = visibles.filter((f) => !eventoHeredado(f));
  const absorbido = (f: FilaAuditoriaEvento) => {
    const t = Date.parse(f.fecha_hora);
    return explicitos.some((e) => {
      if ((e.usuario_id ?? e.usuario_email) !== (f.usuario_id ?? f.usuario_email)) return false;
      if (familia(e.tabla) !== familia(f.tabla)) return false;
      const te = Date.parse(e.fecha_hora);
      return t >= te - VENTANA_ANTES_MS && t <= te + VENTANA_DESPUES_MS;
    });
  };
  const pendientes = automaticos.filter((f) => !absorbido(f));

  // Agrupa los automáticos restantes por usuario + registro + cercanía en el tiempo.
  const clave = (f: FilaAuditoriaEvento) =>
    `${f.usuario_id ?? f.usuario_email ?? ''}|${familia(f.tabla)}|${familia(f.tabla) === 'incidencias' ? incidenciaDe(f) : f.registro_id}`;
  const grupos: FilaAuditoriaEvento[][] = [];
  const abiertos = new Map<string, FilaAuditoriaEvento[]>();
  for (const f of pendientes) {
    const k = clave(f);
    const g = abiertos.get(k);
    if (g && Date.parse(g[g.length - 1].fecha_hora) - Date.parse(f.fecha_hora) <= VENTANA_GRUPO_MS) {
      g.push(f);
    } else {
      const nuevo = [f];
      grupos.push(nuevo);
      abiertos.set(k, nuevo);
    }
  }

  const folios = await leerFolios(grupos.flatMap((g) => g.map(incidenciaDe)).filter((x): x is string => !!x));
  const contexto: Contexto = { folios };

  const salida: RegistroHistorial[] = [];
  const persona = (f: FilaAuditoriaEvento) => {
    const a = autor(f);
    if (a) return { nombre: a.nombre || a.usuario || a.email || 'Usuario', corto: a.usuario ? a.usuario.toUpperCase() : null };
    if (!f.usuario_id && !f.usuario_email) return { nombre: 'Sistema', corto: null };
    return { nombre: f.usuario_email ?? 'Usuario desconocido', corto: null };
  };

  for (const f of explicitos) {
    const evento = eventoHeredado(f)!;
    const def = EVENTOS[evento];
    const p = persona(f);
    salida.push({
      id: String(f.id),
      fechaHora: f.fecha_hora,
      fechaTexto: fechaTexto(f.fecha_hora),
      usuarioNombre: p.nombre,
      usuarioCorto: p.corto,
      modulo: evento === 'otro' ? moduloDeTabla(f.tabla) : def.modulo,
      accion: def.accion,
      tono: def.tono,
      detalle: detalleExplicito(f, evento)
    });
  }
  for (const g of grupos) {
    const f = g[0];
    const { evento, detalle } = interpretarAutomaticos(g, contexto);
    const def = EVENTOS[evento];
    const p = persona(f);
    salida.push({
      id: g.map((x) => x.id).join('-'),
      fechaHora: f.fecha_hora,
      fechaTexto: fechaTexto(f.fecha_hora),
      usuarioNombre: p.nombre,
      usuarioCorto: p.corto,
      modulo: evento === 'otro' ? moduloDeTabla(f.tabla) : def.modulo,
      accion: f.accion === 'DELETE' ? 'Eliminación' : def.accion,
      tono: f.accion === 'DELETE' ? 'critico' : def.tono,
      detalle
    });
  }

  return salida.sort((a, b) =>
    Date.parse(b.fechaHora) - Date.parse(a.fechaHora) || Number(b.id.split('-')[0]) - Number(a.id.split('-')[0]));
}
