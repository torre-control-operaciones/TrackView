# Sistema de Seguimiento · Seguridad Patrimonial

Next.js (App Router, TypeScript) con exportación estática en GitHub Pages y dos proyectos de Supabase gratuito. El diseño base se migró sin cambios de tokens, clases ni estructura.

- URL: `https://torre-control-operaciones.github.io/TrackView/`
- Guía completa, paso a paso y 100% en navegador: [`GUIA.md`](./GUIA.md)
- SQL de instalación en pasos pequeños (menos de 3 KB cada uno): [`supabase/2_proyectos/`](./supabase/2_proyectos/)
- Dos proyectos:
  - **Seguimientos de KPI**: `Camaras`, `Estadias`, `Unidades`, `Velocidades`.
  - **Incidencias**: `Incidencias`, `Operadores`, `Manivelas`, `perfiles`, `cat_tipos_incidencia`, `seguimientos`.
- Una sola tabla por conjunto de datos. No hay tablas de importación separadas.
- Carga de datos reales desde CSV/Excel: [sección 10 de `GUIA.md`](./GUIA.md#10-cargar-tus-datos-reales)
- Variables públicas de ejemplo: [`.env.example`](./.env.example)

## Pantallas

1. Bitácoras
2. Ficha 360 del operador
3. Unidades
4. Dashboard Incidencias
5. Dashboard Cámaras
6. Dashboard Velocidad
7. Dashboard Estadías
8. Dashboard Proveedor (sin fuente de datos todavía)
9. Respaldo

## Arranque local (opcional)

Si se tiene Node instalado:

```bash
npm install
npm run dev
```

Sin las variables `NEXT_PUBLIC_SUPABASE_*` el sistema entra en **modo demostración**: `coordinador` o `gerencia`, contraseña `1234`.

## Seguridad

- Sin API routes, server actions, middleware ni SSR.
- RLS en las tablas de los dos proyectos; sin acceso anónimo a datos operativos.
- Históricos de solo agregar; sin `DELETE` en tablas operativas.
- CSP por meta, cierre por inactividad y texto saneado por React.
- Nunca se usa `service_role`.

Ver la tabla completa de pruebas en [`GUIA.md`](./GUIA.md#7-pruebas-de-seguridad-obligatorias-antes-de-operar).
