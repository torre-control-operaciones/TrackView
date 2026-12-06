-- PASO 04 - Imp_incidencias: la unica tabla de incidencias
-- Los encabezados son los mismos del CSV y de la captura de la app.
-- No hay tabla intermedia ni mapa. Se puede repetir.
reset role;

create table if not exists public.imp_incidencias (
  id uuid primary key default gen_random_uuid(),
  "OPERADOR" text,
  "NO. EMPLEADO" text,
  "FECHA" text,
  "HORA" text,
  "INCIDENCIA" text,
  "UNIDAD" text,
  "REMOLQUE 1" text,
  "REMOLQUE 2" text,
  "UBICACION" text,
  "COORDENADAS" text,
  "TIPO DE CONTACTO" text,
  "REPORTANTE" text,
  "¿OP CONTESTO?" text,
  "COMENTARIOS" text,
  "NO. DE SINIESTRO" text,
  "AJUSTADOR" text,
  "RESPONSABILIDAD" text,
  "CARGO A CUENTA DE" text,
  estatus text not null default 'abierta',
  causa_raiz text not null default '',
  accion_correctiva text not null default '',
  validacion_supervisor text not null default '',
  id_operador text,
  id_externo text,
  creado_en timestamptz not null default now(),
  creado_por uuid default auth.uid(),
  actualizado_en timestamptz,
  actualizado_por uuid
);

select count(*) as incidencias from public.imp_incidencias;
