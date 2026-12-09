# Guía de instalación · Sistema de Seguimiento (dos proyectos)

Todo se hace desde el navegador: **no hace falta instalar Node, npm ni herramientas locales**. El repositorio es público; por eso el SQL solo contiene estructura y catálogos, no datos personales.

URL final: `https://torre-control-operaciones.github.io/TrackView/`

> **Regla del esquema:** una sola tabla por conjunto de datos. Lo que subes desde la app cae en la misma tabla que la app lee. No hay tablas de importación paralelas.

---

## 1. Los dos proyectos de Supabase

La app trabaja con **dos proyectos** al mismo tiempo. La misma persona inicia sesión con el mismo usuario, correo y contraseña en ambos.

| Proyecto | Nombre sugerido | Qué alimenta |
| --- | --- | --- |
| 1 | **Seguimientos de KPI** | Dashboard · Cámaras, Dashboard · Estadías, Dashboard · Velocidad y Unidades |
| 2 | **Incidencias** | Operadores, Manivelas, Incidencias, Ficha 360, Scorecard y perfiles |

- `public.perfiles`, `cat_tipos_incidencia` y `seguimientos` viven en el proyecto **Incidencias**.
- El inicio de sesión se valida en **Incidencias** y luego se abre una segunda sesión en **KPI** con el mismo correo y contraseña.
- **Nunca** uses la clave `service_role` en la app ni en GitHub. Solo la clave pública (`publishable` o `anon`).

### Crear los proyectos

1. Entrar a `https://supabase.com` y abrir **Start your project**.
2. Crear la organización y el primer proyecto (**Seguimientos de KPI**).
3. Repetir para el segundo proyecto (**Incidencias**).
4. Elegir plan **Free**, la región más cercana y una contraseña de base de datos propia.
5. Esperar a que ambos proyectos estén **Active**.

> El plan gratuito puede pausar un proyecto tras **7 días sin actividad**. La interfaz avisa cuando una consulta tarda más de 4 segundos.

---

## 2. Instalar el SQL

Los archivos están en `supabase/2_proyectos/`. Cada uno pesa menos de 3 KB, empieza con `reset role;` y se puede repetir sin borrar datos.

En cada proyecto: **SQL Editor → New query**, pegar el archivo completo y pulsar **Run**. Esperar `Success` antes del siguiente.

### Proyecto 1 · Seguimientos de KPI

| Paso | Archivo | Qué hace |
| --- | --- | --- |
| KPI 01 | `kpi_01_permisos.sql` | RLS de `Camaras`, `Estadias`, `Unidades` y `Velocidades` |
| KPI 02 | `kpi_02_indices.sql` | Índices de búsqueda |
| KPI 03 | `kpi_03_storage_fotos.sql` | Bucket público `fotos-unidades` |
| KPI 04 | `kpi_04_verificacion.sql` | Verificación de solo lectura |

Las tablas operativas de KPI (`Camaras`, `Estadias`, `Unidades`, `Velocidades`) **ya existen** con los datos que cargaste. Estos pasos solo agregan permisos, índices y el bucket de fotos; no crean ni borran filas.

### Proyecto 2 · Incidencias

| Paso | Archivo | Qué hace |
| --- | --- | --- |
| INC 01 | `inc_01_perfiles.sql` | Tabla `perfiles`, roles y funciones de permisos |
| INC 02 | `inc_02_rpc_usuario.sql` | Login por usuario y función `correo_para_usuario` |
| INC 03 | `inc_03_catalogo.sql` | Catálogo `cat_tipos_incidencia` |
| INC 04 | `inc_04_seguimientos.sql` | Tabla `seguimientos` |
| INC 05 | `inc_05_incidencias_columnas.sql` | `id`, `estatus`, cierre y auditoría en `"Incidencias"` |
| INC 06 | `inc_06_operadores_contacto.sql` | Columna `CONTACTO` en `"Operadores"` |
| INC 07 | `inc_07_permisos_tablas.sql` | RLS de las tablas de Incidencias |
| INC 08 | `inc_08_usuarios.sql` | Perfiles de los cuatro usuarios |
| INC 09 | `inc_09_verificacion.sql` | Verificación de solo lectura |
| INC 10 | `inc_10_secciones.sql` | Secciones visibles por perfil |
| INC 11 | `inc_11_escalamiento.sql` | Áreas de escalamiento y catálogos de cierre |
| INC 12 | `inc_12_tiempo_atencion.sql` | Duración persistente de atención y opciones finales normalizadas |

