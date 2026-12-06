-- PASO 29 - Repara unidades importadas con encabezados del CSV
-- Copia "ID ECO", "PROVEEDOR", ... a los nombres que usa la app.
-- Solo llena columnas vacias. No borra nada. Se puede repetir.
reset role;

alter table public.unidades add column if not exists id_eco text;
alter table public.unidades add column if not exists proveedor text;
alter table public.unidades add column if not exists marca text;
alter table public.unidades add column if not exists modelo text;
alter table public.unidades add column if not exists n_serie text;
alter table public.unidades add column if not exists n_motor text;
alter table public.unidades add column if not exists placas text;
alter table public.unidades add column if not exists poliza text;
alter table public.unidades add column if not exists ae text;
alter table public.unidades add column if not exists servidor_gps text;
alter table public.unidades add column if not exists estatus text;

do $$
declare v_dest text; v_alias text; v_orig text;
begin
  for v_dest, v_alias in
    select * from (values
      ('id_eco','ID ECO|ID_ECO|IDECO|ECO'),
      ('proveedor','PROVEEDOR'),
      ('marca','MARCA'),
      ('modelo','MODELO'),
      ('n_serie','N DE SERIE|NSERIE|SERIE'),
      ('n_motor','N MOTOR|NMOTOR|MOTOR'),
      ('placas','PLACAS'),
      ('poliza','POLIZA'),
      ('ae','VIGENCIA AE|AE'),
      ('servidor_gps','SERVIDOR DE GPS|GPS'),
      ('estatus','ESTATUS')
    ) as x(dest, alias)
  loop
    select c.column_name into v_orig
    from information_schema.columns c
    where c.table_schema = 'public' and c.table_name = 'unidades'
      and upper(regexp_replace(regexp_replace(c.column_name, '[^A-Za-z0-9 ]', '', 'g'), '\s+', ' ', 'g')) = any (string_to_array(v_alias, '|'))
      and c.column_name <> v_dest
    limit 1;
    if v_orig is not null then
      execute format('update public.unidades set %I = nullif(btrim(%I::text), '''') where %I is null or btrim(%I::text) = ''''', v_dest, v_orig, v_dest, v_dest);
    end if;
  end loop;
end $$;

update public.unidades set estatus = case
  when upper(btrim(coalesce(estatus,''))) in ('INACTIVO','INACTIVA','BAJA') then 'Inactiva'
  when upper(btrim(coalesce(estatus,''))) in ('ACTIVO','ACTIVA') then 'Activa'
  else estatus
end;

select count(*) as total,
       count(id_eco) as con_id_eco,
       count(marca) as con_marca,
       count(placas) as con_placas
from public.unidades;
