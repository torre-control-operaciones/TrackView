# Graph Report - TrackView  (2026-12-21)

## Corpus Check
- 189 files · ~123,231 words
- Verdict: corpus is large enough that graph structure adds value.
- Unclassified: 2 file(s) not represented in the graph (top: .example 1, (none) 1)

## Summary
- 1700 nodes · 5729 edges · 88 communities (62 shown, 26 thin omitted)
- Extraction: 98% EXTRACTED · 2% INFERRED · 0% AMBIGUOUS · INFERRED: 115 edges (avg confidence: 0.9)
- Token cost: 42,095 input · 11,157 output

## Community Hubs (Navigation)
- Administración (UI y acciones)
- Ficha 360 del operador
- Guardias API y respuestas
- Página de análisis
- Rutas API de archivos
- Cálculos de análisis operativo
- Mapa de calor
- Layout y sesión
- Módulo de unidades
- Bitácoras y catálogos
- Servicio de bitácora y flota
- Análisis por IA (patrones)
- Servicio de análisis
- Seguimientos de incidencias
- Entrega de turno
- Formato de auditoría
- Base de servicios y caché
- Centro de control (UI)
- Geocodificación
- Asistente: búsquedas
- Registro de cambios en bitácora
- Dictamen de siniestros
- Capturas: Ficha 360 y bitácoras
- Página centro de control
- API asistente global
- Login/logout y config
- Análisis de seguimiento
- Asistente: modelo IA
- Servicio de incidencias
- SQL: migración p1
- Config TypeScript
- SQL: seguridad perfiles
- Pantallas de carga
- Nueva incidencia: datos
- Tabla de bitácoras
- Filtros operativos
- Estado de módulos
- Servicio de viajes
- SQL: cierre de incidencias
- Login y límite de intentos
- Nueva incidencia: formulario
- Reglas de negocio
- Asistente: fuentes de datos
- Asistente: respuestas
- Cron de patrones
- Perfil de usuario
- Documentación
- Pantalla de login
- Tiempo por área
- Geometría y coordenadas
- SQL: entregas de turno
- Intérprete de preguntas
- Config de flota
- SQL: unidades y remolques
- SQL: auditoría
- Layout raíz y Next config
- Validación de incidencias
- SQL: utilidades de migración
- Formato de fechas
- SQL: tabla viajes
- Combobox
- Limitador de intentos
- Tipo Limitador
- SQL: seguimientos
- Captura: préstamo de material
- Captura: ficha de unidad
- SQL: catálogo de opciones
- SQL: operadores
- Cron Vercel
- Config PostCSS
- SQL: análisis IA diario
- Captura: centro de control
- Captura: entrega de turno
- Captura: bitácoras
- Captura: Ficha 360 resumen
- Captura: nueva incidencia
- Captura: lista de unidades

## God Nodes (most connected - your core abstractions)
1. `requerirContexto()` - 92 edges
2. `ErrorServicio` - 89 edges
3. `verificar()` - 53 edges
4. `next` - 45 edges
5. `react` - 45 edges
6. `invalidarCache()` - 42 edges
7. `claveEco()` - 40 edges
8. `calcularIncidencias()` - 39 edges
9. `registrarCambio()` - 38 edges
10. `cargarIndiceFlota` - 35 edges

## Surprising Connections (you probably didn't know these)
- `UI: Análisis Operativo (Dashboard)` --references--> `lib/utils/geo.ts`  [INFERRED]
  referencias/14-analisis-operativo.png → README.md
- `GET()` --indirect_call--> `analisisSeguimiento()`  [INFERRED]
  app/api/analisis/seguimiento/route.ts → lib/services/analisis-operativo.service.ts
- `CentroControl()` --indirect_call--> `compararIncidenciasRecientes()`  [INFERRED]
  components/centro-control/CentroControl.tsx → lib/utils/fechas.ts
- `construirFilas` --indirect_call--> `aIncidenciaCentro()`  [INFERRED]
  lib/services/tablero-bitacoras.service.ts → components/centro-control/tipos.ts
- `ModuloIncidencias()` --indirect_call--> `compararIncidenciasRecientes()`  [INFERRED]
  components/incidencias/ModuloIncidencias.tsx → lib/utils/fechas.ts

## Import Cycles
- None detected.

