'use client';

import { Fragment, useState } from 'react';
import { Check, LoaderCircle, RotateCcw, Save, ShieldCheck } from 'lucide-react';
import { accionGuardarAcceso } from '@/app/(app)/administrar/acciones';
import { TODAS_LAS_AREAS } from '@/lib/auth/areas';
import { NOMBRE_ROL } from '@/lib/services/admin-reglas';
import type { UsuarioAdmin } from '@/lib/services/admin.service';
import {
  EncabezadoTarjeta, Interruptor, MensajeError, Pildora, Tarjeta, Vacio, claseTd, claseTh, useAccionAdmin
} from './comunes';

interface ModuloMatriz { clave: string; nombre: string }

const iguales = (a: string[], b: string[]) => a.length === b.length && a.every((x) => b.includes(x));
const CLAVE_INCIDENCIAS = 'incidencias';
const TODAS = [TODAS_LAS_AREAS];
const clave = (v: string) => v.normalize('NFD').replace(/[\u0300-\u036f]/g, '').trim().toLowerCase();
const contiene = (lista: string[], a: string) => lista.some((x) => clave(x) === clave(a));

/** Píldora seleccionable de "Áreas visibles en Incidencias". */
function PildoraArea({ texto, activa, deshabilitada, alPulsar }: {
  texto: string; activa: boolean; deshabilitada?: boolean; alPulsar: () => void;
}) {
  return (
    <button
      type="button"
      aria-pressed={activa}
      disabled={deshabilitada}
      onClick={alPulsar}
      className={`inline-flex h-8 items-center gap-1 rounded-full border px-3 text-[13px] font-medium transition-colors disabled:cursor-not-allowed disabled:opacity-60 ${
        activa ? 'border-marca-500 bg-marca-500 text-white' : 'border-borde bg-superficie text-tinta hover:bg-fondo'
      }`}
    >
      {activa && <Check className="size-3.5" aria-hidden />}
      {texto}
    </button>
  );
}

/**
 * Matriz usuario × módulo. Cada fila guarda sus módulos en "PERFILES".secciones;
 * el menú lateral oculta lo no autorizado. Desarrollador / Administrador: todo, fijo.
 */
