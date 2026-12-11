import { redirect } from 'next/navigation';
import { MenuLateral } from '@/components/layout/MenuLateral';
import { obtenerSesion } from '@/lib/services';

export const dynamic = 'force-dynamic';

/** Layout principal: menú lateral + área de contenido. Requiere sesión. */
export default async function LayoutPrincipal({ children }: { children: React.ReactNode }) {
  const sesion = await obtenerSesion();
  if (!sesion) redirect('/login');

  return (
    <div className="min-h-screen">
      <MenuLateral perfil={{ nombre: sesion.nombre, rol: sesion.rol?.trim() || 'Operador de sistema' }} />
      <div className="lg:pl-[210px]">{children}</div>
    </div>
  );
}