Las tablas `"Operadores"`, `"Manivelas"` e `"Incidencias"` **ya existen** con tus datos; los pasos solo agregan las columnas internas que la app necesita. No se migran datos operativos.

> No ejecutes nada de `supabase/pasos/` ni de `supabase/_legacy/`: son el esquema anterior de un solo proyecto y quedan solo como referencia histórica.

---

## 3. Crear las cuentas de Auth en los dos proyectos

El login usa **usuario**, pero Supabase Auth guarda un **correo interno** por cuenta. La misma cuenta debe existir en **los dos proyectos** con el **mismo correo y la misma contraseña**.

En cada proyecto: **Authentication → Providers → Email**

1. Dejar **Email** habilitado.
2. Desactivar **Confirm email** (así la cuenta entra de inmediato).
3. **Allow new users to sign up**: déjalo activado si quieres que Melany cree cuentas desde **Usuarios y permisos**. Los perfiles nuevos nacen **inactivos** hasta que se activen.

Luego, en **Authentication → Users → Add user**, crear estas cuatro cuentas con la contraseña que tú elijas (la misma en ambos proyectos):

| Nombre | Usuario | Correo interno | Rol |
| --- | --- | --- | --- |
| Yair Cortes | `YAIRCO` | `coordinador@yaircortes.com` | Coordinador de Seguridad |
| Jose Cedillo | `CEDJOSE` | `coordinador@josecedillo.com` | Coordinador de Seguridad |
| Gilberto Monreal | `GILMONREAL` | `coordinador@gilbertomonreal.com` | Jefe de Seguridad |
| Melany Ortega | `MELORTEGA` | `desarrollador@melanyortega.com` | Desarrollador |

Después de crearlas en **Incidencias**, ejecutar **INC 08**. Ese paso copia los UUID reales desde `auth.users`, asigna usuario, rol, región y permisos, y deja los cuatro perfiles activos. **No inventa UUID ni contraseñas.**

> Si una cuenta todavía no existe, la última consulta de **INC 08** muestra `cuenta_auth = false` para ese correo. Créala y vuelve a correr el paso.

---

## 4. Obtener las URL y las claves públicas

En **cada** proyecto: **Project Settings → API**.

1. Copiar **Project URL**.
2. Copiar la clave pública (**anon public** o **publishable**).
3. **Nunca** copiar `service_role`.

| Proyecto | Variable | Valor |
| --- | --- | --- |
| KPI | `NEXT_PUBLIC_SUPABASE_KPI_URL` | URL del proyecto KPI |
| KPI | `NEXT_PUBLIC_SUPABASE_KPI_KEY` | Clave pública del proyecto KPI |
| Incidencias | `NEXT_PUBLIC_SUPABASE_INC_URL` | URL del proyecto Incidencias |
| Incidencias | `NEXT_PUBLIC_SUPABASE_INC_KEY` | Clave pública del proyecto Incidencias |

---

## 5. Subir el repositorio

1. Entrar a `https://github.com/new`.
2. Nombre del repositorio: **`TrackView`** (exacto, porque el `basePath` usa ese nombre).
3. Marcar **Public**.
4. **Add file → Upload files**.
5. Arrastrar todos los archivos y carpetas, excepto `node_modules`, `.next`, `out` y `*.tsbuildinfo`.
   - Incluir: `app/`, `components/`, `lib/`, `supabase/`, `.github/`, `public/.nojekyll`, `package.json`, `package-lock.json`, `next.config.ts`, `tsconfig.json`, `next-env.d.ts`, `.env.example`, `.gitignore`, `README.md` y `GUIA.md`.
6. Hacer commit en la rama `main`.

---

## 6. Configurar secretos y activar Pages

1. En el repositorio: **Settings → Secrets and variables → Actions → New repository secret**.
2. Crear los cuatro secretos del punto 4.
3. **Settings → Pages → Build and deployment**:
   - Source: **GitHub Actions**.
4. En **Actions**, confirmar que **Desplegar a GitHub Pages** termine en verde.
5. Abrir `https://torre-control-operaciones.github.io/TrackView/`.

> Si faltan los secretos, el sitio funciona en **modo demostración** con usuarios y datos de ejemplo en memoria. No usa datos reales.

---

## 7. Pruebas de seguridad (obligatorias antes de operar)