## Hyperedges (group relationships)
- **Supabase Integration Layer** — lib_supabase_operacion_ts, lib_supabase_flota_ts, lib_supabase_navegador_ts, proxy_ts [INFERRED 0.95]
- **Data Normalization & Cross-referencing** — lib_utils_claves_ts, lib_supabase_operacion_ts, lib_supabase_flota_ts [INFERRED 0.90]
- **Operator Management and Monitoring** — ficha_360_operador, informacion_del_operador_sidebar, bitacoras_modulo [INFERRED 0.85]
- **Operator 360 View Components** — bitacora_operador, viaje_actual, prestamo_material [INFERRED 0.90]
- **Operator Management and Incident Tracking** — ficha_360_operator, incidencias_module, bitacoras_module [INFERRED 0.90]
- **Operator Management Interface** — ficha_360_operator, bitacoras_module, viajes_submodule [INFERRED 0.90]
- **Operator Performance Metrics** — ficha_360_operador, indicadores_revision_operador, referencias_08_ficha360_evaluacion_png [INFERRED 0.95]
- **Operator Management Flow** — referencias_09_ficha360_material_operator_profile, referencias_09_ficha360_material_loan_management, referencias_09_ficha360_material_bitacoras [INFERRED 0.80]
- **Flujo de Gestión de Incidencias** — incidencias_modulo, incidencia_entidad, seguimiento_incidencia [INFERRED 0.95]
- **Unit Management Information** — unidad_t204, viaje_v093, seguridad_patrimonial_unidades [INFERRED 0.90]

## Communities (88 total, 26 thin omitted)

### Community 0 - "Administración (UI y acciones)"
Cohesion: 0.05
Nodes (96): accionCrearEstado(), accionCrearTipo(), accionCrearUsuario(), accionEditarEstado(), accionEditarTipo(), accionEditarUsuario(), accionEliminarEstado(), accionEliminarTipo() (+88 more)

### Community 1 - "Ficha 360 del operador"
Cohesion: 0.05
Nodes (99): metadata, PaginaFicha360(), Props, aFechaInput(), BarraAvance(), Dato(), Etiqueta(), fechaIncidencia() (+91 more)

### Community 2 - "Guardias API y respuestas"
Cohesion: 0.07
Nodes (90): cuentaOcultaPara(), esAdministradorApi(), ESTADO_HTTP, guardiaAdmin(), json(), leerJson(), mismoOrigen(), responder() (+82 more)

### Community 3 - "Página de análisis"
Cohesion: 0.05
Nodes (76): aBarras(), Aviso(), Busqueda, dynamic, enlacePestana(), metadata, PaginaAnalisis(), TopVisibilidad() (+68 more)

### Community 4 - "Rutas API de archivos"
Cohesion: 0.06
Nodes (58): dynamic, mismoOrigen(), POST(), TIPOS, dynamic, GET(), editarUnidadAccion(), leer() (+50 more)

### Community 5 - "Cálculos de análisis operativo"
Cohesion: 0.07
Nodes (49): claveDia(), calcularCamaras(), calcularEstadias(), lugarDe(), calcularIncidencias(), calcularVelocidad(), seleccion(), Calor (+41 more)

### Community 6 - "Mapa de calor"
Cohesion: 0.05
Nodes (48): CapaCalor(), CENTRO_MX, Encuadre(), GRADIENTE, MapaCalor(), PropsMapa, MarcadorMapa, PuntoMapa (+40 more)

### Community 7 - "Layout y sesión"
Cohesion: 0.08
Nodes (33): actualizarDatos(), cerrarSesion(), dynamic, LayoutPrincipal(), NOMBRES_ROL, rolVisible(), AsistenteGlobal(), Mensaje (+25 more)

### Community 8 - "Módulo de unidades"
Cohesion: 0.09
Nodes (30): EstadoFormUnidad, vistaPreviaUnidadAccion(), EstatusBadge(), ESTILOS, Campo(), FormUnidad(), Props, ValoresUnidad (+22 more)

### Community 9 - "Bitácoras y catálogos"
Cohesion: 0.18
Nodes (34): Bitacoras(), listarEventosBitacora(), enCache(), listarTiposIncidencia, requerirContexto(), obtenerFicha360(), obtenerFichaRemolque(), obtenerFichaUnidad() (+26 more)

