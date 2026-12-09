-- INC 12 - Duración persistente entre escalamiento y atención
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

alter table public."Incidencias"
  add column if not exists escalada_en timestamptz,
  add column if not exists atendida_en timestamptz;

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

alter table public."Incidencias"
  add column if not exists tiempo_atencion_ms bigint;

update public."Incidencias"
set tiempo_atencion_ms = greatest(
  0,
  round(extract(epoch from (atendida_en - escalada_en)) * 1000)
)::bigint
where tiempo_atencion_ms is null
  and escalada_en is not null
  and atendida_en is not null;

insert into public.cat_opciones (catalogo, valor) values
  ('estatus_final', 'Robo frustrado'),
  ('estatus_final', 'Robo recuperado'),
  ('estatus_final', 'Robo parcial'),
  ('estatus_final', 'Infracción'),
  ('estatus_final', 'Corralón'),
  ('estatus_final', 'Dádiva'),
  ('estatus_final', 'Sin relevancia')
on conflict do nothing;

update public.cat_opciones
set valor = case lower(valor)
  when 'robo frustrado' then 'Robo frustrado'
  when 'robo recuperado' then 'Robo recuperado'
  when 'robo parcial' then 'Robo parcial'
  when 'infracción' then 'Infracción'
  when 'corralón' then 'Corralón'
  else valor
end
where catalogo = 'estatus_final';

delete from public.cat_opciones
where catalogo = 'estatus_final'
  and lower(valor) in ('dadiva', 'sin relevancias');

select
  count(*) filter (where tiempo_atencion_ms is not null) as atenciones_con_duracion
from public."Incidencias";
