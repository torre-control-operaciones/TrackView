-- PASO 46 - imp_incidencias como tabla operativa de la app
-- Agrega id, estatus y datos de cierre. No borra filas. Se puede repetir.
reset role;

alter table public.imp_incidencias
  add column if not exists id uuid default gen_random_uuid(),
  add column if not exists estatus text not null default 'abierta',
  add column if not exists causa_raiz text not null default '',
  add column if not exists accion_correctiva text not null default '',
  add column if not exists validacion_supervisor text not null default '',
  add column if not exists creado_en timestamptz not null default now(),
  add column if not exists actualizado_en timestamptz,
  add column if not exists actualizado_por uuid;

create unique index if not exists imp_incidencias_id_uidx
  on public.imp_incidencias (id);
create index if not exists imp_incidencias_empleado_idx
  on public.imp_incidencias ("NO. EMPLEADO");
create index if not exists imp_incidencias_operador_idx
  on public.imp_incidencias ("OPERADOR");

alter table public.imp_incidencias enable row level security;

drop policy if exists "imp_incidencias leen" on public.imp_incidencias;
create policy "imp_incidencias leen" on public.imp_incidencias
  for select to authenticated using (public.es_activo());

drop policy if exists "imp_incidencias insertan" on public.imp_incidencias;
create policy "imp_incidencias insertan" on public.imp_incidencias
  for insert to authenticated with check (public.es_activo());

drop policy if exists "imp_incidencias actualizan" on public.imp_incidencias;
create policy "imp_incidencias actualizan" on public.imp_incidencias
  for update to authenticated
  using (public.es_activo()) with check (public.es_activo());

grant usage on schema public to authenticated;
grant select, insert, update on public.imp_incidencias to authenticated;

select count(*) as filas from public.imp_incidencias;
