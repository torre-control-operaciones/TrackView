'use client';

import { useState } from 'react';
import { LoaderCircle, RotateCcw, Save, ShieldCheck } from 'lucide-react';
import { accionGuardarSecciones } from '@/app/(app)/administrar/acciones';
import { NOMBRE_ROL } from '@/lib/services/admin-reglas';
import type { UsuarioAdmin } from '@/lib/services/admin.service';
import {
  EncabezadoTarjeta, Interruptor, MensajeError, Pildora, Tarjeta, Vacio, claseTd, claseTh, useAccionAdmin
} from './comunes';

interface ModuloMatriz { clave: string; nombre: string }

const iguales = (a: string[], b: string[]) => a.length === b.length && a.every((x) => b.includes(x));

/**
 * Matriz usuario × módulo. Cada fila guarda sus módulos en "PERFILES".secciones;
 * el menú lateral oculta lo no autorizado. Desarrollador / Administrador: todo, fijo.
 */
export function MatrizAcceso({ usuarios, modulos, miId }: { usuarios: UsuarioAdmin[]; modulos: ModuloMatriz[]; miId: string }) {
  const [borrador, setBorrador] = useState<Record<string, string[]>>({});
  const [guardandoId, setGuardandoId] = useState<string | null>(null);
  const { error, pendiente, ejecutar } = useAccionAdmin();

  const visibles = usuarios.filter((u) => u.activo);

  function alternar(u: UsuarioAdmin, clave: string, valor: boolean) {
    setBorrador((b) => {
      const actual = b[u.id] ?? u.modulos;
      const siguiente = valor ? [...new Set([...actual, clave])] : actual.filter((c) => c !== clave);
      return { ...b, [u.id]: siguiente };
    });
  }

  function descartar(id: string) {
    setBorrador(({ [id]: _, ...resto }) => resto);
  }

  function guardar(u: UsuarioAdmin) {
    const lista = borrador[u.id];
    if (!lista) return;
    setGuardandoId(u.id);
    ejecutar(() => accionGuardarSecciones(u.id, lista), () => { descartar(u.id); setGuardandoId(null); });
  }

  return (
    <Tarjeta>
      <EncabezadoTarjeta
        titulo="Matriz de acceso a paneles"
        descripcion="Define qué módulos ve cada usuario en el menú lateral. Los cambios se aplican al guardar la fila."
      />
      <div className="px-5 pt-3"><MensajeError error={error} /></div>
      {!visibles.length ? <Vacio>No hay usuarios activos.</Vacio> : (
        <div className="overflow-x-auto">
          <table className="w-full min-w-[980px]">
            <thead className="border-b border-borde bg-superficie-suave">
              <tr>
                <th className={claseTh}>Usuario</th>
                {modulos.map((m) => <th key={m.clave} className={`${claseTh} text-center`}>{m.nombre}</th>)}
                <th className={`${claseTh} text-right`}>&nbsp;</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-borde">
              {visibles.map((u) => {
                const seleccion = borrador[u.id] ?? u.modulos;
                const cambiado = !!borrador[u.id] && !iguales(borrador[u.id], u.modulos);
                return (
                  <tr key={u.id} className={cambiado ? 'bg-marca-50/50' : ''}>
                    <td className={claseTd}>
                      <p className="flex items-center gap-1.5 font-semibold">
                        {u.nombre || u.usuario}
                        {u.accesoTotal && <ShieldCheck className="size-4 text-marca-500" aria-hidden />}
                      </p>
                      <p className="text-[12.5px] text-tinta-suave">
                        {u.usuario} · {NOMBRE_ROL[u.rol.toLowerCase()] ?? u.rol}
                        {!u.accesoTotal && u.secciones === null && ' · sin configurar'}
                      </p>
                    </td>
                    {modulos.map((m) => {
                      const fijo = u.accesoTotal || (u.id === miId && m.clave === 'administrar');
                      return (
                        <td key={m.clave} className={`${claseTd} text-center`}>
                          <Interruptor
                            activo={u.accesoTotal || seleccion.includes(m.clave)}
                            deshabilitado={fijo || pendiente}
                            alCambiar={(v) => alternar(u, m.clave, v)}
                            etiqueta={`${m.nombre} · ${u.nombre || u.usuario}${fijo ? ' (fijo)' : ''}`}
                          />
                        </td>
                      );
                    })}
                    <td className={`${claseTd} text-right`}>
                      {u.accesoTotal ? (
                        <Pildora tono="marca">Acceso permanente</Pildora>
                      ) : cambiado ? (
                        <div className="inline-flex gap-1.5">
                          <button type="button" onClick={() => descartar(u.id)} disabled={pendiente} aria-label="Descartar cambios"
                            className="grid size-9 place-items-center rounded-lg border border-borde bg-superficie text-tinta-suave hover:bg-fondo">
                            <RotateCcw className="size-4" aria-hidden />
                          </button>
                          <button type="button" onClick={() => guardar(u)} disabled={pendiente}
                            className="inline-flex h-9 items-center gap-1.5 rounded-lg bg-marca-500 px-3 text-sm font-semibold text-white hover:bg-marca-600 disabled:opacity-60">
                            {pendiente && guardandoId === u.id
                              ? <LoaderCircle className="size-4 animate-spin" aria-hidden />
                              : <Save className="size-4" aria-hidden />}
                            Guardar
                          </button>
                        </div>
                      ) : null}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
      <p className="border-t border-borde px-5 py-3 text-[13px] text-tinta-suave">
        Los usuarios dados de baja no aparecen en la matriz. El rol Desarrollador / Administrador conserva siempre todos los módulos.
      </p>
    </Tarjeta>
  );
}
