-- INC 11 - Escalamiento por área, tiempos de atención y catálogos editables
-- Agrega a Incidencias/Seguimiento el área a la que se transfiere el caso,
-- los momentos de escalamiento/atención, el estatus final y las listas de
-- opciones editables desde Usuarios y permisos. Se puede repetir.
reset role;

-- Compatibilidad con instalaciones anteriores que usaban nombres con espacios.
do $$
begin
  if exists (
    select 1 from information_schema.columns
    where table_schema = 'public' and table_name = 'Incidencias'
      and column_name = 'Escalada en'
  ) then
    if not exists (
      select 1 from information_schema.columns
      where table_schema = 'public' and table_name = 'Incidencias'
        and column_name = 'escalada_en'
    ) then
      alter table public."Incidencias" rename column "Escalada en" to escalada_en;
    end if;
  end if;

  if exists (
    select 1 from information_schema.columns
    where table_schema = 'public' and table_name = 'Incidencias'
      and column_name = 'Atendida en'
  ) then
    if not exists (
      select 1 from information_schema.columns
      where table_schema = 'public' and table_name = 'Incidencias'
        and column_name = 'atendida_en'
    ) then
      alter table public."Incidencias" rename column "Atendida en" to atendida_en;
    end if;
  end if;
end $$;

-- ===== 1. Columnas de escalamiento =====
alter table public."Incidencias"
  add column if not exists area_escalamiento text,
  add column if not exists escalada_en timestamptz,
  add column if not exists atendida_en timestamptz,
  add column if not exists estatus_final text;

alter table public."Incidencias"
  alter column escalada_en type timestamptz
    using nullif(btrim(escalada_en::text), '')::timestamptz,
  alter column atendida_en type timestamptz
    using nullif(btrim(atendida_en::text), '')::timestamptz;

do $$
begin
  if exists (
    select 1 from information_schema.columns
    where table_schema = 'public' and table_name = 'Incidencias'
      and column_name = 'Escalada en'
  ) then
    execute 'update public."Incidencias" set escalada_en =
      coalesce(escalada_en, nullif(btrim("Escalada en"::text), '''')::timestamptz)
      where escalada_en is null';
  end if;

  if exists (
    select 1 from information_schema.columns
    where table_schema = 'public' and table_name = 'Incidencias'
      and column_name = 'Atendida en'
  ) then
    execute 'update public."Incidencias" set atendida_en =
      coalesce(atendida_en, nullif(btrim("Atendida en"::text), '''')::timestamptz)
      where atendida_en is null';
  end if;
end $$;

alter table public.seguimientos
  add column if not exists area_escalamiento text,
  add column if not exists estatus_final text;

create index if not exists incidencias_area_escalamiento_idx
  on public."Incidencias" (area_escalamiento);
create index if not exists incidencias_atendida_idx
  on public."Incidencias" (atendida_en);

-- ===== 2. Severidad de los tipos de incidencia =====
alter table public.cat_tipos_incidencia
  add column if not exists severidad text;

update public.cat_tipos_incidencia
set severidad = case when critica then 'critico' else 'medio' end
where severidad is null or btrim(severidad) = '';

alter table public.cat_tipos_incidencia
  alter column severidad set default 'medio';

do $$
begin
  if not exists (
    select 1 from pg_constraint where conname = 'cat_tipos_incidencia_severidad_chk'
  ) then
    alter table public.cat_tipos_incidencia
      add constraint cat_tipos_incidencia_severidad_chk
      check (severidad in ('bajo','medio','critico'));
  end if;
end $$;

-- ===== 3. Catálogo de opciones (áreas y estatus final) =====
create table if not exists public.cat_opciones (  id uuid primary key default gen_random_uuid(),
  catalogo text not null check (catalogo in ('areas_escalamiento','estatus_final')),
  valor text not null,
  creado_en timestamptz not null default now()
);

create unique index if not exists cat_opciones_unico
  on public.cat_opciones (catalogo, lower(valor));

-- ===== 3. Valores iniciales =====
insert into public.cat_opciones (catalogo, valor) values
  ('areas_escalamiento', 'Mantenimiento'),
  ('areas_escalamiento', 'Operaciones'),
  ('areas_escalamiento', 'Capacitadores'),
  ('areas_escalamiento', 'Gestor'),
  ('areas_escalamiento', 'Seguridad'),
  ('estatus_final', 'Robo frustrado'),
  ('estatus_final', 'Robo recuperado'),
  ('estatus_final', 'Robo parcial'),
  ('estatus_final', 'Infracción'),
  ('estatus_final', 'Corralón'),
  ('estatus_final', 'Dádiva'),
  ('estatus_final', 'Sin relevancia')
on conflict do nothing;

-- ===== 4. Permisos =====
alter table public.cat_opciones enable row level security;
drop policy if exists "opciones leen" on public.cat_opciones;
drop policy if exists "opciones admin escribe" on public.cat_opciones;

create policy "opciones leen" on public.cat_opciones
  for select to authenticated using (public.es_activo());
create policy "opciones admin escribe" on public.cat_opciones
  for all to authenticated using (public.es_admin()) with check (public.es_admin());

grant select, insert, update, delete on public.cat_opciones to authenticated;

select
  (select count(*) from public."Incidencias"
   where escalada_en is not null
     and area_escalamiento in ('Mantenimiento','Operaciones','Capacitadores','Gestor')) as escaladas,
  (select count(*) from public.cat_opciones where catalogo = 'areas_escalamiento') as areas,
  (select count(*) from public.cat_opciones where catalogo = 'estatus_final') as estatus;
