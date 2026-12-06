-- PASO 21 (opcional) - Crear unidades faltantes desde el CSV de camaras
-- Funciona si unidades usa id_eco (instalacion) o "ID ECO" (CSV importado).
-- No usa ON CONFLICT. Se puede repetir.
reset role;

do $$
declare
  tiene_min boolean;
  tiene_may boolean;
  tiene_est boolean;
  cols text;
  vals text;
  chk text;
begin
  select exists(select 1 from information_schema.columns
    where table_schema='public' and table_name='unidades' and column_name='id_eco') into tiene_min;
  select exists(select 1 from information_schema.columns
    where table_schema='public' and table_name='unidades' and column_name='ID ECO') into tiene_may;
  select exists(select 1 from information_schema.columns
    where table_schema='public' and table_name='unidades' and column_name='ESTATUS') into tiene_est;

  if tiene_min and tiene_may then
    cols := 'id_eco, "ID ECO"'; vals := 'v, v';
    chk  := 'u.id_eco = t.v or u."ID ECO" = t.v';
  elsif tiene_may then
    cols := '"ID ECO"'; vals := 'v';
    chk  := 'u."ID ECO" = t.v';
  elsif tiene_min then
    cols := 'id_eco'; vals := 'v';
    chk  := 'u.id_eco = t.v';
  else
    raise notice 'unidades no tiene id_eco ni "ID ECO"; no se crean unidades';
    return;
  end if;

  if tiene_est then
    cols := cols || ', "ESTATUS"';
    vals := vals || ', ''Activa''';
  end if;

  execute format(
    'insert into public.unidades (%s) select %s from (values (%L),(%L)) t(v) where not exists (select 1 from public.unidades u where %s)',
    cols, vals, 'T-1013', 'T-1014', chk);

  if to_regclass('public.imp_camaras') is not null then
    execute format(
      'insert into public.unidades (%s) select %s from (select distinct btrim(public.imp_valor(to_jsonb(s), ''unidad'')) as v from public.imp_camaras s) t where t.v <> '''' and not exists (select 1 from public.unidades u where %s)',
      cols, vals, chk);
  end if;
end $$;

select case when to_regclass('public.imp_camaras') is not null
            then public.aplicar_mapa_camaras()
            else 0 end as filas_guardadas;
