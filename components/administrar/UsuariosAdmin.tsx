'use client';

import { useId, useState } from 'react';
import { Eye, EyeOff, LoaderCircle, Pencil, Plus, Power, ShieldCheck } from 'lucide-react';
import { accionCrearUsuario, accionEditarUsuario, accionEstatusUsuario } from '@/app/(app)/administrar/acciones';
import { NOMBRE_ROL, ROLES_USUARIO } from '@/lib/services/admin-reglas';
import type { UsuarioAdmin } from '@/lib/services/admin.service';
import {
  EncabezadoTarjeta, Etiqueta, MensajeError, Modal, Pildora, Tarjeta, Vacio, claseBotonFila, claseBotonPrimario,
  claseBotonSecundario, claseCampo, claseTd, claseTh, useAccionAdmin
} from './comunes';


/**
 * La lista ya llega filtrada desde el servidor: un perfil que no es
 * Desarrollador nunca recibe las cuentas Desarrollador.
 */
export function UsuariosAdmin({ usuarios, miId, soyTotal, soyDesarrollador }: {
  usuarios: UsuarioAdmin[]; miId: string; soyTotal: boolean; soyDesarrollador: boolean;
}) {
  const [editando, setEditando] = useState<UsuarioAdmin | 'nuevo' | null>(null);
  const { error, pendiente, ejecutar } = useAccionAdmin();
  const [enCurso, setEnCurso] = useState<string | null>(null);

  function estatus(u: UsuarioAdmin) {
    const texto = u.activo
      ? `¿Dar de baja a ${u.nombre || u.usuario}? Ya no podrá iniciar sesión; su historial se conserva.`
      : `¿Reactivar a ${u.nombre || u.usuario}?`;
    if (!window.confirm(texto)) return;
    setEnCurso(u.id);
    ejecutar(() => accionEstatusUsuario(u.id, !u.activo), () => setEnCurso(null));
  }

  return (
    <Tarjeta>
      <EncabezadoTarjeta titulo="Usuarios registrados" descripcion="Cuentas de acceso, rol y estatus de cada usuario.">
        <button type="button" onClick={() => setEditando('nuevo')} className={claseBotonPrimario}>
          <Plus className="size-4" aria-hidden /> Nuevo usuario
        </button>
      </EncabezadoTarjeta>
      <div className="px-5 pt-3"><MensajeError error={error} /></div>
      {!usuarios.length ? <Vacio>No hay usuarios registrados.</Vacio> : (
        <div className="overflow-x-auto">
          <table className="w-full min-w-[820px]">
            <thead className="border-b border-borde bg-superficie-suave">
              <tr>
                <th className={claseTh}>Nombre</th>
                <th className={claseTh}>Usuario</th>
                <th className={claseTh}>Correo</th>
                <th className={claseTh}>Rol</th>
                <th className={claseTh}>Estatus</th>
                <th className={`${claseTh} text-right`}>Acciones</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-borde">
              {usuarios.map((u) => {
                const protegido = u.accesoTotal && !soyTotal;
                const bloqueaBaja = u.activo && (u.accesoTotal || u.id === miId);
                return (
                  <tr key={u.id} className={u.activo ? '' : 'bg-superficie-suave text-tinta-suave'}>
                    <td className={`${claseTd} font-semibold`}>
                      <span className="inline-flex items-center gap-1.5">
                        {u.nombre || '—'}
                        {u.accesoTotal && <ShieldCheck className="size-4 text-marca-500" aria-label="Acceso total" />}
                      </span>
                    </td>
                    <td className={`${claseTd} font-mono text-[13.5px]`}>{u.usuario || '—'}</td>
                    <td className={claseTd}>{u.email || '—'}</td>
                    <td className={claseTd}>{NOMBRE_ROL[u.rol.toLowerCase()] ?? (u.rol || '—')}</td>
                    <td className={claseTd}>
                      <Pildora tono={u.activo ? 'exito' : 'neutro'}>{u.activo ? 'Activo' : 'Baja'}</Pildora>
                    </td>
                    <td className={`${claseTd} text-right`}>
                      <div className="inline-flex gap-2">
                        <button type="button" disabled={protegido} onClick={() => setEditando(u)} className={claseBotonFila}
                          title={protegido ? 'Solo un perfil Desarrollador puede editar este usuario' : undefined}>
                          <Pencil className="mr-1.5 size-3.5" aria-hidden /> Editar
                        </button>
                        <button
                          type="button"
                          disabled={protegido || bloqueaBaja || pendiente}
                          onClick={() => estatus(u)}
                          title={bloqueaBaja ? (u.id === miId ? 'No puedes darte de baja a ti mismo' : 'Acceso permanente: no se puede dar de baja') : undefined}
                          className={u.activo
                            ? 'inline-flex h-9 items-center whitespace-nowrap rounded-lg border border-critico-borde bg-superficie px-3 text-sm font-medium text-critico-texto hover:bg-critico-fondo disabled:opacity-50'
                            : claseBotonFila}
                        >
                          {pendiente && enCurso === u.id
                            ? <LoaderCircle className="mr-1.5 size-3.5 animate-spin" aria-hidden />
                            : <Power className="mr-1.5 size-3.5" aria-hidden />}
                          {u.activo ? 'Dar de baja' : 'Reactivar'}
                        </button>
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
      <FormularioUsuario
        usuario={editando}
        soyTotal={soyTotal}
        soyDesarrollador={soyDesarrollador}
        onCerrar={() => setEditando(null)}
      />
    </Tarjeta>
  );
}

function FormularioUsuario({ usuario, soyTotal, soyDesarrollador, onCerrar }: {
  usuario: UsuarioAdmin | 'nuevo' | null; soyTotal: boolean; soyDesarrollador: boolean; onCerrar: () => void;
}) {
  const ids = useId();
  const nuevo = usuario === 'nuevo';
  const actual = usuario && usuario !== 'nuevo' ? usuario : null;
  const { error, setError, pendiente, ejecutar } = useAccionAdmin();
  const [verClave, setVerClave] = useState(false);

  // Reinicia el error al abrir otro usuario.
  const [previo, setPrevio] = useState(usuario);
  if (usuario !== previo) { setPrevio(usuario); setError(null); setVerClave(false); }

  // Desarrollador solo lo asigna otro Desarrollador; Administrador, un perfil de acceso total.
  const roles = ROLES_USUARIO.filter((r) =>
    r === 'desarrollador' ? soyDesarrollador : r === 'admin' ? soyTotal : true);

  function guardar(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const f = new FormData(e.currentTarget);
    const datos = {
      nombre: String(f.get('nombre') ?? ''),
      usuario: String(f.get('usuario') ?? ''),
      email: String(f.get('email') ?? ''),
      rol: String(f.get('rol') ?? ''),
      puedeEditar: f.get('puedeEditar') === 'on',
      password: String(f.get('password') ?? '') || null
    };
    ejecutar(() => (actual ? accionEditarUsuario(actual.id, datos) : accionCrearUsuario(datos)), onCerrar);
  }

  return (
    <Modal abierto={!!usuario} titulo={nuevo ? 'Nuevo usuario' : 'Editar usuario'} onCerrar={onCerrar}>
      {usuario && (
        <form onSubmit={guardar} className="flex min-h-0 flex-col" key={actual?.id ?? 'nuevo'}>
          <div className="grid gap-4 overflow-y-auto px-6 pb-5 sm:grid-cols-2">
            <div className="sm:col-span-2">
              <Etiqueta htmlFor={`${ids}-nombre`} requerido>Nombre</Etiqueta>
              <input id={`${ids}-nombre`} name="nombre" required maxLength={120} defaultValue={actual?.nombre ?? ''} className={claseCampo} />
            </div>
            <div>
              <Etiqueta htmlFor={`${ids}-usuario`} requerido>Usuario</Etiqueta>
              <input id={`${ids}-usuario`} name="usuario" required maxLength={32} pattern="[A-Za-z0-9._\-]{2,32}"
                defaultValue={actual?.usuario ?? ''} autoComplete="off" placeholder="Ej. JPEREZ"
                className={`${claseCampo} font-mono uppercase`} />
            </div>
            <div>
              <Etiqueta htmlFor={`${ids}-rol`} requerido>Rol</Etiqueta>
              <select id={`${ids}-rol`} name="rol" required defaultValue={actual?.rol.toLowerCase() ?? 'coordinador'} className={claseCampo}>
                {roles.map((r) => <option key={r} value={r}>{NOMBRE_ROL[r]}</option>)}
              </select>
            </div>
            <div className="sm:col-span-2">
              <Etiqueta htmlFor={`${ids}-email`} requerido>Correo</Etiqueta>
              <input id={`${ids}-email`} name="email" type="email" required maxLength={160} defaultValue={actual?.email ?? ''}
                autoComplete="off" className={claseCampo} />
            </div>
            <div className="sm:col-span-2">
              <Etiqueta htmlFor={`${ids}-password`} requerido={nuevo}>
                {nuevo ? 'Contraseña inicial' : 'Nueva contraseña'}
              </Etiqueta>
              <div className="relative">
                <input id={`${ids}-password`} name="password" type={verClave ? 'text' : 'password'} required={nuevo}
                  minLength={8} maxLength={72} autoComplete="new-password"
                  placeholder={nuevo ? 'Mínimo 8 caracteres' : 'Déjala vacía para no cambiarla'}
                  className={`${claseCampo} pr-11`} />
                <button type="button" onClick={() => setVerClave((v) => !v)} aria-label={verClave ? 'Ocultar contraseña' : 'Mostrar contraseña'}
                  className="absolute right-1.5 top-1.5 grid size-8 place-items-center rounded-md text-tinta-suave hover:bg-fondo">
                  {verClave ? <EyeOff className="size-4" aria-hidden /> : <Eye className="size-4" aria-hidden />}
                </button>
              </div>
              <p className="mt-1 text-[12.5px] text-tinta-suave">Se guarda cifrada en la cuenta de acceso; no se almacena en la tabla de perfiles.</p>
            </div>
            <label className="flex items-center gap-2.5 text-[14.5px] sm:col-span-2">
              <input type="checkbox" name="puedeEditar" defaultChecked={actual ? actual.puedeEditar : true}
                className="size-4 accent-[var(--color-marca-500)]" />
              Puede registrar y editar (incidencias, seguimientos, préstamos)
            </label>
            {nuevo && (
              <p className="rounded-lg border border-marca-100 bg-marca-50/70 px-3 py-2 text-[13px] text-tinta-suave sm:col-span-2">
                El usuario verá los módulos operativos. Ajusta sus paneles en la pestaña <b>Acceso a paneles</b>.
              </p>
            )}
            <div className="sm:col-span-2"><MensajeError error={error} /></div>
          </div>
          <footer className="flex justify-end gap-3 border-t border-borde px-6 py-4">
            <button type="button" onClick={onCerrar} className={claseBotonSecundario}>Cancelar</button>
            <button type="submit" disabled={pendiente} className={claseBotonPrimario}>
              {pendiente && <LoaderCircle className="size-4 animate-spin" aria-hidden />}
              {nuevo ? 'Crear usuario' : 'Guardar cambios'}
            </button>
          </footer>
        </form>
      )}
    </Modal>
  );
}
