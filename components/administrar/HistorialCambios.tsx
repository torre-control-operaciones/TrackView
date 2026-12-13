'use client';

import { useDeferredValue, useMemo, useState } from 'react';
import { Search, X } from 'lucide-react';
import type { RegistroHistorial } from '@/lib/services/auditoria.service';
import { EncabezadoTarjeta, Pildora, Tarjeta, Vacio, claseBotonSecundario, claseCampo, claseTd, claseTh } from './comunes';

const POR_PAGINA = 100;
const TODOS = '';

function sinAcentos(s: string): string {
  return s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
}

function etiquetaUsuario(r: RegistroHistorial): string {
  return r.usuarioCorto ? `${r.usuarioNombre} (${r.usuarioCorto})` : r.usuarioNombre;
}

/**
 * Pestaña "Historial de cambios": bitácora de auditoria_eventos, estrictamente
 * de solo lectura (sin acciones de edición ni borrado). La lista llega ya
 * filtrada desde el servidor: un perfil que no es Desarrollador nunca recibe
 * movimientos hechos por una cuenta Desarrollador o que la afecten.
 */
export function HistorialCambios({ registros }: { registros: RegistroHistorial[] }) {
  const [usuario, setUsuario] = useState(TODOS);
  const [modulo, setModulo] = useState(TODOS);
  const [accion, setAccion] = useState(TODOS);
  const [busqueda, setBusqueda] = useState('');
  const [limite, setLimite] = useState(POR_PAGINA);
  const termino = useDeferredValue(busqueda);

  const opciones = useMemo(() => {
    const usuarios = new Map<string, string>();
    const modulos = new Set<string>();
    const acciones = new Set<string>();
    for (const r of registros) {
      usuarios.set(etiquetaUsuario(r), etiquetaUsuario(r));
      modulos.add(r.modulo);
      acciones.add(r.accion);
    }
    const orden = (a: string, b: string) => a.localeCompare(b, 'es');
    return {
      usuarios: [...usuarios.keys()].sort(orden),
      modulos: [...modulos].sort(orden),
      acciones: [...acciones].sort(orden)
    };
  }, [registros]);

  const filtrados = useMemo(() => {
    const palabras = sinAcentos(termino.trim()).split(/\s+/).filter(Boolean);
    return registros.filter((r) => {
      if (usuario && etiquetaUsuario(r) !== usuario) return false;
      if (modulo && r.modulo !== modulo) return false;
      if (accion && r.accion !== accion) return false;
      if (!palabras.length) return true;
      const texto = sinAcentos(`${r.fechaTexto} ${etiquetaUsuario(r)} ${r.modulo} ${r.accion} ${r.detalle}`);
      return palabras.every((p) => texto.includes(p));
    });
  }, [registros, usuario, modulo, accion, termino]);

  const hayFiltros = !!(usuario || modulo || accion || busqueda);
  function limpiar() {
    setUsuario(TODOS); setModulo(TODOS); setAccion(TODOS); setBusqueda(''); setLimite(POR_PAGINA);
  }
  function conReinicio<T>(fn: (v: T) => void) {
    return (v: T) => { fn(v); setLimite(POR_PAGINA); };
  }

  const visibles = filtrados.slice(0, limite);

  return (
    <Tarjeta>
      <EncabezadoTarjeta
        titulo="Historial de cambios"
        descripcion="Bitácora de auditoría: quién hizo qué y cuándo en el sistema. Solo lectura; los registros no se pueden editar ni borrar."
      >
        <span className="inline-flex h-11 items-center rounded-lg border border-borde bg-superficie-suave px-4 text-[14px] text-tinta-suave">
          <b className="mr-1 text-tinta">{filtrados.length.toLocaleString('es-MX')}</b>
          {filtrados.length === 1 ? 'movimiento' : 'movimientos'}
        </span>
      </EncabezadoTarjeta>

      <div className="flex flex-wrap items-end gap-3 px-5 pt-4">
        <label className="min-w-[240px] flex-1 text-sm font-semibold">
          Buscar
          <span className="relative mt-1.5 block">
            <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-tinta-suave" aria-hidden />
            <input
              type="search"
              value={busqueda}
              onChange={(e) => conReinicio(setBusqueda)(e.target.value)}
              placeholder="Folio, ECO, operador, usuario, detalle…"
              className={`${claseCampo} pl-9 font-normal`}
            />
          </span>
        </label>
        <label className="text-sm font-semibold">
          Usuario
          <select value={usuario} onChange={(e) => conReinicio(setUsuario)(e.target.value)} className={`${claseCampo} mt-1.5 w-60 font-normal`}>
            <option value={TODOS}>Todos los usuarios</option>
            {opciones.usuarios.map((u) => <option key={u} value={u}>{u}</option>)}
          </select>
        </label>
        <label className="text-sm font-semibold">
          Módulo
          <select value={modulo} onChange={(e) => conReinicio(setModulo)(e.target.value)} className={`${claseCampo} mt-1.5 w-52 font-normal`}>
            <option value={TODOS}>Todos los módulos</option>
            {opciones.modulos.map((m) => <option key={m} value={m}>{m}</option>)}
          </select>
        </label>
        <label className="text-sm font-semibold">
          Acción
          <select value={accion} onChange={(e) => conReinicio(setAccion)(e.target.value)} className={`${claseCampo} mt-1.5 w-56 font-normal`}>
            <option value={TODOS}>Todas las acciones</option>
            {opciones.acciones.map((a) => <option key={a} value={a}>{a}</option>)}
          </select>
        </label>
        {hayFiltros && (
          <button type="button" onClick={limpiar} className={claseBotonSecundario}>
            <X className="size-4" aria-hidden /> Limpiar
          </button>
        )}
      </div>

      {!registros.length ? (
        <Vacio>Aún no hay movimientos registrados.</Vacio>
      ) : !filtrados.length ? (
        <Vacio>Ningún movimiento coincide con los filtros.</Vacio>
      ) : (
        <div className="mt-4 overflow-x-auto">
          <table className="w-full min-w-[980px]">
            <thead className="border-y border-borde bg-superficie-suave">
              <tr>
                <th className={`${claseTh} w-[190px]`}>Fecha y hora</th>
                <th className={`${claseTh} w-[210px]`}>Usuario</th>
                <th className={`${claseTh} w-[150px]`}>Módulo / Tabla</th>
                <th className={`${claseTh} w-[190px]`}>Acción</th>
                <th className={claseTh}>Detalle del cambio</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-borde">
              {visibles.map((r) => (
                <tr key={r.id}>
                  <td className={`${claseTd} whitespace-nowrap font-mono text-[13.5px]`}>
                    <time dateTime={r.fechaHora}>{r.fechaTexto}</time>
                  </td>
                  <td className={claseTd}>
                    <span className="font-semibold">{r.usuarioNombre}</span>
                    {r.usuarioCorto && <span className="ml-1.5 font-mono text-[13px] text-tinta-suave">({r.usuarioCorto})</span>}
                  </td>
                  <td className={claseTd}>{r.modulo}</td>
                  <td className={claseTd}><Pildora tono={r.tono}>{r.accion}</Pildora></td>
                  <td className={`${claseTd} text-[14px] leading-snug`}>{r.detalle}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {filtrados.length > limite && (
        <div className="flex items-center justify-center gap-3 border-t border-borde px-5 py-4 text-[13.5px] text-tinta-suave">
          Mostrando {visibles.length.toLocaleString('es-MX')} de {filtrados.length.toLocaleString('es-MX')}
          <button type="button" onClick={() => setLimite((l) => l + POR_PAGINA)} className={claseBotonSecundario}>
            Mostrar más
          </button>
        </div>
      )}
    </Tarjeta>
  );
}
