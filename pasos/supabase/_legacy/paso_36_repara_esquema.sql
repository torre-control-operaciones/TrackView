-- PASO 36 - Repara el esquema real antes de aplicar el mapa de incidencias
-- La base real no tenia operador/unidad en incidencias y unidades.id_eco no era unico.
-- Se puede repetir sin riesgo.
reset role;

alter table public.incidencias
  add column if not exists operador text,
  add column if not exists unidad text;

-- Restos de una importacion directa: columnas duplicadas en mayusculas.
-- La app usa las minusculas; se les quita el NOT NULL si lo tuvieran.
do $$
begin
  begin
    alter table public.incidencias alter column "OPERADOR" drop not null;
  exception when others then null;
  end;
  begin
    alter table public.incidencias alter column "UNIDAD" drop not null;
  exception when others then null;
  end;
end $$;

-- Indices unicos que necesitan los ON CONFLICT de los pasos 18 y 34.
-- Cada uno se intenta por separado: si una tabla ya tuviera duplicados,
-- el aviso lo indica pero el resto del script continua.
do $$
begin
  begin
    create unique index if not exists incidencias_id_externo_uidx on public.incidencias (id_externo);
  exception when others then
    raise notice 'No se pudo crear incidencias_id_externo_uidx: %', sqlerrm;
  end;

  begin
    create unique index if not exists unidades_id_eco_uidx on public.unidades (id_eco);
  exception when others then
    raise notice 'No se pudo crear unidades_id_eco_uidx: %', sqlerrm;
  end;

  begin
    create unique index if not exists camaras_id_eco_uidx on public.camaras (id_eco);
  exception when others then
    raise notice 'No se pudo crear camaras_id_eco_uidx: %', sqlerrm;
  end;
end $$;

select 'incidencias' as tabla,
       string_agg(column_name, ', ' order by ordinal_position) as columnas
from information_schema.columns
where table_schema = 'public' and table_name = 'incidencias'
union all
select 'unidades',
       string_agg(column_name, ', ' order by ordinal_position)
from information_schema.columns
where table_schema = 'public' and table_name = 'unidades';
