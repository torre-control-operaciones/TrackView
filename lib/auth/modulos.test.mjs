import assert from 'node:assert/strict';
import { test } from 'node:test';
import { puedeAdministrar, puedeRecibirTurno, puedeVerRuta, rutaInicial } from './modulos.ts';

const acceso = (extra) => ({ secciones: null, administrar: false, rol: 'coordinador', ...extra });

test('cada perfil solo entra a sus módulos', () => {
  const soloEntrega = acceso({ secciones: ['Entrega de turno'] });
  assert.equal(puedeVerRuta('/entrega-turno', soloEntrega), true);
  assert.equal(puedeVerRuta('/centro-control', soloEntrega), false);
  assert.equal(puedeVerRuta('/unidades/nueva', soloEntrega), false);
  assert.equal(rutaInicial(soloEntrega), '/entrega-turno');
  assert.equal(puedeVerRuta('/bitacoras', acceso()), true); // sin configurar: módulos operativos
  assert.equal(puedeVerRuta('/bitacoras', acceso({ secciones: [] })), false);
});

test('Administrar solo con rol total, permiso o sección', () => {
  assert.equal(puedeAdministrar(acceso()), false);
  assert.equal(puedeVerRuta('/administrar', acceso({ secciones: ['Todas'] })), false);
  assert.equal(puedeAdministrar(acceso({ rol: 'admin' })), true);
  assert.equal(puedeAdministrar(acceso({ administrar: true })), true);
  assert.equal(puedeAdministrar(acceso({ secciones: ['Administrar'] })), true);
});

test('recibir turno: roles operativos aunque no puedan editar; los de consulta no', () => {
  for (const rol of ['coordinador', 'Supervisor', 'jefe']) assert.equal(puedeRecibirTurno(rol, false), true);
  for (const rol of ['gerencia', 'auditoria', '', null]) assert.equal(puedeRecibirTurno(rol, false), false);
  assert.equal(puedeRecibirTurno('gerencia', true), true);
});
