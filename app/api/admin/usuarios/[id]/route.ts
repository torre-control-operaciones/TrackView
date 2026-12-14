import { ErrorServicio, cambiarEstatusUsuario, editarUsuario, guardarSecciones, type DatosUsuario } from '@/lib/services';
import { cuentaOcultaPara, guardiaAdmin, json, leerJson, mismoOrigen, responder } from '../../respuesta';

export const dynamic = 'force-dynamic';

const ID = /^[A-Za-z0-9_-]{1,64}$/;

/**
 * PATCH /api/admin/usuarios/{id}
 *   { accion: 'editar', nombre, usuario, email, rol, puedeEditar, password? }  datos, rol y contraseña
 *   { accion: 'estatus', activo }                                             dar de baja / reactivar
 *   { accion: 'secciones', modulos: string[] }                                acceso a paneles
 *
 * Requiere sesión (401) y puede_administrar = true o rol Desarrollador (403).
 * Las cuentas Desarrollador no existen para otros roles (404) y, además,
 * lib/services/admin.service.ts rechaza cualquier cambio sobre ellas (403).
 */
export async function PATCH(request: Request, ctx: { params: Promise<{ id: string }> }) {
  if (!mismoOrigen(request)) return json({ ok: false, error: 'Origen no permitido.' }, 403);
  const { id } = await ctx.params;
  if (!ID.test(id)) return json({ ok: false, error: 'Identificador no válido.' }, 400);
  const g = await guardiaAdmin();
  if ('rechazo' in g) return g.rechazo;
  if (await cuentaOcultaPara(g.sesion, id)) return json({ ok: false, error: 'Usuario no encontrado.' }, 404);

  return responder(async () => {
    const cuerpo = await leerJson(request);
    switch (cuerpo.accion) {
      case 'editar':
        return editarUsuario(id, cuerpo as unknown as DatosUsuario);
      case 'estatus':
        if (typeof cuerpo.activo !== 'boolean') throw new ErrorServicio('DATOS_INVALIDOS', 'Indica activo: true o false.');
        return cambiarEstatusUsuario(id, cuerpo.activo);
      case 'secciones':
        if (!Array.isArray(cuerpo.modulos)) throw new ErrorServicio('DATOS_INVALIDOS', 'Indica la lista de módulos.');
        return guardarSecciones(id, cuerpo.modulos as string[]);
      default:
        throw new ErrorServicio('DATOS_INVALIDOS', 'Acción no válida.');
    }
  }, true);
}
