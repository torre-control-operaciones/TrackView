-- KPI 03 - Bucket publico para las fotos de unidades
-- Publico para que el enlace "URL IMAGEN" se vea directo en la pagina. Se puede repetir.
reset role;

insert into storage.buckets (id, name, public)
values ('fotos-unidades', 'fotos-unidades', true)
on conflict (id) do update set public = true;

drop policy if exists "fotos leen publico" on storage.objects;
drop policy if exists "fotos suben autenticados" on storage.objects;
drop policy if exists "fotos actualizan autenticados" on storage.objects;
drop policy if exists "fotos leen activos" on storage.objects;
drop policy if exists "fotos suben editores" on storage.objects;
drop policy if exists "fotos actualizan editores" on storage.objects;

create policy "fotos leen publico" on storage.objects
  for select
  using (bucket_id = 'fotos-unidades');

create policy "fotos suben autenticados" on storage.objects
  for insert to authenticated
  with check (bucket_id = 'fotos-unidades');

create policy "fotos actualizan autenticados" on storage.objects
  for update to authenticated
  using (bucket_id = 'fotos-unidades')
  with check (bucket_id = 'fotos-unidades');

select id, name, public from storage.buckets where id = 'fotos-unidades';
