-- =============================================================================
-- SEGURIDAD PATRIMONIAL · Fase 1 · Parte 2 de 2
-- Proyecto Supabase: supabaseFlotaStorage
--   (NEXT_PUBLIC_SUPABASE_FLOTA_URL / NEXT_PUBLIC_SUPABASE_FLOTA_ANON_KEY /
--    SUPABASE_FLOTA_SERVICE_ROLE_KEY)
--
-- Qué hace:
--   1. UNIDADES  : agrega capacidad, operador_no_empleado, fotos_galeria (jsonb)
--                  y updated_at. Toda la flota son tráileres: NO se agrega "tipo".
--   2. REMOLQUES : sin cambios de columnas (solo índice por "ECO").
--   3. ESTADIAS, VELOCIDADES, CAMARAS: intactas (lectura para Análisis e IA).
--   4. Elimina la tabla duplicada "PERFILES" (los perfiles viven en Operación).
--   5. Seguridad: el proyecto Flota se consulta SOLO desde el servidor de Next.js
--      con SUPABASE_FLOTA_SERVICE_ROLE_KEY, después de validar la sesión en el
--      proyecto de Operación. Las políticas antiguas (que dependían de la tabla
--      de perfiles local) se retiran y el acceso directo anon/authenticated queda
--      cerrado por RLS.
--   6. Storage: buckets privados para fotos y documentos de unidades.
--
-- Cómo ejecutarlo: Supabase -> proyecto de Flota -> SQL Editor -> pegar todo
-- -> Run. Una sola transacción e idempotente.
-- =============================================================================

begin;

-- -----------------------------------------------------------------------------
-- 0. Verificación previa
-- -----------------------------------------------------------------------------
do $$
declare
  t text;
  faltan text[] := '{}';
begin
  foreach t in array array['UNIDADES', 'REMOLQUES', 'ESTADIAS', 'VELOCIDADES', 'CAMARAS'] loop
    if to_regclass(format('public.%I', t)) is null then
      faltan := faltan || t;
    end if;
  end loop;

  if coalesce(array_length(faltan, 1), 0) > 0 then
    raise exception
      'Faltan tablas en el esquema public: %. Verifica mayúsculas/minúsculas antes de continuar (no se aplicó ningún cambio).',
      array_to_string(faltan, ', ');
  end if;
end $$;


-- =============================================================================
-- 1. UNIDADES (tractocamiones)
-- =============================================================================
alter table public."UNIDADES"
  add column if not exists capacidad            text,
  add column if not exists operador_no_empleado text,   -- OPERADORES."NO. EMPLEADO" (proyecto Operación)
  add column if not exists fotos_galeria        jsonb       not null default '[]'::jsonb,
  add column if not exists updated_at           timestamptz not null default now();

do $$
begin
  if not exists (
    select 1 from pg_constraint
    where conrelid = 'public."UNIDADES"'::regclass and conname = 'unidades_fotos_galeria_check'
  ) then
    alter table public."UNIDADES"
      add constraint unidades_fotos_galeria_check check (jsonb_typeof(fotos_galeria) = 'array');
  end if;
end $$;

create or replace function public.sp_tocar_updated_at()
returns trigger
language plpgsql
as $$
begin
  new.updated_at := now();
  return new;
end;
$$;

drop trigger if exists trg_unidades_updated_at on public."UNIDADES";
create trigger trg_unidades_updated_at
  before update on public."UNIDADES"
  for each row execute function public.sp_tocar_updated_at();

create index if not exists unidades_eco_idx      on public."UNIDADES" ("ECO");
create index if not exists unidades_operador_idx on public."UNIDADES" (operador_no_empleado);
create index if not exists unidades_estatus_idx  on public."UNIDADES" ("Estatus");


-- =============================================================================
-- 2. REMOLQUES (columnas intactas)
-- =============================================================================
create index if not exists remolques_eco_idx on public."REMOLQUES" ("ECO");


-- =============================================================================
-- 3. Seguridad: retirar políticas antiguas y eliminar "PERFILES" duplicada
-- =============================================================================

-- 3.1 Retira TODAS las políticas de las tablas de flota/análisis. Dependían de
--     funciones/tablas de perfiles locales que dejan de existir. Con RLS activo
--     y sin políticas, anon/authenticated no leen nada directamente; el servidor
--     de Next.js usa service_role (que omite RLS) tras validar la sesión.
do $$
declare
  p record;
begin
  for p in
    select schemaname, tablename, policyname
    from pg_policies
    where schemaname = 'public'
      and tablename in ('UNIDADES', 'REMOLQUES', 'ESTADIAS', 'VELOCIDADES', 'CAMARAS', 'PERFILES')
  loop
    execute format('drop policy if exists %I on %I.%I', p.policyname, p.schemaname, p.tablename);
  end loop;
end $$;

alter table public."UNIDADES"    enable row level security;
alter table public."REMOLQUES"   enable row level security;
alter table public."ESTADIAS"    enable row level security;
alter table public."VELOCIDADES" enable row level security;
alter table public."CAMARAS"     enable row level security;

-- 3.2 Tabla duplicada: los perfiles viven en supabaseOperacion.
drop table if exists "PERFILES";


-- =============================================================================
-- 4. Storage (privado; el servidor entrega URLs firmadas)
-- =============================================================================
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values
  ('fotos-unidades', 'fotos-unidades', false, 10485760,
   array['image/jpeg', 'image/png', 'image/webp']),
  ('documentos-unidades', 'documentos-unidades', false, 20971520,
   array['application/pdf', 'image/jpeg', 'image/png'])
on conflict (id) do update
  set public = false;

commit;


-- =============================================================================
-- 5. Verificación (solo lectura)
-- =============================================================================
select table_name, string_agg(column_name, ', ' order by ordinal_position) as columnas
from information_schema.columns
where table_schema = 'public'
  and table_name in ('UNIDADES', 'REMOLQUES', 'ESTADIAS', 'VELOCIDADES', 'CAMARAS', 'PERFILES')
group by table_name
order by table_name;
