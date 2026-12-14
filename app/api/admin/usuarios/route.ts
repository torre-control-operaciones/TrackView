import { crearUsuario, listarUsuarios, type DatosUsuario } from '@/lib/services';
import { guardiaAdmin, json, leerJson, mismoOrigen, responder } from '../respuesta';

export const dynamic = 'force-dynamic';

/**
 * Requiere sesión (401) y puede_administrar = true o rol Desarrollador (403).
 *
 * GET  /api/admin/usuarios   Usuarios de "PERFILES". Si quien consulta no es
 *                            Desarrollador, las cuentas Desarrollador se
 *                            excluyen de la respuesta.
 * POST /api/admin/usuarios   Alta (Supabase Auth + "PERFILES"). Asignar el rol
 *                            Desarrollador sin serlo responde 403.
 */
export async function GET() {
  const g = await guardiaAdmin();
  if ('rechazo' in g) return g.rechazo;
  return responder(() => listarUsuarios());
}

export async function POST(request: Request) {
  if (!mismoOrigen(request)) return json({ ok: false, error: 'Origen no permitido.' }, 403);
  const g = await guardiaAdmin();
  if ('rechazo' in g) return g.rechazo;
  return responder(async () => crearUsuario((await leerJson(request)) as unknown as DatosUsuario), true);
}
