-- =====================================================================
-- Situaciones de incidencia (campo condicional "Situación")
-- Proyecto OPERACIÓN (supabaseOperacion). Idempotente. No modifica registros.
-- Requiere administrar_y_reglas_tiempo.sql.
-- Supabase -> SQL Editor -> pegar todo -> Run.
--
-- cat_opciones (catalogo = 'situaciones_incidencia')
--   valor         : nombre de la situación (Toma de alimentos, Descanso, WC…).
--   tipos_codigos : cat_tipos_incidencia.codigo de los tipos donde aparece.
--   tiempo_seguimiento_minutos : regla de tiempo propia (hora límite y
--     alertas). null = usa la regla del tipo de incidencia.
-- INCIDENCIAS.situacion : situación elegida al registrar (texto; conserva su
--   valor aunque después se edite o elimine del catálogo).
-- =====================================================================
begin;

alter table public.cat_opciones add column if not exists tipos_codigos text[] not null default '{}';
alter table public.cat_opciones add column if not exists tiempo_seguimiento_minutos integer
  constraint cat_opciones_tiempo_check check (tiempo_seguimiento_minutos between 1 and 43200);
alter table public."INCIDENCIAS" add column if not exists situacion text;

-- Permite el catálogo nuevo conservando los que ya se aceptaban.
do $$
declare
  def  text;
  vals text;
begin
  select pg_get_constraintdef(oid) into def
    from pg_constraint
   where conrelid = 'public.cat_opciones'::regclass
     and conname = 'cat_opciones_catalogo_check';

  if def is null or def ilike '%''situaciones_incidencia''%' then
    return; -- sin restricción, o ya permite el catálogo
  end if;

  select string_agg(quote_literal(v), ', ' order by v) into vals
    from (
      select replace((regexp_matches(def, '''((?:[^'']|'''')*)''', 'g'))[1], '''''', '''') as v
      union
      select catalogo from public.cat_opciones where catalogo is not null
      union
      select 'situaciones_incidencia'
    ) s;

  alter table public.cat_opciones drop constraint cat_opciones_catalogo_check;
  execute format(
    'alter table public.cat_opciones add constraint cat_opciones_catalogo_check check (catalogo in (%s))',
    vals);
end $$;

commit;

-- PostgREST: recargar el esquema para que la API vea las columnas nuevas.
notify pgrst, 'reload schema';
