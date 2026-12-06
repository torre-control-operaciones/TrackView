-- PASO 13 - Bucket privado para las fotos de unidades
-- Una sola ubicacion de archivos: fotos-unidades. Se puede repetir.
reset role;

insert into storage.buckets (id, name, public)
values ('fotos-unidades', 'fotos-unidades', false)
on conflict (id) do nothing;

drop policy if exists "fotos leen activos" on storage.objects;
drop policy if exists "fotos sube supervisor" on storage.objects;
drop policy if exists "fotos actualiza supervisor" on storage.objects;
drop policy if exists "fotos suben editores" on storage.objects;
drop policy if exists "fotos actualizan editores" on storage.objects;

create policy "fotos leen activos" on storage.objects
  for select to authenticated
  using (bucket_id = 'fotos-unidades' and public.es_activo());

create policy "fotos suben editores" on storage.objects
  for insert to authenticated
  with check (bucket_id = 'fotos-unidades' and public.puede_editar());

create policy "fotos actualizan editores" on storage.objects
  for update to authenticated
  using (bucket_id = 'fotos-unidades' and public.puede_editar())
  with check (bucket_id = 'fotos-unidades' and public.puede_editar());

select id, name, public from storage.buckets where id = 'fotos-unidades';
