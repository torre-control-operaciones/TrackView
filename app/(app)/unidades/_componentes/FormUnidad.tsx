'use client';

import Link from 'next/link';
import { useActionState, useEffect, useRef } from 'react';
import type { EstadoFormUnidad } from '../acciones';

export interface ValoresUnidad {
  eco: string;
  proveedor: string;
  marca: string;
  modelo: string;
  noSerie: string;
  noMotor: string;
  placas: string;
  capacidad: string;
  estatus: string;
  poliza: string;
  tarjetaCirculacion: string;
  urlDocumentos: string;
}

interface Props {
  accion: (estado: EstadoFormUnidad, form: FormData) => Promise<EstadoFormUnidad>;
  valores?: Partial<ValoresUnidad>;
  opcionesEstatus: string[];
  /** En edición el ECO es la llave de cruce con viajes/incidencias: no se modifica. */
  ecoBloqueado?: boolean;
  /** Página completa (alta): enlace de Cancelar. */
  cancelarHref?: string;
  /** Modal (edición): cerrar sin guardar. */
  onCancelar?: () => void;
  /** Modal (edición): se llama cuando la acción devuelve guardado. */
  onGuardado?: () => void;
  textoEnviar: string;
}

const campo = 'mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 shadow-sm focus:border-blue-600 focus:outline-none focus:ring-2 focus:ring-blue-600/20 disabled:bg-slate-100 disabled:text-slate-500';

function Campo({ nombre, etiqueta, valor, ...resto }: { nombre: keyof ValoresUnidad; etiqueta: string; valor?: string } & React.InputHTMLAttributes<HTMLInputElement>) {
  return (
    <label className="block text-sm font-medium text-slate-700">
      {etiqueta}
      <input name={nombre} defaultValue={valor ?? ''} maxLength={120} className={campo} {...resto} />
    </label>
  );
}

export function FormUnidad({
  accion, valores = {}, opcionesEstatus, ecoBloqueado, cancelarHref, onCancelar, onGuardado, textoEnviar
}: Props) {
  const [estado, enviar, pendiente] = useActionState(accion, { error: null });
  const avisar = useRef(onGuardado);
  useEffect(() => { avisar.current = onGuardado; });
  useEffect(() => {
    if (estado.guardado) avisar.current?.();
  }, [estado.guardado]);

  return (
    <form action={enviar} className="space-y-6">
      {estado.error && (
        <p role="alert" className="rounded-lg border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-800">
          {estado.error}
        </p>
      )}

      <section className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">
        <h2 className="mb-4 text-base font-semibold text-slate-900">Datos técnicos</h2>
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          <Campo
            nombre="eco" etiqueta="ECO" valor={valores.eco} required={!ecoBloqueado} disabled={ecoBloqueado}
            maxLength={40} placeholder="Ej. T-204" autoCapitalize="characters"
          />
          <Campo nombre="proveedor" etiqueta="Proveedor" valor={valores.proveedor} />
          <Campo nombre="marca" etiqueta="Marca" valor={valores.marca} />
          <Campo nombre="modelo" etiqueta="Modelo" valor={valores.modelo} />
          <Campo nombre="noSerie" etiqueta="No. de serie" valor={valores.noSerie} />
          <Campo nombre="noMotor" etiqueta="No. motor" valor={valores.noMotor} />
          <Campo nombre="placas" etiqueta="Placas" valor={valores.placas} autoCapitalize="characters" />
          <Campo nombre="capacidad" etiqueta="Capacidad" valor={valores.capacidad} placeholder="Ej. 40,000 kg" />
          <label className="block text-sm font-medium text-slate-700">
            Estatus
            <select name="estatus" defaultValue={valores.estatus ?? 'Activa'} className={campo}>
              {opcionesEstatus.map((e) => (
                <option key={e} value={e}>{e}</option>
              ))}
            </select>
          </label>
        </div>
      </section>

      <section className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">
        <h2 className="text-base font-semibold text-slate-900">Documentos</h2>
        <p className="mb-4 mt-1 text-sm text-slate-500">
          Pega el enlace donde están los documentos de la unidad (póliza, tarjeta de circulación, etc.).
        </p>
        <div className="grid gap-4 sm:grid-cols-2">
          <div className="sm:col-span-2">
            <Campo
              nombre="urlDocumentos" etiqueta="Enlace de documentos (URL DOCUMENTOS)" valor={valores.urlDocumentos}
              type="url" inputMode="url" maxLength={2000} placeholder="https://…"
            />
          </div>
          <Campo nombre="poliza" etiqueta="Póliza (número)" valor={valores.poliza} maxLength={500} />
          <Campo nombre="tarjetaCirculacion" etiqueta="Tarjeta de circulación (T.P)" valor={valores.tarjetaCirculacion} maxLength={500} />
        </div>
      </section>

      <div className="flex justify-end gap-3">
        {onCancelar ? (
          <button type="button" onClick={onCancelar} className="rounded-lg border border-slate-300 bg-white px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50">
            Cancelar
          </button>
        ) : (
          <Link href={cancelarHref ?? '/unidades'} className="rounded-lg border border-slate-300 bg-white px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50">
            Cancelar
          </Link>
        )}
        <button
          type="submit"
          disabled={pendiente}
          className="rounded-lg bg-blue-600 px-5 py-2 text-sm font-semibold text-white shadow-sm hover:bg-blue-700 disabled:opacity-60"
        >
          {pendiente ? 'Guardando…' : textoEnviar}
        </button>
      </div>
    </form>
  );
}
