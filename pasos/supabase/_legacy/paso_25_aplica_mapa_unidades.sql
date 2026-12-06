-- PASO 25 - Mapa automatico imp_unidades -> unidades. Se puede repetir.
reset role;

create or replace function public.aplicar_mapa_unidades() returns integer
language plpgsql security definer set search_path = public as $$
declare total integer;
begin
  insert into public.unidades
   (id_eco,proveedor,marca,modelo,n_serie,n_motor,placas,poliza,ae,servidor_gps,estatus)
  select
    btrim(coalesce(s."ID ECO",'')),
    nullif(btrim(coalesce(s."PROVEEDOR",'')),''),
    nullif(btrim(coalesce(s."MARCA",'')),''),
    nullif(btrim(coalesce(s."MODELO",'')),''),
    nullif(btrim(coalesce(s."N° DE SERIE",'')),''),
    nullif(btrim(coalesce(s."N° MOTOR",'')),''),
    nullif(btrim(coalesce(s."PLACAS",'')),''),
    nullif(btrim(coalesce(s."POLIZA",'')),''),
    nullif(btrim(coalesce(s."VIGENCIA A.E",'')),''),
    nullif(btrim(coalesce(s."SERVIDOR DE GPS",'')),''),
    case upper(btrim(coalesce(s."ESTATUS",'')))
      when 'INACTIVO' then 'Inactiva'
      else 'Activa'
    end
  from public.imp_unidades s
  where btrim(coalesce(s."ID ECO",'')) <> ''
  on conflict (id_eco) do update set
    proveedor=excluded.proveedor, marca=excluded.marca, modelo=excluded.modelo,
    n_serie=excluded.n_serie, n_motor=excluded.n_motor, placas=excluded.placas,
    poliza=excluded.poliza, ae=excluded.ae, servidor_gps=excluded.servidor_gps,
    estatus=excluded.estatus;
  get diagnostics total = row_count;
  return total;
end $$;

select public.aplicar_mapa_unidades() as filas_aplicadas;
