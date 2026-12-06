-- PASO 02 de 13 - Seguridad Patrimonial
-- Pegar en un New query vacio y dar Run. Sin DROP.
reset role;

create table if not exists public.incidencias ( id uuid primary key default gen_random_uuid(), id_externo text unique, id_operador text references public.operadores(id), operador text, unidad text, fecha timestamptz not null default now(), tipo text not null, corredor text, region text, lat double precision, lng double precision, estatus text not null default 'abierta' check (estatus in ('abierta','cerrada','cancelada')), causa_raiz text not null default '', accion_correctiva text not null default '', validacion_supervisor text not null default '', motivo_cancelacion text not null default '', creado_en timestamptz not null default now(), creado_por uuid default auth.uid(), actualizado_en timestamptz, actualizado_por uuid );

create table if not exists public.seguimientos ( id uuid primary key default gen_random_uuid(), id_incidencia uuid not null references public.incidencias(id), fecha_hora timestamptz not null default now(), coordinador text, canal text, contesto boolean not null default false, version_operador text not null default '', paso_protocolo text, cumple boolean not null default false, validacion text not null check (validacion in ('coincide','no_coincide','no_verificable')), siguiente_paso text, responsable text, fecha_limite timestamptz, creado_en timestamptz not null default now(), creado_por uuid default auth.uid() );

create table if not exists public.alertas_proveedor ( id uuid primary key default gen_random_uuid(), id_externo text unique, id_incidencia uuid references public.incidencias(id), fecha timestamptz not null default now(), tipo text, descripcion text, precision_txt text, creado_en timestamptz not null default now(), creado_por uuid default auth.uid() );

create table if not exists public.material ( id text primary key, descripcion text not null, estatus text not null default 'Disponible', creado_en timestamptz not null default now(), creado_por uuid default auth.uid() );

create table if not exists public.prestamos_material ( id uuid primary key default gen_random_uuid(), id_operador text references public.operadores(id), id_material text references public.material(id), entrega date, compromiso date, devolucion date, estatus text not null default 'Pendiente', creado_en timestamptz not null default now(), creado_por uuid default auth.uid() );

create table if not exists public.cat_tipos_incidencia ( codigo text primary key, descripcion text not null, critica boolean not null default false );

create table if not exists public.cat_corredores ( codigo text primary key, descripcion text not null, region text );

create table if not exists public.cat_parametros ( codigo text primary key, descripcion text not null, formula text not null, fuente text not null, meta numeric not null, peso numeric not null );
