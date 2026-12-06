-- PASO 03 de 13 - Seguridad Patrimonial
-- Pegar en un New query vacio y dar Run. Sin DROP.
reset role;

create table if not exists public.evaluacion_proveedor ( id uuid primary key default gen_random_uuid(), mes date not null, region text not null default 'Todas', parametro_codigo text not null references public.cat_parametros(codigo), resultado numeric not null, creado_en timestamptz not null default now(), creado_por uuid default auth.uid(), unique (mes, region, parametro_codigo) );

create table if not exists public.auditoria ( id bigint generated always as identity primary key, tabla text not null, accion text not null, registro_id text not null, actor uuid, detalle jsonb, creado_en timestamptz not null default now() );

create index if not exists idx_camaras_eco on public.camaras(id_eco);

create index if not exists idx_velocidad_fecha on public.eventos_velocidad(fecha desc);

create index if not exists idx_velocidad_operador on public.eventos_velocidad(id_operador);

create index if not exists idx_velocidad_region on public.eventos_velocidad(region);

create index if not exists idx_evaluacion_region on public.evaluacion_proveedor(region);

create index if not exists idx_incidencias_fecha on public.incidencias(fecha desc);

create index if not exists idx_incidencias_operador on public.incidencias(id_operador);

create index if not exists idx_incidencias_tipo on public.incidencias(tipo);

create index if not exists idx_incidencias_estatus on public.incidencias(estatus);

create index if not exists idx_incidencias_externo on public.incidencias(id_externo);

create index if not exists idx_seguimientos_incidencia on public.seguimientos(id_incidencia);

create index if not exists idx_seguimientos_fecha on public.seguimientos(fecha_hora desc);

create index if not exists idx_perfiles_activo on public.perfiles(activo);

create index if not exists idx_evaluacion_mes on public.evaluacion_proveedor(mes);

create or replace function public.auditar_cambio() returns trigger language plpgsql security definer set search_path = public as $$ begin insert into public.auditoria(tabla, accion, registro_id, actor, detalle) values ( tg_table_name, tg_op, coalesce(new.id::text, old.id::text), auth.uid(), jsonb_build_object('nuevo', to_jsonb(new), 'anterior', case when tg_op = 'UPDATE' then to_jsonb(old) else null end) ); return new; end; $$;

do $$ begin if not exists ( select 1 from pg_trigger where tgname = 'trg_auditoria_incidencias' and tgrelid = 'public.incidencias'::regclass ) then create trigger trg_auditoria_incidencias after insert or update on public.incidencias for each row execute function public.auditar_cambio(); end if; end $$;

do $$ begin if not exists ( select 1 from pg_trigger where tgname = 'trg_auditoria_seguimientos' and tgrelid = 'public.seguimientos'::regclass ) then create trigger trg_auditoria_seguimientos after insert on public.seguimientos for each row execute function public.auditar_cambio(); end if; end $$;
