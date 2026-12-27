import { revalidatePath } from 'next/cache';
import { ErrorServicio, subirDocumentoUnidad, subirFotoUnidad, type TipoDocumento } from '@/lib/services';

export const dynamic = 'force-dynamic';

const TIPOS: TipoDocumento[] = ['poliza', 'tp', 'documentos'];

/** Rechaza peticiones de otro origen (los route handlers no tienen la verificación CSRF de las Server Actions). */
function mismoOrigen(request: Request): boolean {
  const origen = request.headers.get('origin');
  if (!origen) return false;
  const host = request.headers.get('x-forwarded-host') ?? request.headers.get('host');
  try {
    return new URL(origen).host === host;
  } catch {
    return false;
  }
}

/**
 * POST multipart a /api/unidades/{eco}/archivos
 *   clase=foto       archivo, descripcion?   -> bucket de fotos + fotos_galeria
 *   clase=documento  archivo, tipo           -> bucket de documentos + POLIZA / T.P / URL DOCUMENTOS
 */
export async function POST(request: Request, ctx: { params: Promise<{ eco: string }> }) {
  if (!mismoOrigen(request)) return Response.json({ error: 'Origen no permitido.' }, { status: 403 });
  const { eco } = await ctx.params;
  try {
    const form = await request.formData();
    const archivo = form.get('archivo');
    if (!(archivo instanceof File)) throw new ErrorServicio('DATOS_INVALIDOS', 'Selecciona un archivo.');
    const clase = form.get('clase');
    if (clase === 'foto') {
      await subirFotoUnidad(eco, archivo, String(form.get('descripcion') ?? ''));
    } else if (clase === 'documento') {
      const tipo = String(form.get('tipo') ?? '') as TipoDocumento;
      if (!TIPOS.includes(tipo)) throw new ErrorServicio('DATOS_INVALIDOS', 'Tipo de documento no válido.');
      await subirDocumentoUnidad(eco, tipo, archivo);
    } else {
      throw new ErrorServicio('DATOS_INVALIDOS', 'Operación no válida.');
    }
    revalidatePath(`/unidades/${encodeURIComponent(eco)}`);
    revalidatePath('/unidades');
    return Response.json({ ok: true });
  } catch (e) {
    const codigo = e instanceof ErrorServicio ? e.codigo : 'BASE_DE_DATOS';
    const status =
      codigo === 'NO_AUTENTICADO' ? 401 : codigo === 'SIN_PERMISO' ? 403 : codigo === 'NO_ENCONTRADO' ? 404 :
      codigo === 'DATOS_INVALIDOS' ? 400 : 500;
    if (status === 500) console.error('[unidades/archivos]', e);
    // Solo la etapa ("Subir foto", "Guardar galería de T-436"); el detalle técnico queda en el log.
    const etapa = e instanceof ErrorServicio ? ` Falló: ${e.message.split(':')[0]}.` : '';
    return Response.json({ error: status === 500 ? `No se pudo subir el archivo.${etapa}` : (e as Error).message }, { status });
  }
}
