import { ErrorServicio, analisisSeguimiento, medir, obtenerSesion } from '@/lib/services';
import { modulosPermitidos } from '@/lib/auth/modulos';

export const dynamic = 'force-dynamic';

/** GET /api/analisis/seguimiento -> estado global en vivo (pestaña Seguimiento de Análisis). */
export async function GET() {
  try {
    const sesion = await obtenerSesion();
    if (!sesion) return Response.json({ error: 'Inicia sesión para continuar.' }, { status: 401 });
    const puede = modulosPermitidos({ secciones: sesion.secciones, administrar: sesion.permisos.administrar })
      .some((m) => m.clave === 'analisis');
    if (!puede) return Response.json({ error: 'Tu perfil no tiene acceso al módulo Análisis.' }, { status: 403 });
    return Response.json(await medir('GET /api/analisis/seguimiento', analisisSeguimiento), { headers: { 'Cache-Control': 'no-store' } });
  } catch (e) {
    const codigo = e instanceof ErrorServicio ? e.codigo : 'BASE_DE_DATOS';
    const status = codigo === 'NO_AUTENTICADO' ? 401 : codigo === 'SIN_PERMISO' ? 403 : 500;
    if (status === 500) console.error('[analisis/seguimiento]', e);
    return Response.json({ error: status === 500 ? 'No se pudo actualizar.' : (e as Error).message }, { status });
  }
}
