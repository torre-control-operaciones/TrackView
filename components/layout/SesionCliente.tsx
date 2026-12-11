'use client';

import { createContext, useContext } from 'react';

/** Datos del perfil (public.perfiles) disponibles en los componentes de cliente. */
export interface SesionCliente {
  nombre: string;
  rol: string;
  permisos: { editar: boolean; respaldar: boolean; administrar: boolean };
  secciones: string[] | null;
}

const Contexto = createContext<SesionCliente | null>(null);

export function ProveedorSesion({ sesion, children }: { sesion: SesionCliente; children: React.ReactNode }) {
  return <Contexto.Provider value={sesion}>{children}</Contexto.Provider>;
}

/** Sesión actual (null fuera del panel autenticado). */
export function useSesion(): SesionCliente | null {
  return useContext(Contexto);
}

/** Permisos del perfil; sin sesión todo es false. */
export function usePermisos(): SesionCliente['permisos'] {
  return useContext(Contexto)?.permisos ?? { editar: false, respaldar: false, administrar: false };
}
