import { Suspense } from 'react';
import { headers } from 'next/headers';
import { redirect } from 'next/navigation';
import { MenuLateral } from '@/components/layout/MenuLateral';
import { ProveedorSesion, type SesionCliente } from '@/components/layout/SesionCliente';
import { AsistenteGlobal } from '@/components/asistente/AsistenteGlobal';
import { NavegacionRapida } from '@/components/layout/NavegacionRapida';
import { obtenerSesion, type Sesion } from '@/lib/services';
import { modulosPermitidos, puedeVerRuta, rutaInicial } from '@/lib/auth/modulos';

export const dynamic = 'force-dynamic';

/** Nombre visible de las claves de rol de public.perfiles. */
const NOMBRES_ROL: Record<string, string> = {
  coordinador: 'Coordinador de Seguridad',
  jefe: 'Jefe de Seguridad',
  desarrollador: 'Desarrollador',
  gerencia: 'Gerencia',
  supervisor: 'Supervisor'
};

/** Rol mostrado: el de "PERFILES".rol o uno derivado de sus permisos. */
function rolVisible(s: Sesion): string {
  const rol = s.rol?.trim();
  if (rol) return NOMBRES_ROL[rol.toLowerCase()] ?? rol;
  if (s.permisos.administrar) return 'Administrador';
  return s.permisos.editar ? 'Operador de sistema' : 'Consulta';
}

/**
 * Layout principal: menú lateral + área de contenido. Requiere una sesión de
 * Supabase Auth con perfil activo en "PERFILES"; el proxy ya redirigió a
 * /login a los visitantes sin sesión.
 */
export default async function LayoutPrincipal({ children }: { children: React.ReactNode }) {
  const sesion = await obtenerSesion();
  // Sesión de Auth viva pero perfil inexistente o inactivo: se cierra la sesión
  // (si solo se redirigiera a /login, el proxy devolvería al panel).
  if (!sesion) redirect('/api/auth/logout?motivo=inactivo');

  const acceso = { secciones: sesion.secciones, administrar: sesion.permisos.administrar };
  const permitidos = modulosPermitidos(acceso);
  if (!permitidos.length) redirect('/api/auth/logout?motivo=sin-acceso');

  const ruta = (await headers()).get('x-ruta') ?? '';
  if (ruta && !puedeVerRuta(ruta, acceso)) redirect(rutaInicial(acceso));

  const cliente: SesionCliente = {
    nombre: sesion.nombre,
    rol: rolVisible(sesion),
    permisos: sesion.permisos,
    secciones: sesion.secciones
  };

  return (
    <ProveedorSesion sesion={cliente}>
      <div className="min-h-screen">
        <MenuLateral perfil={{ nombre: cliente.nombre, rol: cliente.rol }} permitidos={permitidos.map((m) => m.clave)} />
        <div className="lg:pl-[210px]">{children}</div>
        <AsistenteGlobal nombre={cliente.nombre} />
        <Suspense fallback={null}><NavegacionRapida /></Suspense>
      </div>
    </ProveedorSesion>
  );
}
