/**
 * Centro de control (pendiente de construir). La barra lateral vive en
 * app/(panel)/layout.tsx.
 */
export default function CentroDeControl() {
  return (
    <>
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
    </>
  );
}