### Community 10 - "Servicio de bitácora y flota"
Cohesion: 0.10
Nodes (33): texto(), FiltrosBitacora, NuevoEventoBitacora, IndiceFlota, FiltrosIncidencias, aIncidencia(), aRemolque(), DatosIncidencia (+25 more)

### Community 11 - "Análisis por IA (patrones)"
Cohesion: 0.09
Nodes (34): analisisCamaras(), analisisEstadias(), analisisIncidencias(), analisisVelocidad(), DatosCamaras, DatosEstadias, DatosVelocidad, META_VISIBILIDAD (+26 more)

### Community 12 - "Servicio de análisis"
Cohesion: 0.13
Nodes (31): campo(), claveColumna(), COLUMNAS_INCIDENCIA, estadiaNoAutorizada(), fechaFlexible(), FilaIncAnalisis, minutosDuracion(), numero() (+23 more)

### Community 13 - "Seguimientos de incidencias"
Cohesion: 0.16
Nodes (30): fallo(), historialSeguimientos(), nuevoSeguimiento(), opcionesPanelSeguimiento(), PanelSeguimiento(), registrar(), Resumen(), SiniestroAseguradora() (+22 more)

### Community 14 - "Entrega de turno"
Cohesion: 0.11
Nodes (30): Resultado, tokenTiempoReal(), confirmarRecepcion(), fallo(), registrarEntrega(), EntregaTurno(), recibir(), registrar() (+22 more)

### Community 15 - "Formato de auditoría"
Cohesion: 0.11
Nodes (32): TonoPildora, DefinicionEvento, esEventoCambio(), etiquetaColumna(), ETIQUETAS, EventoCambio, EVENTOS, fechaCorta() (+24 more)

### Community 16 - "Base de servicios y caché"
Cohesion: 0.10
Nodes (27): CodigoError, Pagina, TABLAS, CACHE, Entrada, global, leerNuevo(), podar() (+19 more)

### Community 17 - "Centro de control (UI)"
Cohesion: 0.13
Nodes (25): CentroControl(), ContenidoKpi(), ESTILO_KPI, IncidenciaConAlerta, Kpi(), KPI_FILTRO, KpiFiltro(), Selector() (+17 more)

### Community 18 - "Geocodificación"
Cohesion: 0.12
Nodes (28): ubicacionFlota(), cache, clave(), cola, consulta(), encolar(), enCurso, nominatim() (+20 more)

### Community 19 - "Asistente: búsquedas"
Cohesion: 0.20
Nodes (27): buscarFolio(), corto(), datos(), EJEMPLOS, estadoLicencia(), expedienteFolio(), expedienteOperador(), expedienteRemolque() (+19 more)

### Community 20 - "Registro de cambios en bitácora"
Cohesion: 0.18
Nodes (24): camposCambiados(), col(), sinIndefinidos(), registrarEventoBitacora(), actualizarUnidad(), leerIndiceFlota(), consultaIncidencias(), leer() (+16 more)

### Community 21 - "Dictamen de siniestros"
Cohesion: 0.23
Nodes (24): dictamenCosto(), legible(), responsabilidad(), siniestroValido(), Alcance, Fuentes, bloqueIndicadores(), construirContextoModelo() (+16 more)

### Community 22 - "Capturas: Ficha 360 y bitácoras"
Cohesion: 0.11
Nodes (23): Bitácora del operador, Bitácoras Module, Módulo de Bitácoras, Ficha 360 del Operador, Ficha 360 del Operador, Entidad Incidencia, Incidencias Module, Módulo de Incidencias (+15 more)

### Community 23 - "Página centro de control"
Cohesion: 0.18
Nodes (17): dynamic, GET(), CentroDeControl(), dynamic, dynamic, EntregaDeTurno(), dynamic, Incidencias() (+9 more)

### Community 24 - "API asistente global"
Cohesion: 0.15
Nodes (19): dynamic, GET(), maxDuration, POST(), autorizado(), dynamic, GET(), maxDuration (+11 more)

### Community 25 - "Login/logout y config"
Cohesion: 0.15
Nodes (18): dynamic, GET, MOTIVOS, POST, salir(), COOKIE_SEGURA, cookieSegura(), RUTA_LOGIN (+10 more)

### Community 26 - "Análisis de seguimiento"
Cohesion: 0.18
Nodes (16): analisisSeguimiento(), estadoDe(), leerIncs(), contesto(), claveTexto(), contar(), esCerrada(), esCritica() (+8 more)

