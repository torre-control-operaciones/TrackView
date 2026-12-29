import { ErrorServicio, medir, obtenerAlertas } from '@/lib/services';

export const dynamic = 'force-dynamic';

/** GET /api/alertas -> incidencias activas del panel global de Alertas (áreas del usuario). */
export async function GET() {
  try {
    return Response.json(await medir('GET /api/alertas', obtenerAlertas), { headers: { 'Cache-Control': 'no-store' } });
  } catch (e) {
    const codigo = e instanceof ErrorServicio ? e.codigo : 'BASE_DE_DATOS';
    const status = codigo === 'NO_AUTENTICADO' ? 401 : codigo === 'SIN_PERMISO' ? 403 : 500;
    if (status === 500) console.error('[alertas]', e);
    return Response.json({ error: status === 500 ? 'No se pudieron leer las alertas.' : (e as Error).message }, { status });
  }
}