| Prueba | Cómo hacerla | Resultado esperado |
| --- | --- | --- |
| Sin sesión no se ve nada | Abrir la URL en incógnito | Aparece el acceso; no se muestran datos |
| Usuario inactivo no ve nada | Poner `activo = false` en `perfiles` e intentar entrar | Mensaje de usuario inactivo y sin datos |
| Solo lectura no escribe | Entrar con Gilberto e intentar capturar, prestar o editar | Los botones de escritura no aparecen |
| Los editores sí escriben | Entrar con Jose, Yair o Melany | Captura, préstamo y edición disponibles |
| Nadie borra seguimientos | Intentar `DELETE FROM public.seguimientos` | Falla: no hay política de borrado |
| Sin borrado operativo | Intentar `DELETE` en `Incidencias`, `Operadores`, `Manivelas` | Falla: no hay políticas de `DELETE` |
| Sin acceso anónimo | Con la clave pública sin sesión, consultar `"Incidencias"` | 0 filas o acceso denegado |
| Cierre completo | Cerrar una incidencia sin causa, acción o validación | El `UPDATE` falla por el `CHECK` |
| Foto visible | Abrir una unidad con `URL IMAGEN` | La imagen se ve en la lista y en el detalle |

Simulación rápida de RLS (sustituir `<UUID>` por el `id` real de `auth.users` de Incidencias):

```sql
reset role;
set role authenticated;
select set_config('request.jwt.claims', '{"sub":"<UUID>","role":"authenticated"}', false);
select count(*) as incidencias from public."Incidencias";
delete from public.seguimientos where id = (select id from public.seguimientos limit 1);
reset role;
```

---

## 8. Límites del plan gratuito y respaldo

- Base de datos: **500 MB por proyecto**.
- Archivos: **1 GB total / 50 MB por archivo**. Las fotos se comprimen en el navegador a **150 KB o menos** y se guardan en el bucket público `fotos-unidades` del proyecto KPI.
- Transferencia: **5 GB al mes**.
- Pausa tras **7 días sin actividad**.
- **Sin respaldos automáticos**. En **Respaldo**:
  - “Descargar todas las tablas” genera un CSV por tabla de los dos proyectos y registra la fecha.
  - Muestra “Último respaldo: hace X días” y avisa si pasan más de 7 días.
  - La importación carga directo en la tabla que elijas, sin tablas intermedias.

---

## 9. Qué es demostración y qué falta para datos reales

### Demostración
- Los datos de ejemplo en memoria cuando faltan las variables de entorno.
- Los usuarios locales de prueba.
- El **Dashboard · Seguimiento** usa los datos de ejemplo en memoria.

### Falta para operar con datos reales
1. Ejecutar el SQL de la sección 2 en los dos proyectos.
2. Crear las cuatro cuentas en **los dos** proyectos y correr **INC 08**.
3. Configurar los cuatro secretos `NEXT_PUBLIC_SUPABASE_*` y redesplegar.
4. Revisar que los cuatro perfiles tengan el rol y los permisos correctos (sección 13).
5. Hacer la tabla de pruebas de seguridad con los UUID reales antes de dar acceso a operación.

---

## 10. Cargar tus datos reales

La app lee y escribe directamente las tablas reales de cada proyecto. Lo que subes aparece de inmediato en Bitácoras, Unidades, Ficha 360 y los dashboards.

### Formas de cargar

1. **Dashboard · Incidencias → Subir CSV de incidencias** → `"Incidencias"` (proyecto Incidencias).
2. **Dashboard · Cámaras → Subir CSV de cámaras** → `"Camaras"` (proyecto KPI).
3. **Dashboard · Velocidad → Subir CSV de velocidades** → `"Velocidades"` (proyecto KPI).
4. **Respaldo → Importar** → `Incidencias`, `Estadías`, `Unidades`, `Cámaras` o `Velocidades`.
5. **Supabase → Table Editor → Import data from CSV** en la tabla correspondiente.

> Todas las cargas usan una **clave de negocio** para no duplicar: comparan la fila nueva contra lo que ya existe y solo actualizan las columnas que cambiaron. Las filas repetidas dentro del mismo archivo se ignoran.
>
> - **Incidencias**: operador, empleado, fecha, hora, tipo, unidad y ubicación. Un archivo sin columna `estatus` **no reabre** incidencias cerradas.
> - **Estadías**: unidad, operador, fecha y hora de inicio.
> - **Velocidades**: unidad, operador, fecha, hora y tipo.
> - **Cámaras**: `Unidad` (ECO). **Unidades**: `ECO`.
>
> Al terminar la carga, los dashboards y las listas vuelven a leer la tabla sin recargar la página. Lo mismo ocurre al guardar una incidencia, un seguimiento o una unidad desde la app: el evento interno `sp-datos-cambiados` refresca las gráficas al instante.

