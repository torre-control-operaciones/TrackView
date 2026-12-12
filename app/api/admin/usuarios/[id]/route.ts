import { ErrorServicio, cambiarEstatusUsuario, editarUsuario, guardarSecciones, type DatosUsuario } from '@/lib/services';
import { json, leerJson, mismoOrigen, responder } from '../../respuesta';

export const dynamic = 'force-dynamic';

const ID = /^[A-Za-z0-9_-]{1,64}$/;

/**
 * PATCH /api/admin/usuarios/{id}
 *   { accion: 'editar', nombre, usuario, email, rol, puedeEditar, password? }  datos, rol y contraseña
 *   { accion: 'estatus', activo }                                             dar de baja / reactivar
 *   { accion: 'secciones', modulos: string[] }                                acceso a paneles
 *
 * Cualquier operación sobre una cuenta Desarrollador hecha por otro rol
 * responde 403 Forbidden (validado en lib/services/admin.service.ts).
 */
export async function PATCH(request: Request, ctx: { params: Promise<{ id: string }> }) {
  if (!mismoOrigen(request)) return json({ ok: false, error: 'Origen no permitido.' }, 403);
  const { id } = await ctx.params;
  if (!ID.test(id)) return json({ ok: false, error: 'Identificador no válido.' }, 400);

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
