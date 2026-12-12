/** Roles asignables desde Administrar (columna "PERFILES".rol). Se usan también en el cliente. */
export const ROLES_USUARIO = ['coordinador', 'supervisor', 'jefe', 'gerencia', 'admin', 'desarrollador'] as const;
export type RolUsuario = (typeof ROLES_USUARIO)[number];

export const NOMBRE_ROL: Record<string, string> = {
  coordinador: 'Coordinador de Seguridad',
  supervisor: 'Supervisor',
  jefe: 'Jefe de Seguridad',
  gerencia: 'Gerencia',
  admin: 'Administrador',
  desarrollador: 'Desarrollador'
};
