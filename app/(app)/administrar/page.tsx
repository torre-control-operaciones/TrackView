import { redirect } from 'next/navigation';
import {
  listarAreasAcceso, listarAreasTransferencia, listarEstadosConfigurados, listarHistorialCambios, listarPlantillasReporte, listarReglasTransferencia,
  listarSituaciones, listarTiposIncidencia, listarUsuarios, obtenerSesion
} from '@/lib/services';
import { MODULOS_APP, RUTA_INICIO, esCuentaPanelesPropios, esDesarrollador, esRolTotal } from '@/lib/auth/modulos';
import { PestanaEnlace } from '@/components/analisis/PestanaEnlace';
import { UsuariosAdmin } from '@/components/administrar/UsuariosAdmin';
import { MatrizAcceso } from '@/components/administrar/MatrizAcceso';
import { TiposIncidenciaAdmin } from '@/components/administrar/TiposIncidenciaAdmin';
import { EstadosIncidenciaAdmin } from '@/components/administrar/EstadosIncidenciaAdmin';
import { SituacionesAdmin } from '@/components/administrar/SituacionesAdmin';
import { HistorialCambios } from '@/components/administrar/HistorialCambios';
import { PlantillasReporteAdmin } from '@/components/administrar/PlantillasReporteAdmin';
import { ReglasTransferenciaAdmin } from '@/components/administrar/ReglasTransferenciaAdmin';

export const dynamic = 'force-dynamic';

const PESTANAS = [
  { clave: 'usuarios', titulo: 'Usuarios y permisos' },
  { clave: 'acceso', titulo: 'Acceso a paneles' },
  { clave: 'tipos', titulo: 'Tipos de incidencia y reglas de tiempo' },
  { clave: 'situaciones', titulo: 'Situaciones de incidencia' },
  { clave: 'estados', titulo: 'Estados por tipo' },
  { clave: 'historial', titulo: 'Historial de cambios' },
  { clave: 'transferencia', titulo: 'Reglas de transferencia' },
  { clave: 'plantillas', titulo: 'Plantillas de reporte' }
] as const;
type Pestana = (typeof PESTANAS)[number]['clave'];

type Busqueda = Promise<{ [k: string]: string | string[] | undefined }>;

/**
 * Módulo Administrar. El layout ya bloquea la ruta a quien no tiene acceso
 * (lib/auth/modulos.ts); aquí se vuelve a validar y cada acción lo exige en
 * la capa de servicios.
 */
export default async function Administrar({ searchParams }: { searchParams: Busqueda }) {
  const sesion = await obtenerSesion();
  if (!sesion?.permisos.administrar) redirect(RUTA_INICIO);

  const sp = await searchParams;
  const valor = Array.isArray(sp.pestana) ? sp.pestana[0] : sp.pestana;
  const pestana: Pestana = PESTANAS.some((p) => p.clave === valor) ? (valor as Pestana) : 'usuarios';

  const necesitaUsuarios = pestana === 'usuarios' || pestana === 'acceso';
  const transferencia = pestana === 'transferencia';
  const [usuarios, tipos, situaciones, estados, historial, reglas, areas, plantillas] = await Promise.all([
    necesitaUsuarios ? listarUsuarios() : Promise.resolve([]),
    ['tipos', 'situaciones', 'estados', 'plantillas'].includes(pestana) ? listarTiposIncidencia() : Promise.resolve([]),
    pestana === 'situaciones' ? listarSituaciones() : Promise.resolve([]),
    pestana === 'estados' ? listarEstadosConfigurados() : Promise.resolve([]),
    pestana === 'historial' ? listarHistorialCambios() : Promise.resolve([]),
    transferencia ? listarReglasTransferencia() : Promise.resolve([]),
    transferencia ? listarAreasTransferencia() : pestana === 'acceso' ? listarAreasAcceso() : Promise.resolve([]),
    pestana === 'plantillas' ? listarPlantillasReporte() : Promise.resolve([])
  ]);

  return (
    <main className="px-4 py-5 lg:px-5">
      <header>
        <h1 className="text-[30px] font-bold leading-tight tracking-tight">Administrar</h1>
        <p className="mt-0.5 text-[15px] text-tinta-suave">Usuarios, acceso a paneles, catálogos de incidencias, reglas de transferencia, plantillas de reporte e historial de cambios</p>
      </header>

      <nav aria-label="Secciones de Administrar" className="mt-5 flex flex-wrap gap-2">
        {PESTANAS.map((p) => (
          <PestanaEnlace key={p.clave} href={`/administrar?pestana=${p.clave}`} activa={p.clave === pestana}>
            {p.titulo}
          </PestanaEnlace>
        ))}
      </nav>

      <div className="mt-5">
        {pestana === 'usuarios' && (
          <UsuariosAdmin
            usuarios={usuarios}
            miId={sesion.usuarioId}
            soyTotal={esRolTotal(sesion.rol)}
            soyDesarrollador={esDesarrollador(sesion.rol)}
          />
        )}
        {pestana === 'acceso' && (
          <MatrizAcceso
            usuarios={usuarios}
            modulos={MODULOS_APP.map(({ clave, nombre }) => ({ clave, nombre }))}
            areas={areas}
            miId={sesion.usuarioId}
            soyPanelesPropios={esCuentaPanelesPropios(sesion)}
          />
        )}
        {pestana === 'tipos' && <TiposIncidenciaAdmin tipos={tipos} />}
        {pestana === 'situaciones' && <SituacionesAdmin tipos={tipos} situaciones={situaciones} />}
        {pestana === 'estados' && <EstadosIncidenciaAdmin tipos={tipos} estados={estados} />}
        {pestana === 'historial' && <HistorialCambios registros={historial} />}
        {transferencia && <ReglasTransferenciaAdmin tipos={reglas} areas={areas} />}
        {pestana === 'plantillas' && <PlantillasReporteAdmin plantillas={plantillas} tipos={tipos} />}
      </div>
    </main>
  );
}
