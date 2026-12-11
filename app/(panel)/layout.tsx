import { unstable_rethrow } from 'next/navigation';
import { obtenerSesion, type Sesion } from '@/lib/services';
import { BarraLateral } from '@/components/panel/BarraLateral';
import { EnVivo } from '@/components/panel/EnVivo';

/**
 * Layout principal del panel: barra lateral + contenido. Monta una sola
 * suscripción de Realtime para todas las pantallas (Centro de control,
 * Bitácoras, Incidencias, Ficha 360...).
 */
export default async function LayoutPanel({ children }: { children: React.ReactNode }) {
  let sesion: Sesion | null = null;
  try {
    sesion = await obtenerSesion();
  } catch (error) {
    unstable_rethrow(error);
    console.error('[panel] No se pudo leer la sesión:', error);
  }

  return (
    <div className="flex min-h-screen">
      <BarraLateral usuario={sesion ? { nombre: sesion.nombre, rol: sesion.rol } : null} />
      <main className="min-w-0 flex-1 p-8">{children}</main>
      {sesion && <EnVivo />}
    </div>
  );
}
