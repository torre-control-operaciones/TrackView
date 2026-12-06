-- PASO 01 de 13 - Seguridad Patrimonial
-- Pegar en un New query vacio y dar Run. Sin DROP.
reset role;

create table if not exists public.perfiles ( id uuid primary key references auth.users(id) on delete cascade, nombre text not null, rol text not null check (rol in ('coordinador','supervisor','gerencia')), region text not null default 'Todas', activo boolean not null default true, creado_en timestamptz not null default now() );

create or replace function public.es_activo() returns boolean language sql stable security definer set search_path = public as $$ select exists ( select 1 from public.perfiles p where p.id = auth.uid() and p.activo = true ); $$;

create or replace function public.es_rol(p_rol text) returns boolean language sql stable security definer set search_path = public as $$ select exists ( select 1 from public.perfiles p where p.id = auth.uid() and p.activo = true and p.rol = p_rol ); $$;

grant execute on function public.es_activo() to authenticated;

grant execute on function public.es_rol(text) to authenticated;

create table if not exists public.operadores ( id text primary key, nombre text not null, unidad text, semaforo text not null default 'verde' check (semaforo in ('verde','amarillo','rojo')), puntaje integer not null default 100, incidencias_mes integer not null default 0, ultima_incidencia date, abiertas integer not null default 0, material text not null default 'Al corriente', telefono text, contacto text, parentesco text, base text, creado_en timestamptz not null default now(), creado_por uuid default auth.uid() );

create table if not exists public.unidades ( id_eco text primary key, proveedor text, marca text, modelo text, n_serie text, n_motor text, placas text, poliza text, vigencia date, ae text, servidor_gps text, estatus text not null default 'Activa', foto text, creado_en timestamptz not null default now(), creado_por uuid default auth.uid() );

create table if not exists public.camaras ( id uuid primary key default gen_random_uuid(), id_eco text not null unique references public.unidades(id_eco), operador text, visibilidad_s40 text, visibilidad_s41 text, visibilidad_s42 text, visibilidad_s43 text, visibilidad_s44 text, visibilidad_s45 text, visibilidad_s46 text, porcentaje numeric not null default 0, creado_en timestamptz not null default now(), creado_por uuid default auth.uid() );

create table if not exists public.eventos_velocidad ( id uuid primary key default gen_random_uuid(), id_externo text unique, id_operador text references public.operadores(id), operador text, unidad text, region text not null default 'Todas', fecha timestamptz not null default now(), tipo text, velocidad_max numeric, lat double precision, lng double precision, creado_en timestamptz not null default now(), creado_por uuid default auth.uid() );
