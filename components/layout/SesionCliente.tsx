'use client';

import { createContext, useContext } from 'react';

/** Datos del perfil ("PERFILES") disponibles en los componentes de cliente. */
export interface SesionCliente {
  nombre: string;
  /** Clave de acceso ("PERFILES".usuario). */
  usuario: string | null;
  rol: string;
  /** puede_editar / puede_respaldar / puede_administrar ya resueltos con el rol. */
  permisos: { editar: boolean; respaldar: boolean; administrar: boolean };
  secciones: string[] | null;
  /** Áreas visibles en Incidencias ("PERFILES".areas_incidencias); null = todas. */
  areasIncidencias: string[] | null;
  /** Claves de los módulos que el perfil puede abrir. */
  modulos: string[];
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