### Community 27 - "Asistente: modelo IA"
Cohesion: 0.13
Nodes (18): alcanceDe(), responderAsistente(), tieneEntidades(), consultarModelo(), DiagnosticoProveedor, intentar(), Intento, llave() (+10 more)

### Community 28 - "Servicio de incidencias"
Cohesion: 0.15
Nodes (19): cerrarIncidencia(), claveTipo(), COLUMNAS_LISTA, crearIncidencia(), cruzarIncidencias(), DatosCierre, faltaColumnaTransferencia(), indiceTipos() (+11 more)

### Community 29 - "SQL: migración p1"
Cohesion: 0.16
Nodes (16): bitacora_incidencia_idx, bitacora_no_empleado_idx, bitacora_viaje_idx, fase1_estado, material_estatus_idx, material_no_empleado_idx, public.bitacora_eventos, public.sp_asignar_folio_incidencia() (+8 more)

### Community 30 - "Config TypeScript"
Cohesion: 0.11
Nodes (18): compilerOptions, allowJs, esModuleInterop, incremental, isolatedModules, jsx, lib, module (+10 more)

### Community 31 - "SQL: seguridad perfiles"
Cohesion: 0.17
Nodes (8): public.es_activo(), public.es_admin(), public.puede_editar(), public.sp_es_admin(), public.sp_es_desarrollador(), public.sp_perfil_es_desarrollador(), public.sp_puede_editar(), public.sp_usuario_activo()

### Community 32 - "Pantallas de carga"
Cohesion: 0.24
Nodes (8): Cargando(), Cargando(), Cargando(), Cargando(), Cargando(), Cargando(), Cargando(), EsqueletoModulo()

### Community 33 - "Nueva incidencia: datos"
Cohesion: 0.14
Nodes (15): PropsPanelNuevaIncidencia, DatosBase, CatalogosNuevaIncidencia, EnvioNuevaIncidencia, EstadoBitacora, ESTADOS_BITACORA, FilaBitacora, KpisBitacoras (+7 more)

### Community 34 - "Tabla de bitácoras"
Cohesion: 0.22
Nodes (11): metadata, ESTILO_ESTADO, Kpi(), PildoraEstado(), rutaFicha360(), TablaBitacoras(), TABLAS_TIEMPO_REAL, Vacio() (+3 more)

### Community 35 - "Filtros operativos"
Cohesion: 0.22
Nodes (12): fechaMx(), FiltrosOperativos(), aplicarOperador(), ir(), inicioCiclo(), inicioMes(), PRESETS, ValoresFiltros (+4 more)

### Community 36 - "Estado de módulos"
Cohesion: 0.22
Nodes (13): PropsCentroControl, IncidenciaCentro, EstadoModulo, estadoModulo(), ESTADOS_MODULO, IncidenciaModulo, ESTILO_KPI, Kpi() (+5 more)

### Community 37 - "Servicio de viajes"
Cohesion: 0.24
Nodes (14): aViaje(), actualizarViaje(), aFila(), avisarTablaFaltante(), crearViaje(), DatosViaje, FiltrosViajes, normalizarEcos() (+6 more)

### Community 38 - "SQL: cierre de incidencias"
Cohesion: 0.14
Nodes (12): public.sp_incidencia_cerrada_sin_seguimiento(), trg_incidencia_cerrada_sin_seguimiento, incidencias_creado_en_idx, incidencias_estatus_idx, incidencias_folio_uidx, incidencias_no_empleado_idx, incidencias_proximo_seg_idx, incidencias_remolque1_idx (+4 more)

### Community 39 - "Login y límite de intentos"
Cohesion: 0.22
Nodes (9): dynamic, noDisponible(), porIp, porUsuario, POST(), respuesta(), ipCliente(), rutaInternaSegura() (+1 more)

### Community 40 - "Nueva incidencia: formulario"
Cohesion: 0.26
Nodes (11): dos(), ErrorCampo(), esOperador(), Etiqueta(), fechaLocal(), Formulario(), camposUnidadRemolques(), err() (+3 more)

