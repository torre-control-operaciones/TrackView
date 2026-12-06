-- PASO 41 - Tabla de importacion para el dashboard de Estadias
-- Ejecutar una vez. No borra datos. Se puede repetir.
reset role;

create table if not exists public.imp_estadias (
  id uuid primary key default gen_random_uuid(),
  "Fecha" text,
  "Unidad" text,
  "Operador principal" text,
  "Autorizadas" text,
  "% Autorizadas" text,
  "No Autorizadas" text,
  "% No Autorizadas" text,
  "Total" text,
  creado_en timestamptz not null default now(),
  creado_por uuid default auth.uid()
);

alter table public.imp_estadias enable row level security;

do $$
begin
  if not exists (select 1 from pg_policies where schemaname = 'public'
                 and tablename = 'imp_estadias' and policyname = 'imp_estadias leen') then
    create policy "imp_estadias leen" on public.imp_estadias
      for select to authenticated using (public.es_activo());
  end if;

  if not exists (select 1 from pg_policies where schemaname = 'public'
                 and tablename = 'imp_estadias' and policyname = 'imp_estadias insertan') then
    create policy "imp_estadias insertan" on public.imp_estadias
      for insert to authenticated with check (public.es_activo());
  end if;
end $$;

grant usage on schema public to authenticated;
grant select, insert on public.imp_estadias to authenticated;

select column_name, data_type from information_schema.columns
where table_schema = 'public' and table_name = 'imp_estadias'
order by ordinal_position;
