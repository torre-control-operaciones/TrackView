import { ErrorServicio, exportarUnidadesCsv, obtenerSesion } from '@/lib/services';
import { puedeVerRuta } from '@/lib/auth/modulos';

export const dynamic = 'force-dynamic';

/** GET /api/unidades/exportar?eco=&estatus= -> CSV de UNIDADES con los filtros de la vista. */
export async function GET(request: Request) {
  const p = new URL(request.url).searchParams;
  try {
    const sesion = await obtenerSesion();
    if (sesion && !puedeVerRuta('/unidades', sesion.acceso)) {
      return Response.json({ error: 'Tu perfil no tiene acceso al módulo Unidades.' }, { status: 403 });
    }
    const { nombre, csv } = await exportarUnidadesCsv({
      eco: p.get('eco')?.slice(0, 40) ?? undefined,
      estatus: p.get('estatus')?.slice(0, 80) ?? undefined
    });
    return new Response(csv, {
      headers: {
        'Content-Type': 'text/csv; charset=utf-8',
        'Content-Disposition': `attachment; filename="${nombre}"`,
        'Cache-Control': 'no-store'
      }
    });
  } catch (e) {
    const codigo = e instanceof ErrorServicio ? e.codigo : 'BASE_DE_DATOS';
    const status = codigo === 'NO_AUTENTICADO' ? 401 : codigo === 'SIN_PERMISO' ? 403 : 500;
    if (status === 500) console.error('[unidades/exportar]', e);
    return Response.json({ error: status === 500 ? 'No se pudo exportar.' : (e as Error).message }, { status });
  }
}