### Encabezados exactos

**Proyecto KPI · `"Unidades"`**

```text
ECO, PROVEEDOR, MARCA, MODELO, PLACAS, POLIZA, No. DE SERIE, No. MOTOR, T.P, Estatus, URL IMAGEN, URL DOCUMENTOS
```

`URL IMAGEN` acepta un enlace directo (`https://...`) o un enlace de Google Drive. La app lo muestra como imagen y lo actualiza al subir una foto desde Unidades.

**Proyecto KPI · `"Camaras"`**

```text
Unidad, Conductor principal, Visibilidad S40, Visibilidad S41, ..., Visibilidad S48
```

**Proyecto KPI · `"Estadias"`**

```text
Unidad, Operador, Estado, Latitud, Longitud,
Fecha Inicio, Hora Inicio, Fecha Fin, Hora Fin,
Duracion (h:mm), Duracion (min), % Autorizadas, % No Autorizadas
```

**Proyecto KPI · `"Velocidades"`**

```text
Fecha, Hora, Operador, Unidad, Velocidad, Latitud, Longitud
```

**Proyecto Incidencias · `"Incidencias"`** (columnas del reporte)

```text
OPERADOR, NO. EMPLEADO, FECHA, HORA, INCIDENCIA, UNIDAD, REMOLQUE 1, REMOLQUE 2,
UBICACION, COORDENADAS, TIPO DE CONTACTO, ¿OP CONTESTO?, COMENTARIOS,
NO. DE SINIESTRO, AJUSTADOR, RESPONSABILIDAD, CARGO A CUENTA DE
```

Columnas internas que agrega **INC 05**: `id`, `estatus`, `causa_raiz`, `accion_correctiva`, `validacion_supervisor`, `id_operador`, `id_externo`, `creado_en`, `creado_por`, `actualizado_en`, `actualizado_por`.

**Proyecto Incidencias · `"Operadores"`**

```text
NO. EMPLEADO, OPERADOR, TELEFONO, CONTACTO, PARENTESCO
```

**Proyecto Incidencias · `"Manivelas"`** (8 campos)

```text
OPERADOR, NO. EMPLEADO, FECHA DE PRESTAMO, CONDICIONES DEL PRESTAMO,
FECHA DE ENTREGA, CONDICIONES DE LA ENTREGA, ESTATUS, COMENTARIOS
```

`ESTATUS` solo acepta `Prestamo`, `Entregado` o `Reposicion`.

### Reglas de captura

- Las fechas pueden venir como `AAAA-MM-DD`, ISO o serial de Excel; la app las interpreta.
- `COORDENADAS` debe ser un par `lat, lng` dentro de México. Si no, el mapa estima la ubicación con `UBICACION`.
- Los nombres de operadores se guardan **tal como se capturan**; en los dashboards se muestran en MAYÚSCULAS.
- `"Operadores"."NO. EMPLEADO"` es el número de empleado (texto). Se pueden crear desde Bitácoras → **Nuevo operador → Crear**.
- El scorecard compara el número de empleado sin ceros a la izquierda (`00412` = `412`), igual que la vinculación.
- `seguimientos.id_incidencia` guarda el `id` de la fila de `"Incidencias"` como texto.

### 10.1 Cómo se calculan los dashboards

- **Periodo**: los filtros 30 / 90 / 365 días son ventanas móviles que incluyen hoy. El rango personalizado compara fechas `AAAA-MM-DD` sin ajustes de zona horaria.
- **Dashboard · Incidencias**: todos los gráficos salen de las mismas filas filtradas. El comparativo anual toma el año más reciente del historial filtrado (corredor y tipo) contra el año anterior, mes por mes.
- **Dashboard · Cámaras**: el `% Visibilidad` global es `semanas destapadas ÷ total de semanas × 100`; una semana cuenta como destapada cuando su estado es `Cubierta`. La tarjeta **Semana** muestra las unidades sin visibilidad en la última semana.
- **Dashboard · Estadías**: la gráfica de paradas no autorizadas combina las banderas de la tabla (`No Autorizadas`, `% No Autorizadas`, `% Autorizadas` menor a 99.5, total mayor a autorizadas, o estado con texto "no autorizada") con las incidencias de tipo parada no autorizada o desvío.
- **Dashboard · Seguimiento** (antes Proveedor): une incidencias y seguimientos. Una incidencia está **escalada** cuando sigue abierta, el operador no contestó (`¿OP CONTESTO?`) y no tiene seguimiento ni cierre. También muestra quién reporta, quién atiende, abiertas/cerradas y respuesta del operador.

