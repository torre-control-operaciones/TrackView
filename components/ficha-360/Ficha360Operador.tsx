'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { ArrowLeft, IdCard, Phone, Route, Truck } from 'lucide-react';
import type { Ficha360, IncidenciaCruzada, Operador, PrestamoMaterial, Viaje } from '@/lib/types/dominio';
import { etiquetaEmpleado, type CatalogosNuevaIncidencia, type OperadorIncidencia } from '@/lib/types/bitacoras';
import { PanelNuevaIncidencia } from '@/components/incidencias/PanelNuevaIncidencia';
import { IndicadorVivo, useTiempoReal } from '@/components/tiempo-real/TiempoReal';
import { usePermisos } from '@/components/layout/SesionCliente';
import { PESTANAS_FICHA, type PestanaFicha } from './comunes';
import { ModalContacto, ModalDevolucion, ModalPrestamo, ModalViaje } from './Modales';
import { PanelSeguimiento } from '@/components/centro-control/PanelSeguimiento';
import { aIncidenciaCentro } from '@/components/centro-control/tipos';
import {
  PestanaBitacora, PestanaDatos, PestanaEvaluacion, PestanaIncidencias, PestanaMaterial, PestanaResumen, PestanaViajes
} from './Pestanas';
import { BotonExpedientePdf } from '@/components/reportes/BotonExpedientePdf';
import { PERIODO_INICIAL } from '@/lib/utils/evaluacion-operador';
import { formatearNombreOperador } from '@/lib/utils/nombres';

const TABLAS_TIEMPO_REAL = ['INCIDENCIAS', 'SEGUIMIENTOS', 'bitacora_eventos', 'viajes'] as const;

/**
 * Ficha 360 del operador (referencias 04–09). Toda la ficha vive en un solo
 * componente cliente: cambiar de pestaña (incluido "Revisar datos" → Datos)
 * no recarga ni pierde el operador; la pestaña se refleja en ?pestana=.
 */