### Community 41 - "Reglas de negocio"
Cohesion: 0.18
Nodes (12): TEXTO_SOLO_REGISTRO, alertaSeguimiento(), CAMPOS_CALIDAD_OPERADOR, duracion(), EstadoDatoOperador, ResumenIncidencias, sinAcentos(), TEXTO_SEGUIMIENTO_FINALIZADO (+4 more)

### Community 43 - "Asistente: respuestas"
Cohesion: 0.32
Nodes (10): nf(), NO_DISPONIBLE(), responderConsulta(), resto(), seccionEntregas(), seccionMaterial(), seccionPatrones(), seccionSeguimientos() (+2 more)

### Community 44 - "Cron de patrones"
Cohesion: 0.24
Nodes (8): dynamic, GET(), limpiarStorageAnterior(), maxDuration, tokenValido(), generarPatronesProgramado(), almacen, ejecutarComoSistema()

### Community 45 - "Perfil de usuario"
Cohesion: 0.29
Nodes (11): ALIAS, buscarPerfil(), campo(), CriterioPerfil, lista(), llave(), normalizarPerfil(), ResultadoPerfil (+3 more)

### Community 46 - "Documentación"
Cohesion: 0.22
Nodes (7): lib/supabase/flota.ts, lib/supabase/navegador.ts, lib/supabase/operacion.ts, lib/utils/claves.ts, lib/utils/geo.ts, proxy.ts, UI: Análisis Operativo (Dashboard)

### Community 47 - "Pantalla de login"
Cohesion: 0.27
Nodes (7): AVISOS, Login(), metadata, Esquinas(), Estado, ESTADO_TEXTO, FormularioLogin()

### Community 48 - "Tiempo por área"
Cohesion: 0.44
Nodes (8): CajaTiempoArea(), TiempoAreaCompacto(), useAhora(), AREAS_TRANSFERENCIA_BASE, DatosTransferencia, EstadoTransferencia, estadoTransferencia(), textoDuracion()

### Community 49 - "Geometría y coordenadas"
Cohesion: 0.27
Nodes (9): coordDeUbicacion(), GEO_VIEW, GeoPoint, geoXY(), INDICE, mercY(), MEXICO_PATH, normaliza() (+1 more)

### Community 50 - "SQL: entregas de turno"
Cohesion: 0.27
Nodes (8): public.sp_entregas_turno_validar_turnos(), trg_entregas_turno_validar_turnos, entregas_una_pendiente_idx, public.sp_entregas_turno_proteger(), trg_entregas_turno_proteger, entregas_estatus_idx, entregas_fecha_idx, public.entregas_turno

### Community 51 - "Intérprete de preguntas"
Cohesion: 0.28
Nodes (8): ConsultaAsistente, Intencion, interpretarPregunta(), normalizar(), PALABRAS_VACIAS, RE, unico(), operadoresPorNombre()

### Community 52 - "Config de flota"
Cohesion: 0.31
Nodes (7): configFlota(), ConfigProyecto, validar(), BUCKET_DOCUMENTOS, BUCKET_FOTOS, rutaDeUrlPropia(), VIGENCIA_URL_FIRMADA_S

### Community 53 - "SQL: unidades y remolques"
Cohesion: 0.33
Nodes (6): public.sp_tocar_updated_at(), remolques_eco_idx, trg_unidades_updated_at, unidades_eco_idx, unidades_estatus_idx, unidades_operador_idx

### Community 54 - "SQL: auditoría"
Cohesion: 0.22
Nodes (6): auditoria_fecha_idx, auditoria_registro_idx, auditoria_usuario_idx, public.auditoria_eventos, public.sp_auditar(), trg_auditoria_inmutable

### Community 55 - "Layout raíz y Next config"
Cohesion: 0.25
Nodes (4): inter, metadata, nextConfig, next

### Community 56 - "Validación de incidencias"
Cohesion: 0.39
Nodes (7): guardar(), campo(), coordenadasValidas(), fechaValida(), mensajeDe(), registrarNuevaIncidencia(), OPCIONES_CONTESTO

### Community 58 - "Formato de fechas"
Cohesion: 0.32
Nodes (7): fecha(), fechaHoraCompletaOperacion(), fmtClaveDia, fmtDia, fmtFechaCompleta, fmtHora, horaOperacion()

### Community 59 - "SQL: tabla viajes"
Cohesion: 0.46
Nodes (7): public.sp_tocar_actualizado_en(), public.viajes, trg_viajes_actualizado, viajes_estatus_idx, viajes_no_empleado_idx, viajes_salida_idx, viajes_unidad_idx