---

## 11. Mapa de calor geográfico

El mapa usa **Leaflet 1.9.4 + leaflet.heat 1.0.0** empaquetados localmente. Solo pide los mosaicos públicos de **Esri**.

- Coordenadas: usa `COORDENADAS` cuando es un par válido dentro de México; si no, estima desde `UBICACION` con el diccionario de `lib/geo.ts`.
- Los IDs numéricos en `COORDENADAS` se ignoran.
- Los filtros de Incidencias son **30 días / 90 días / 12 meses / Personalizado**, **Corredor** y **Tipo de incidencia**.
- Si el fondo no carga, revisar que la CSP de `app/layout.tsx` incluya `https:` en `img-src` (permite los mosaicos de Esri, las fotos de Supabase y los enlaces de Google Drive).

---

## 12. Captura desde Bitácoras

- **Nuevo operador** despliega **Crear**, **Subir CSV** y **Vincular incidencias**.
- **Crear** captura **Nombre del operador** y **Número de empleado**; el número se guarda en `"NO. EMPLEADO"`.
- **Subir CSV** acepta `OPERADOR,NO. EMPLEADO` y agrega solo números nuevos.
- **Vincular incidencias** enlaza las incidencias sin número de empleado por nombre o por número; ignora acentos, mayúsculas y el orden.
- **Incidencia** abre el modal de captura; guarda directo en `"Incidencias"` con `estatus = 'abierta'`.
  - Campos: fecha, hora, concepto, unidad, remolque 1, remolque 2, ubicación, coordenadas, ¿contestó?, quien reporta y comentarios.
  - **Unidad**, **Remolque 1** y **Remolque 2** se capturan en la misma línea.
  - **¿Contestó?** es una casilla: marcada guarda `SI`, en blanco guarda `NO`.
  - **Quien reporta** ofrece `SIS`, `Sodisa`, `Operador` y `Externo`.
- **Préstamo de material** trabaja con los 8 campos de `"Manivelas"`.
  - Sin préstamos previos muestra el formulario: operador, no. empleado, fecha del préstamo, condiciones (Buena/Media/Mala), estatus, comentario.
  - Si hay un préstamo vigente muestra la leyenda para **cancelar el préstamo vigente** (registra devolución con fecha, condiciones, estatus `Entregado` y botón **Registrar devolución**) o **realizar un nuevo préstamo** (confirma el estatus anterior como `Entregado` o `Reposicion` con cargo al operador).
  - **Seguimiento de Préstamos registrados** muestra los últimos 3 movimientos.
- **Editar** guarda teléfono, contacto de emergencia y parentesco en `"Operadores"`.
- **Corredores críticos → Incidencias activas** lista a los operadores con incidencias sin cerrar; al hacer clic abre el modal de cierre con causa raíz, acción correctiva y validación del coordinador, el mismo flujo del botón **Cerrar incidencia** de la Ficha 360.
- **Ficha 360** muestra los campos adicionales que ya existen en `"Operadores"` (fecha de ingreso, fecha de nacimiento, CURP, RFC, etc.), ya no muestra **Base** y el scorecard se llama **Scorecard de 30 días**.
- Los iconos de escritura solo aparecen con **Agregar y modificar**.

---

## 12.1 Unidades: alta manual, CSV y edición

- El botón **Nueva unidad** despliega **Crear manualmente** y **Subir CSV**, disponible tanto para tractos como para remolques.
- **Crear manualmente** captura ECO, T.P, proveedor, estatus, marca, modelo, no. de serie, no. de motor, placas, póliza y URL de documentos. Si el ECO ya existe, actualiza esa unidad; si no, la agrega.
- **Subir CSV** usa el mismo formato de encabezados de la sección 10: agrega solo ECO nuevos, actualiza solo las filas con cambios y nunca duplica.
- El icono de lápiz en cada fila (y el botón **Editar** dentro del detalle) abre la edición de la unidad. El ECO no se modifica al editar.