export function MatrizAcceso({ usuarios, modulos, areas, miId, soyPanelesPropios }: {
  usuarios: UsuarioAdmin[];
  modulos: ModuloMatriz[];
  /** Áreas que se pueden asignar en "Áreas visibles en Incidencias" (incluye "Sin asignar"). */
  areas: string[];
  miId: string;
  /** La sesión es MELORTEGA (única que puede cambiar sus propios paneles). */
  soyPanelesPropios: boolean;
}) {
  const [borrador, setBorrador] = useState<Record<string, string[]>>({});
  const [borradorAreas, setBorradorAreas] = useState<Record<string, string[]>>({});
  const [guardandoId, setGuardandoId] = useState<string | null>(null);
  const { error, pendiente, ejecutar } = useAccionAdmin();

  /** Áreas guardadas, con el mismo nombre que las opciones (sin importar acentos ni mayúsculas). */
  const areasDe = (u: UsuarioAdmin) =>
    u.areasIncidencias ? u.areasIncidencias.map((a) => areas.find((o) => clave(o) === clave(a)) ?? a) : TODAS;

  const visibles = usuarios.filter((u) => u.activo);

  function alternar(u: UsuarioAdmin, clave: string, valor: boolean) {
    setBorrador((b) => {
      const actual = b[u.id] ?? u.modulos;
      const siguiente = valor ? [...new Set([...actual, clave])] : actual.filter((c) => c !== clave);
      return { ...b, [u.id]: siguiente };
    });
  }

  /** "Todas las áreas" excluye a las demás; quitar la última área vuelve a "Todas". */
  function alternarArea(u: UsuarioAdmin, area: string) {
    setBorradorAreas((b) => {
      const actual = b[u.id] ?? areasDe(u);
      let siguiente: string[];
      if (area === TODAS_LAS_AREAS) siguiente = TODAS;
      else {
        const base = actual.includes(TODAS_LAS_AREAS) ? [] : actual;
        siguiente = contiene(base, area) ? base.filter((a) => clave(a) !== clave(area)) : [...base, area];
        if (!siguiente.length) siguiente = TODAS;
      }
      return { ...b, [u.id]: siguiente };
    });
  }

  function descartar(id: string) {
    setBorrador(({ [id]: _, ...resto }) => resto);
    setBorradorAreas(({ [id]: _, ...resto }) => resto);
  }

  function guardar(u: UsuarioAdmin) {
    const lista = borrador[u.id] && !iguales(borrador[u.id], u.modulos) ? borrador[u.id] : null;
    const listaAreas = borradorAreas[u.id] && !iguales(borradorAreas[u.id], areasDe(u)) ? borradorAreas[u.id] : null;
    if (!lista && !listaAreas) return;
    setGuardandoId(u.id);
    ejecutar(() => accionGuardarAcceso(u.id, lista, listaAreas), () => { descartar(u.id); setGuardandoId(null); });
  }

  return (
    <Tarjeta>
      <EncabezadoTarjeta
        titulo="Matriz de acceso a paneles"
        descripcion="Define qué módulos ve cada usuario en el menú lateral y, si tiene Incidencias, qué áreas puede ver ahí. Los cambios se aplican al guardar la fila."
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
                const seleccionAreas = borradorAreas[u.id] ?? areasDe(u);
                const cambiado = (!!borrador[u.id] && !iguales(borrador[u.id], u.modulos))
                  || (!!borradorAreas[u.id] && !iguales(borradorAreas[u.id], areasDe(u)));
                // MELORTEGA: sus paneles solo los cambia su propia sesión; el resto lo sigue el acceso total.
                const propiosEditables = u.panelesPropios && soyPanelesPropios && u.id === miId;
                const fijoTotal = u.accesoTotal && !propiosEditables;
                const verIncidencias = u.accesoTotal || seleccion.includes(CLAVE_INCIDENCIAS);
                const todas = u.accesoTotal || seleccionAreas.includes(TODAS_LAS_AREAS);
                return (
                  <Fragment key={u.id}>
                  <tr className={`${cambiado ? 'bg-marca-50/50' : ''} ${verIncidencias ? '!border-b-0' : ''}`}>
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
                      const fijo = fijoTotal || (u.id === miId && m.clave === 'administrar');
                      return (
                        <td key={m.clave} className={`${claseTd} text-center`}>
                          <Interruptor
                            activo={fijoTotal || seleccion.includes(m.clave)}
                            deshabilitado={fijo || pendiente}
                            alCambiar={(v) => alternar(u, m.clave, v)}
                            etiqueta={`${m.nombre} · ${u.nombre || u.usuario}${fijo ? ' (fijo)' : ''}`}
                          />
                        </td>
                      );
                    })}
                    <td className={`${claseTd} text-right`}>
                      {fijoTotal ? (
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
                  {verIncidencias && (
                    <tr className={cambiado ? 'bg-marca-50/50' : ''}>
                      <td colSpan={modulos.length + 2} className="px-4 pb-3 pt-0">
                        <div className="flex flex-wrap items-center gap-1.5" role="group" aria-label={`Áreas visibles en Incidencias · ${u.nombre || u.usuario}`}>
                          <span className="mr-1 text-[12.5px] font-semibold text-tinta-suave">Áreas visibles en Incidencias:</span>
                          <PildoraArea texto="Todas las áreas" activa={todas} deshabilitada={u.accesoTotal || pendiente}
                            alPulsar={() => alternarArea(u, TODAS_LAS_AREAS)} />
                          {!u.accesoTotal && areas.map((a) => (
                            <PildoraArea key={a} texto={a} activa={!todas && contiene(seleccionAreas, a)} deshabilitada={pendiente}
                              alPulsar={() => alternarArea(u, a)} />
                          ))}
                        </div>
                      </td>
                    </tr>
                  )}
                  </Fragment>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
      <p className="border-t border-borde px-5 py-3 text-[13px] text-tinta-suave">
        Los usuarios dados de baja no aparecen en la matriz. El rol Desarrollador / Administrador conserva siempre todos los módulos y todas las áreas.
      </p>
    </Tarjeta>
  );
}