### Community 60 - "Combobox"
Cohesion: 0.62
Nodes (7): Combobox(), abrir(), cerrar(), elegir(), elegirIndice(), teclear(), normalizar()

### Community 63 - "SQL: seguimientos"
Cohesion: 0.40
Nodes (4): public.sp_sincronizar_ultimo_seguimiento(), seguimientos_fecha_idx, seguimientos_incidencia_idx, trg_seguimientos_sincroniza

### Community 64 - "Captura: préstamo de material"
Cohesion: 0.50
Nodes (4): Bitácoras Module, Material Loan Management, Operator Profile (Ficha 360), UI Screenshot: Ficha 360 del operador - Material

### Community 65 - "Captura: ficha de unidad"
Cohesion: 0.67
Nodes (4): UI Screenshot: Ficha de unidad (Unit Profile), Unidades Module, Unidad T-204, Viaje V-093

## Knowledge Gaps
- **23 isolated node(s):** `lib/supabase/navegador.ts`, `lib/utils/claves.ts`, `proxy.ts`, `UI: Centro de Control`, `UI: Entrega de Turno` (+18 more)
  These have ≤1 connection - possible missing edges or undocumented components. (Counts symbols only; 359 node(s) total have ≤1 connection when file, concept and rationale nodes are included.)
- **26 thin communities (<3 nodes) omitted from report** — run `graphify query` to explore isolated nodes.

## Suggested Questions
_Questions this graph is uniquely positioned to answer:_

- **Why does `next` connect `Layout raíz y Next config` to `Administración (UI y acciones)`, `Ficha 360 del operador`, `Guardias API y respuestas`, `Página de análisis`, `Rutas API de archivos`, `Mapa de calor`, `Layout y sesión`, `Módulo de unidades`, `Seguimientos de incidencias`, `Entrega de turno`, `Página centro de control`, `Login/logout y config`, `Tabla de bitácoras`, `Filtros operativos`, `Login y límite de intentos`, `Nueva incidencia: formulario`, `Pantalla de login`, `Validación de incidencias`?**
  _High betweenness centrality (0.086) - this node is a cross-community bridge._
- **What connects `lib/supabase/navegador.ts`, `lib/utils/claves.ts`, `proxy.ts` to the rest of the system?**
  _23 weakly-connected nodes found - possible documentation gaps or missing edges._
- **Should `Administración (UI y acciones)` be split into smaller, more focused modules?**
  _Cohesion score 0.05172413793103448 - nodes in this community are weakly interconnected._
- **Why does `react` connect `Administración (UI y acciones)` to `Ficha 360 del operador`, `Página de análisis`, `Mapa de calor`, `Layout y sesión`, `Módulo de unidades`, `Bitácoras y catálogos`, `Seguimientos de incidencias`, `Entrega de turno`, `Base de servicios y caché`, `Centro de control (UI)`, `Registro de cambios en bitácora`, `Tabla de bitácoras`, `Filtros operativos`, `Estado de módulos`, `Nueva incidencia: formulario`, `Pantalla de login`, `Tiempo por área`?**
  _High betweenness centrality (0.056) - this node is a cross-community bridge._
- **Should `Ficha 360 del operador` be split into smaller, more focused modules?**
  _Cohesion score 0.05232106815711846 - nodes in this community are weakly interconnected._
- **Why does `ErrorServicio` connect `Guardias API y respuestas` to `Administración (UI y acciones)`, `Ficha 360 del operador`, `Página de análisis`, `Rutas API de archivos`, `Bitácoras y catálogos`, `Servicio de bitácora y flota`, `Seguimientos de incidencias`, `Entrega de turno`, `Base de servicios y caché`, `Asistente: búsquedas`, `Registro de cambios en bitácora`, `Página centro de control`, `API asistente global`, `Análisis de seguimiento`, `Asistente: modelo IA`, `Servicio de incidencias`, `Tabla de bitácoras`, `Servicio de viajes`, `Validación de incidencias`?**
  _High betweenness centrality (0.038) - this node is a cross-community bridge._
- **Should `Guardias API y respuestas` be split into smaller, more focused modules?**
  _Cohesion score 0.07292929292929293 - nodes in this community are weakly interconnected._