---

## 13. Usuarios y permisos

Los permisos viven en `public.perfiles` del proyecto **Incidencias** y se aplican en la interfaz y en RLS.

| Usuario | Rol | Región | Agregar / modificar | Respaldos | Administrar usuarios |
| --- | --- | --- | --- | --- | --- |
| Yair Cortes (`YAIRCO`) | Coordinador de Seguridad | Todas | Sí | No | No |
| Jose Cedillo (`CEDJOSE`) | Coordinador de Seguridad | Todas | Sí | No | No |
| Gilberto Monreal (`GILMONREAL`) | Jefe de Seguridad | Todas | No (solo ver) | No | No |
| Melany Ortega (`MELORTEGA`) | Desarrollador | Todas | Sí | Sí | Sí |

- **INC 08** asigna esos permisos y define el **usuario** de acceso.
- El login es con **usuario**, no con correo. Si la persona escribe su correo, la app también lo acepta.
- Las cuentas creadas desde la app usan el correo interno `usuario@trackview.local`; se crean en los dos proyectos con la misma contraseña.
- **Usuarios y permisos** aparece solo con **Administrar usuarios**. Ahí Melany puede dar de alta, editar rol/regiones/permisos, activar o desactivar y administrar los tipos de incidencia.
- Dar de baja **no borra la cuenta de Auth**: solo deja el perfil inactivo (`activo = false`).
- **INC 07** es el candado del servidor: solo los perfiles activos con **Agregar y modificar** pueden insertar o actualizar en Incidencias. Gilberto únicamente puede leer.

---

## 14. Esquema por proyecto

### Proyecto 1 · Seguimientos de KPI

| Tabla | Uso | Columnas principales |
| --- | --- | --- |
| `"Camaras"` | Dashboard · Cámaras | `Unidad`, `Conductor principal`, `Visibilidad S40`…`S48`, `Porcentaje` |
| `"Estadias"` | Dashboard · Estadías | `Unidad`, `Operador`, `Estado`, `Latitud`, `Longitud`, `Fecha Inicio`, `Hora Inicio`, `Fecha Fin`, `Hora Fin`, `Duracion (h:mm)`, `Duracion (min)`, `Autorizadas`, `No Autorizadas`, `% Autorizadas`, `% No Autorizadas`, `Total` |
| `"Unidades"` | Contenedor Unidades | `ECO`, `PROVEEDOR`, `MARCA`, `MODELO`, `PLACAS`, `POLIZA`, `No. DE SERIE`, `No. MOTOR`, `T.P`, `Estatus`, `URL IMAGEN`, `URL DOCUMENTOS` |
| `"Velocidades"` | Dashboard · Velocidad | `Fecha`, `Hora`, `Operador`, `Unidad`, `Velocidad`, `Latitud`, `Longitud` |

### Proyecto 2 · Incidencias

| Tabla | Uso | Columnas principales |
| --- | --- | --- |
| `"Incidencias"` | Dashboard · Incidencias, Seguimiento, Bitácoras, Ficha 360, Scorecard | Columnas del reporte + `id`, `estatus`, cierre y auditoría |
| `"Operadores"` | Personas y búsquedas | `NO. EMPLEADO`, `OPERADOR`, `TELEFONO`, `CONTACTO`, `PARENTESCO` |
| `"Manivelas"` | Préstamo de material | Las 8 columnas operativas |
| `perfiles` | Accesos, roles, regiones y permisos | `id` (UUID de Auth), `nombre`, `usuario`, `rol`, `region`, `regiones`, `activo`, permisos |
| `cat_tipos_incidencia` | Tipos del formulario | `codigo`, `descripcion`, `critica` |
| `seguimientos` | Dashboard · Seguimiento, cierre y línea de tiempo | `id_incidencia`, `fecha_hora`, coordinador, protocolo, cierre |

No existen tablas de importación paralelas. Cada tabla es la definitiva.

---

## 15. Publicar esta versión

Sube a GitHub los archivos modificados: `components/`, `lib/`, `app/globals.css`, `.env.example`, `.github/workflows/deploy.yml`, `GUIA.md` y la carpeta `supabase/2_proyectos/` completa. Después espera a que el workflow de Pages termine en verde y abre la URL final con **Ctrl+F5**.

> La carpeta `supabase/pasos/` y `supabase/_legacy/` son solo referencia histórica del esquema anterior de un solo proyecto. No se ejecutan en la instalación nueva.
