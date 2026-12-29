import assert from 'node:assert/strict';
import { registerHooks } from 'node:module';
import { test } from 'node:test';

let guardado;
globalThis.adminPrueba = {
  perfiles: [],
  from: () => ({
    select: () => ({ limit: async () => ({ data: globalThis.adminPrueba.perfiles, error: null }) }),
    update: (cambios) => { guardado = cambios; return { eq: async () => ({ data: null, error: null }) }; }
  })
};

// Se usan las reglas de acceso reales (lib/auth/modulos.ts); sesión, base y auditoría se sustituyen.
const vecinos = `data:text/javascript,${encodeURIComponent(`
  export const requerirContexto = async () => ({ sesion: { usuarioId: 'yo', rol: 'desarrollador' } });
  export const crearAdminOperacion = () => globalThis.adminPrueba;
  export const normalizarPerfil = (p) => p, verificar = (r) => r.data, resumenCambios = () => '';
  export const registrarCambio = async () => {}, invalidarCache = () => {};
  export const TABLAS = { perfiles: 'PERFILES' }, CACHE = {}, NOMBRE_ROL = {}, ErrorServicio = Error;
  export const ROLES_USUARIO = ['desarrollador', 'admin', 'coordinador'], AREAS_TRANSFERENCIA_BASE = [], SEVERIDADES = [];
  export const AREA_SIN_ASIGNAR = '', TODAS_LAS_AREAS = '', CATALOGO_ESTADOS = '', CATALOGO_SITUACIONES = '', MINUTOS_SEGUIMIENTO_MAXIMO = 0;
  export const areasIncidenciasPermitidas = 0, normalizarAreasGuardar = 0, aEstadoIncidencia = 0, aSituacionIncidencia = 0, aTipoIncidencia = 0;
  export const mismaArea = 0, unirAreas = 0;
`)}`;
registerHooks({
  resolve(nombre, ctx, sigue) {
    if (!ctx.parentURL?.endsWith('/admin.service.ts')) return sigue(nombre, ctx);
    return nombre === '@/lib/auth/modulos' ? sigue('../auth/modulos.ts', ctx) : { url: vecinos, shortCircuit: true };
  }
});
const { editarUsuario } = await import('./admin.service.ts');

const editar = async (perfil, rol) => {
  const base = { id: 'u1', nombre: 'Ana Prueba', usuario: 'ANA', email: 'ana@example.com' };
  globalThis.adminPrueba.perfiles = [{ ...base, ...perfil }];
  await editarUsuario('u1', { ...base, rol, puedeEditar: false });
  return guardado;
};

test('al bajar de Administrador se pierden los permisos del rol', async () => {
  const g = await editar({ rol: 'admin', puede_administrar: true, puede_respaldar: true, secciones: ['Incidencias', 'Administrar'] }, 'coordinador');
  assert.equal(g.puede_administrar, false);
  assert.equal(g.puede_respaldar, false);
  assert.equal(g.puede_editar, false);
  assert.deepEqual(g.secciones, ['Incidencias']);
});

test('editar a quien no era rol total no toca los permisos otorgados aparte', async () => {
  const g = await editar({ rol: 'coordinador', puede_administrar: true, secciones: ['Administrar'] }, 'coordinador');
  assert.ok(!('puede_administrar' in g) && !('puede_respaldar' in g) && !('secciones' in g));
});
