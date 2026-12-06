-- PASO 47 - imp_unidades como tabla operativa de la app
-- Agrega la foto y permisos de lectura/edición. No borra filas. Se puede repetir.
reset role;

alter table public.imp_unidades
  add column if not exists foto text;

create index if not exists imp_unidades_eco_idx
  on public.imp_unidades ("ID ECO");

alter table public.imp_unidades enable row level security;

drop policy if exists "imp_unidades leen" on public.imp_unidades;
create policy "imp_unidades leen" on public.imp_unidades
  for select to authenticated using (public.es_activo());

drop policy if exists "imp_unidades insertan" on public.imp_unidades;
create policy "imp_unidades insertan" on public.imp_unidades
  for insert to authenticated with check (public.es_activo());

drop policy if exists "imp_unidades actualizan" on public.imp_unidades;
create policy "imp_unidades actualizan" on public.imp_unidades
  for update to authenticated
  using (public.es_activo()) with check (public.es_activo());

grant usage on schema public to authenticated;
grant select, insert, update on public.imp_unidades to authenticated;

select count(*) as filas from public.imp_unidades;
