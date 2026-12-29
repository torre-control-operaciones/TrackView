# SEGURIDAD PATRIMONIAL

Aplicación web de control de operación, incidencias y flota de tráileres.
Next.js (App Router) · TypeScript · Tailwind CSS v4 · Lucide Icons · dos proyectos de Supabase.

> La versión anterior (exportación estática a GitHub Pages) está respaldada en la rama
> `respaldo-version-anterior`.

## Arquitectura

```
app/                      Rutas (App Router). Fase 1: layout + página base.
lib/supabase/
  config.ts               Lectura y validación de variables de entorno
  operacion.ts            supabaseOperacion · cliente con sesión (RLS) + admin (service_role)   [server-only]
  flota.ts                supabaseFlotaStorage · cliente service_role + URLs firmadas de Storage [server-only]
  navegador.ts            Cliente de navegador de Operación (login / tiempo real)
lib/services/             Capa de servicios unificada (cruces entre proyectos)  →  importar desde lib/services
lib/types/                Filas con nombres exactos de columnas + modelos de dominio
lib/utils/                claves.ts (llaves de cruce) · geo.ts (mapa de México, rescatado)
proxy.ts                  Renueva la sesión de Supabase en cada petición
supabase/                 Scripts SQL de la Fase 1
referencias/              Diseños de referencia (no se modifican)
```

### Cruces de datos

| Llave | Tablas |
|---|---|
| `NO. EMPLEADO` | `INCIDENCIAS`, `MATERIAL`, `OPERADORES`, `viajes.no_empleado`, `bitacora_eventos.no_empleado`, `UNIDADES.operador_no_empleado` (Flota) |
| `UNIDAD` → `ECO` | `INCIDENCIAS."UNIDAD"` → `UNIDADES."ECO"` (Flota) |
| `REMOLQUE 1` / `REMOLQUE 2` → `ECO` | `INCIDENCIAS` → `REMOLQUES."ECO"` (Flota) |

Las llaves se normalizan (`lib/utils/claves.ts`): `"024"`, `"24"`, `"24.0"` → `24`; `"T-204"`, `"t 204"`, `"T-0204"` → `T204`.

### Seguridad

- El inicio de sesión y los permisos (`PERFILES`) viven en **supabaseOperacion**; ahí las consultas usan la sesión del usuario (RLS) para que `auth.uid()` llegue a los triggers de folio y auditoría.
- **supabaseFlotaStorage** no tiene usuarios: se consulta solo desde el servidor con `SUPABASE_FLOTA_SERVICE_ROLE_KEY` después de validar la sesión. RLS activo sin políticas: la llave anon no lee datos.
- Las llaves `service_role` nunca llevan prefijo `NEXT_PUBLIC_` y los módulos que las usan importan `server-only`.
- Toda alta/edición pasa por `requerirContexto('editar')` (confirmar la recepción de un turno, por `'recibir'`: también coordinador, supervisor y jefe); la auditoría se registra con triggers en `auditoria_eventos` (solo lectura para administradores).

## Instalación

1. `cp .env.example .env.local` y completa las 6 variables.
2. Supabase → proyecto **Operación** → SQL Editor → ejecuta `supabase/limpieza_y_migracion_p1.sql`.
3. Supabase → proyecto **Flota** → SQL Editor → ejecuta `supabase/limpieza_y_migracion_p2.sql`.
4. Supabase → proyecto **Operación** → SQL Editor → ejecuta `supabase/realtime_centro_control_p1.sql`
   (publica `INCIDENCIAS`, `SEGUIMIENTOS` y `entregas_turno` en tiempo real).
5. Supabase → proyecto **Operación** → SQL Editor → ejecuta `supabase/entregas_turno_proteccion_p1.sql`
   (conserva intacto el registro original de cada entrega de turno).
6. Supabase → proyecto **Operación** → SQL Editor → ejecuta `supabase/administrar_y_reglas_tiempo.sql`
   (regla de tiempo por tipo de incidencia, `"PERFILES".secciones` y estados por tipo para el módulo Administrar).
7. Supabase → proyecto **Operación** → SQL Editor → ejecuta, en este orden: `realtime_bitacoras_p1.sql`,
   `entregas_turno_dos_turnos.sql`, `cerrar_seguimiento_incidencias.sql`, `reglas_transferencia.sql`,
   `ia_analisis_diario.sql`, `perfiles_areas_incidencias.sql`, `plantillas_reporte.sql`, `situaciones_incidencia.sql`,
   `tiempos_area.sql`, `expediente_medico.sql`, `reporta_nombre_y_cierre.sql` y `area_tipo_incidencia.sql` (carpeta `supabase/`).
8. **Al final, siempre:** `supabase/seguridad_p1.sql` y `supabase/correcciones_auditoria.sql` y
   `supabase/recepcion_turno_roles.sql` (en ese orden) en **Operación**, y
   `supabase/seguridad_p2.sql` en **Flota** (permisos definitivos; repítelos si vuelves a ejecutar otro script).
9. `npm install && npm run dev`

Los demás scripts reparan bases ya existentes y no se usan en una instalación nueva: `crear_tabla_viajes.sql`,
`corregir_funciones_perfiles.sql`, `corregir_errores_postgres.sql`, `permisos_service_role_p1.sql`,
`corregir_prestamos_material.sql`,
`tipos_sin_seguimiento.sql` y `cerrar_incidencias_abiertas.sql` (este último **cierra todas las incidencias abiertas**).

Todos los scripts corren en una transacción (si algo falla no se aplica nada) y se pueden repetir
sin duplicar cambios. Los de la Fase 1 validan además que las tablas existan con el nombre exacto.

Paleta de colores: [`docs/PALETA.md`](./docs/PALETA.md).
