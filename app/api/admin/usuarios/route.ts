import { crearUsuario, listarUsuarios, type DatosUsuario } from '@/lib/services';
import { json, leerJson, mismoOrigen, responder } from '../respuesta';

export const dynamic = 'force-dynamic';

/**
 * GET  /api/admin/usuarios   Usuarios de "PERFILES". Si quien consulta no es
 *                            Desarrollador, las cuentas Desarrollador se
 *                            excluyen de la respuesta.
 * POST /api/admin/usuarios   Alta (Supabase Auth + "PERFILES"). Asignar el rol
 *                            Desarrollador sin serlo responde 403.
 */
export async function GET() {
  return responder(() => listarUsuarios());
}

export async function POST(request: Request) {
  if (!mismoOrigen(request)) return json({ ok: false, error: 'Origen no permitido.' }, 403);
  return responder(async () => crearUsuario((await leerJson(request)) as unknown as DatosUsuario), true);
}
