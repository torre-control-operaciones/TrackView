-- PASO 04 de 13 - Seguridad Patrimonial
-- Pegar en un New query vacio y dar Run. Sin DROP.
reset role;

create or replace function public.handle_new_user() returns trigger language plpgsql security definer set search_path = public as $$ begin insert into public.perfiles(id, nombre, rol, region, activo) values ( new.id, coalesce(new.raw_user_meta_data->>'nombre', split_part(coalesce(new.email,'usuario'), '@', 1)), 'coordinador', 'Todas', true ) on conflict (id) do nothing; return new; end; $$;

do $$ begin if not exists ( select 1 from pg_trigger where tgname = 'on_auth_user_created' and tgrelid = 'auth.users'::regclass ) then create trigger on_auth_user_created after insert on auth.users for each row execute function public.handle_new_user(); end if; end $$;

alter table public.perfiles enable row level security;

alter table public.operadores enable row level security;

alter table public.unidades enable row level security;

alter table public.camaras enable row level security;

alter table public.eventos_velocidad enable row level security;

alter table public.incidencias enable row level security;

alter table public.seguimientos enable row level security;

alter table public.alertas_proveedor enable row level security;

alter table public.material enable row level security;

alter table public.prestamos_material enable row level security;

alter table public.cat_tipos_incidencia enable row level security;

alter table public.cat_corredores enable row level security;

alter table public.cat_parametros enable row level security;

alter table public.evaluacion_proveedor enable row level security;

alter table public.auditoria enable row level security;

do $$ begin if not exists ( select 1 from pg_policies where schemaname = 'public' and tablename = 'perfiles' and policyname = 'perfil propio' ) then create policy "perfil propio" on public.perfiles for select to authenticated using (id = auth.uid()); end if; end $$;

do $$ begin if not exists ( select 1 from pg_policies where schemaname = 'public' and tablename = 'perfiles' and policyname = 'perfiles supervisor' ) then create policy "perfiles supervisor" on public.perfiles for select to authenticated using (public.es_rol('supervisor')); end if; end $$;

do $$ begin if not exists ( select 1 from pg_policies where schemaname = 'public' and tablename = 'perfiles' and policyname = 'perfiles actualiza supervisor' ) then create policy "perfiles actualiza supervisor" on public.perfiles for update to authenticated using (public.es_rol('supervisor')) with check (public.es_rol('supervisor')); end if; end $$;

do $$ begin if not exists ( select 1 from pg_policies where schemaname = 'public' and tablename = 'operadores' and policyname = 'operadores leen' ) then create policy "operadores leen" on public.operadores for select to authenticated using (public.es_activo()); end if; end $$;