export function Ficha360Operador({
  ficha, catalogos, pestanaInicial
}: { ficha: Ficha360; catalogos: CatalogosNuevaIncidencia; pestanaInicial: PestanaFicha }) {
  const { operador } = ficha;
  const permisos = usePermisos();
  const [versionDatos, setVersionDatos] = useState(0);
  const conexion = useTiempoReal(`ficha360-${operador.clave}`, TABLAS_TIEMPO_REAL, useCallback(() => setVersionDatos((v) => v + 1), []));

  const [pestana, setPestana] = useState<PestanaFicha>(pestanaInicial);
  // Período de Evaluación: también lo usa el expediente PDF.
  const [diasEvaluacion, setDiasEvaluacion] = useState<number>(PERIODO_INICIAL);
  const [campoFoco, setCampoFoco] = useState<keyof Operador | null>(null);
  const [resaltada, setResaltada] = useState<string | null>(null);

  const [contactoAbierto, setContactoAbierto] = useState(false);
  const [nuevaIncidencia, setNuevaIncidencia] = useState(false);
  const [seguimientoDe, setSeguimientoDe] = useState<IncidenciaCruzada | null>(null);
  const [prestamoAbierto, setPrestamoAbierto] = useState(false);
  const [devolucionDe, setDevolucionDe] = useState<PrestamoMaterial | null>(null);
  const [viajeVisto, setViajeVisto] = useState<Viaje | null>(null);

  const botones = useRef<Record<string, HTMLButtonElement | null>>({});

  const irA = useCallback((p: PestanaFicha) => {
    setPestana(p);
    // Sin navegación: conserva el estado de la ficha y permite compartir el enlace.
    const url = new URL(window.location.href);
    if (p === 'resumen') url.searchParams.delete('pestana');
    else url.searchParams.set('pestana', p);
    window.history.replaceState(window.history.state, '', url);
  }, []);

  const revisarDatos = useCallback((campo?: keyof Operador) => {
    setCampoFoco(campo ?? null);
    irA('datos');
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }, [irA]);

  const verIncidencia = useCallback((id: string) => {
    setResaltada(id);
    irA('incidencias');
  }, [irA]);

  useEffect(() => {
    if (pestana !== 'incidencias' || !resaltada) return;
    const t = setTimeout(() => document.getElementById(`incidencia-${resaltada}`)?.scrollIntoView({ block: 'center', behavior: 'smooth' }), 60);
    return () => clearTimeout(t);
  }, [pestana, resaltada]);

  // Flechas izquierda/derecha entre pestañas (patrón ARIA tablist).
  function alTeclearPestanas(e: React.KeyboardEvent) {
    if (e.key !== 'ArrowRight' && e.key !== 'ArrowLeft') return;
    const i = PESTANAS_FICHA.findIndex((p) => p.clave === pestana);
    const n = (i + (e.key === 'ArrowRight' ? 1 : -1) + PESTANAS_FICHA.length) % PESTANAS_FICHA.length;
    const destino = PESTANAS_FICHA[n].clave;
    irA(destino);
    botones.current[destino]?.focus();
  }

  const etiqueta = etiquetaEmpleado(operador.noEmpleado);
  const unidad = ficha.unidad?.eco ?? ficha.viajeActual?.unidadEco ?? null;
  const viaje = ficha.viajeActual?.codigo ?? null;
  const operadorIncidencia: OperadorIncidencia = {
    noEmpleado: operador.noEmpleado, etiqueta, nombre: operador.nombre, unidad, viaje,
    remolque1: ficha.viajeActual?.remolque1 ?? null, remolque2: ficha.viajeActual?.remolque2 ?? null
  };

  return (
    <main className="pb-8">
      {/* Encabezado fijo */}
      <header className="sticky top-0 z-30 border-b border-borde bg-fondo/95 px-4 pb-3 pt-4 backdrop-blur lg:px-5">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="min-w-0">
            <Link
              href="/bitacoras"
              className="inline-flex h-9 items-center gap-2 rounded-full border border-borde bg-superficie px-4 text-[15px] font-semibold text-marca-500 shadow-sm hover:bg-marca-50"
            >
              <ArrowLeft className="size-4" aria-hidden /> Volver a Bitácoras
            </Link>
            <p className="mt-2 text-[26px] font-bold leading-tight tracking-tight">Ficha 360 del operador</p>
            <h1 className="text-[26px] font-bold leading-tight tracking-tight">
              {formatearNombreOperador(operador.nombre) ?? 'Sin nombre'}
            </h1>
            <div className="mt-1.5 flex flex-wrap items-center gap-x-4 gap-y-1 text-[16px]">
              <span className="inline-flex items-center gap-2" title={`No. de empleado ${operador.noEmpleado}`}>
                <IdCard className="size-5 text-tinta-suave" aria-hidden /> No. Empleado: <span className="font-semibold">{etiqueta}</span>
              </span>
              <span className="hidden h-5 w-px bg-borde sm:block" aria-hidden />
              <span className="inline-flex items-center gap-2"><Truck className="size-5 text-tinta-suave" aria-hidden /> Unidad: {unidad ?? 'sin asignar'}</span>
              <span className="hidden h-5 w-px bg-borde sm:block" aria-hidden />
              <span className="inline-flex items-center gap-2"><Route className="size-5 text-tinta-suave" aria-hidden /> Viaje: {viaje ?? 'sin viaje'}</span>
            </div>
          </div>
          <div className="flex flex-col items-end gap-2">
            <IndicadorVivo estado={conexion} compacto />
            <div className="flex flex-wrap justify-end gap-2">
              <button
                type="button"
                onClick={() => setContactoAbierto(true)}
                className="inline-flex h-11 items-center gap-2 rounded-xl border border-borde bg-superficie px-4 text-[16px] font-semibold shadow-sm hover:bg-fondo"
              >
                <Phone className="size-5" aria-hidden /> Contacto de emergencia
              </button>
              <BotonExpedientePdf noEmpleado={operador.noEmpleado} nombre={formatearNombreOperador(operador.nombre)} dias={diasEvaluacion} />
            </div>
          </div>
        </div>

        <div
          role="tablist"
          aria-label="Secciones de la ficha"
          onKeyDown={alTeclearPestanas}
          className="mt-3 flex gap-2 overflow-x-auto pb-1"
        >
          {PESTANAS_FICHA.map((p) => {
            const activa = p.clave === pestana;
            return (
              <button
                key={p.clave}
                ref={(el) => { botones.current[p.clave] = el; }}
                type="button"
                role="tab"
                id={`tab-${p.clave}`}
                aria-selected={activa}
                aria-controls={`panel-${p.clave}`}
                tabIndex={activa ? 0 : -1}
                onClick={() => { if (p.clave !== 'datos') setCampoFoco(null); irA(p.clave); }}
                className={`h-11 min-w-[120px] shrink-0 rounded-xl border px-5 text-[16px] font-semibold transition-colors ${
                  activa
                    ? 'border-marca-500 bg-marca-500 text-white shadow-sm'
                    : 'border-borde bg-superficie text-tinta hover:bg-marca-50'
                }`}
              >
                {p.nombre}
              </button>
            );
          })}
        </div>
      </header>

      <section
        role="tabpanel"
        id={`panel-${pestana}`}
        aria-labelledby={`tab-${pestana}`}
        className="px-4 pt-4 lg:px-5"
      >
        {pestana === 'resumen' && <PestanaResumen ficha={ficha} onRevisarDatos={revisarDatos} onVerIncidencia={verIncidencia} />}
        {pestana === 'bitacora' && <PestanaBitacora ficha={ficha} />}
        {pestana === 'incidencias' && (
          <PestanaIncidencias
            ficha={ficha} resaltada={resaltada} puedeEditar={permisos.editar}
            onNueva={() => setNuevaIncidencia(true)} onSeguimiento={setSeguimientoDe}
          />
        )}
        {pestana === 'viajes' && <PestanaViajes ficha={ficha} onVerViaje={setViajeVisto} />}
        {pestana === 'evaluacion' && <PestanaEvaluacion ficha={ficha} dias={diasEvaluacion} onDias={setDiasEvaluacion} onVerIncidencia={verIncidencia} />}
        {pestana === 'material' && (
          <PestanaMaterial ficha={ficha} puedeEditar={permisos.editar} onPrestamo={() => setPrestamoAbierto(true)} onDevolucion={setDevolucionDe} />
        )}
        {pestana === 'datos' && <PestanaDatos operador={operador} puedeEditar={permisos.editar} campoFoco={campoFoco} />}
      </section>

      <ModalContacto
        abierto={contactoAbierto}
        operador={operador}
        puedeEditar={permisos.editar}
        onCerrar={() => setContactoAbierto(false)}
        onEditar={() => { setContactoAbierto(false); revisarDatos('contactoEmergencia'); }}
      />
      {seguimientoDe && (
        <PanelSeguimiento
          key={seguimientoDe.id}
          incidencia={aIncidenciaCentro(ficha.incidencias.find((i) => i.id === seguimientoDe.id) ?? seguimientoDe)}
          puedeEditar={permisos.editar}
          versionDatos={versionDatos}
          alCerrar={() => setSeguimientoDe(null)}
        />
      )}
      <ModalPrestamo abierto={prestamoAbierto} operador={operador} onCerrar={() => setPrestamoAbierto(false)} />
      <ModalDevolucion prestamo={devolucionDe} onCerrar={() => setDevolucionDe(null)} />
      <ModalViaje viaje={viajeVisto} eventos={ficha.bitacora} onCerrar={() => setViajeVisto(null)} />
      <PanelNuevaIncidencia
        abierto={nuevaIncidencia}
        operador={operadorIncidencia}
        catalogos={catalogos}
        onCerrar={() => setNuevaIncidencia(false)}
        onGuardada={(r) => { setResaltada(r.id); irA('incidencias'); }}
      />
    </main>
  );
}
