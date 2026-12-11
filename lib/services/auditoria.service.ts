import 'server-only';

import { crearAdminOperacion } from '@/lib/supabase/operacion';
import type { FilaAuditoriaEvento } from '@/lib/types/operacion';
import type { EventoAuditoria } from '@/lib/types/dominio';
import { TABLAS, verificar } from './base';
import { requerirContexto } from './contexto';

export interface FiltrosAuditoria {
  tabla?: string;
  registroId?: string;
  usuarioId?: string;
  desde?: string;
  limite?: number;
}

/** Consulta de auditoría (solo administradores; además lo exige RLS). */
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

/**
 * Eventos que no nacen de un cambio en tablas (inicio de sesión, exportación).
 * Los cambios de datos se auditan solos mediante triggers.
 */
export async function registrarEventoAuditoria(
  accion: 'LOGIN' | 'EXPORT' | 'OTRO',
  descripcion: string,
  extra: { tabla?: string; registroId?: string; datos?: Record<string, unknown> } = {}
): Promise<void> {
  const ctx = await requerirContexto();
  // La tabla no admite INSERT por RLS: se escribe con service_role y el
  // usuario ya verificado por la sesión.
  verificar(
    await crearAdminOperacion().from(TABLAS.auditoria).insert({
      usuario_id: ctx.sesion.usuarioId,
      usuario_email: ctx.sesion.email,
      tabla: extra.tabla ?? 'app',
      registro_id: extra.registroId ?? null,
      accion,
      datos_nuevos: extra.datos ?? null,
      descripcion
    }),
    'Registrar auditoría'
  );
}
