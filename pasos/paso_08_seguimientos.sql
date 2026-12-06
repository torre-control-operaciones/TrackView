-- PASO 08 - Seguimientos: linea de tiempo y cierre de incidencias
-- id_incidencia se guarda como texto para aceptar cualquier id real.
-- No hay llaves foraneas hacia tablas que ya no existen. Se puede repetir.
reset role;

create table if not exists public.seguimientos (
  id uuid primary key default gen_random_uuid(),
  id_incidencia text not null,
  fecha_hora timestamptz not null default now(),
  coordinador text,
  canal text,
  contesto boolean not null default false,
  version_operador text not null default '',
  paso_protocolo text,
  cumple boolean not null default false,
  validacion text not null default 'no_verificable'
    check (validacion in ('coincide','no_coincide','no_verificable')),
  siguiente_paso text,
  responsable text,
  fecha_limite timestamptz,
  tipo text not null default 'seguimiento',
  causa_raiz text not null default '',
  accion_correctiva text not null default '',
  validacion_supervisor text not null default '',
  creado_en timestamptz not null default now(),
  creado_por uuid default auth.uid()
);

select count(*) as seguimientos from public.seguimientos;
