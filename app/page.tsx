import {
  ArrowLeftRight, ChartLine, ClipboardList, House, ShieldCheck, TriangleAlert, Truck
} from 'lucide-react';

/**
 * Fase 1: estructura base. Las pantallas (Centro de control, Entrega de turno,
 * Bitácoras, Incidencias, Unidades y Análisis) se construyen en las siguientes
 * fases sobre lib/services.
 */
const MODULOS = [
  { nombre: 'Centro de control', icono: House },
  { nombre: 'Entrega de turno', icono: ArrowLeftRight },
  { nombre: 'Bitácoras', icono: ClipboardList },
  { nombre: 'Incidencias', icono: TriangleAlert },
  { nombre: 'Unidades', icono: Truck },
  { nombre: 'Análisis', icono: ChartLine }
];

export default function Inicio() {
  return (
    <div className="flex min-h-screen">
      <aside className="flex w-60 flex-col bg-gradient-to-b from-lateral-950 to-lateral-900 px-3 py-5 text-white">
        <div className="mb-8 flex items-center gap-3 px-2">
          <span className="grid size-10 place-items-center rounded-xl bg-marca-500">
            <ShieldCheck className="size-5" aria-hidden />
          </span>
          <span className="text-[15px] font-semibold leading-tight">Seguridad<br />Patrimonial</span>
        </div>
        <nav className="space-y-1">
          {MODULOS.map(({ nombre, icono: Icono }, i) => (
            <span
              key={nombre}
              className={`flex items-center gap-3 rounded-lg px-3 py-2.5 text-sm ${
                i === 0 ? 'border border-lateral-borde bg-lateral-activo' : 'text-white/85'
              }`}
            >
              <Icono className="size-[18px]" aria-hidden />
              {nombre}
            </span>
          ))}
        </nav>
      </aside>

      <main className="flex-1 p-8">
        <h1 className="text-3xl font-bold">Centro de control</h1>
        <p className="mt-1 text-tinta-suave">Fase 1 · Base de datos, clientes de Supabase y capa de servicios.</p>
        <div className="mt-6 grid max-w-3xl grid-cols-2 gap-4 md:grid-cols-4">
          <div className="rounded-tarjeta border border-borde bg-superficie p-4">
            <p className="text-xs font-semibold uppercase text-tinta">Abiertas</p>
          </div>
          <div className="rounded-tarjeta border border-critico-borde bg-critico-fondo p-4">
            <p className="text-xs font-semibold uppercase text-critico-texto">Críticas</p>
          </div>
          <div className="rounded-tarjeta border border-alerta-borde bg-alerta-fondo p-4">
            <p className="text-xs font-semibold uppercase text-alerta-texto">En seguimiento</p>
          </div>
          <div className="rounded-tarjeta border border-exito-borde bg-exito-fondo p-4">
            <p className="text-xs font-semibold uppercase text-exito-texto">Atendidas</p>
          </div>
        </div>
      </main>
    </div>
  );
}
