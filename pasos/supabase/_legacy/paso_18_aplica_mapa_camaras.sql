-- PASO 18 - Mapa imp_camaras -> camaras (inserta y actualiza)
reset role;

create or replace function public.imp_valor(p jsonb, p_clave text) returns text
language sql stable set search_path = public as $$
 select coalesce((select v from jsonb_each_text(p) k(key,v)
   where lower(btrim(k.key))=lower(btrim(p_clave)) and nullif(btrim(v),'') is not null limit 1),
  (select v from jsonb_each_text(p) k(key,v)
   where p_clave<>'%' and lower(btrim(k.key)) like '%'||lower(btrim(p_clave))||'%'
     and nullif(btrim(v),'') is not null
   order by lower(btrim(k.key)) like 'visibilidad%' desc limit 1),'');
$$;

create or replace function public.aplicar_mapa_camaras() returns integer
language plpgsql security definer set search_path = public as $$
declare total integer;
begin
 with base as (select to_jsonb(s) as j from public.imp_camaras s),
 filas as (select
  btrim(public.imp_valor(j,'unidad')) unidad,
  coalesce(nullif(btrim(public.imp_valor(j,'conductor')),''),btrim(public.imp_valor(j,'operador'))) operador,
  btrim(public.imp_valor(j,'s40')) s40, btrim(public.imp_valor(j,'s41')) s41,
  btrim(public.imp_valor(j,'s42')) s42, btrim(public.imp_valor(j,'s43')) s43,
  btrim(public.imp_valor(j,'s44')) s44, btrim(public.imp_valor(j,'s45')) s45,
  btrim(public.imp_valor(j,'s46')) s46, btrim(public.imp_valor(j,'s47')) s47,
  coalesce(nullif(public.imp_valor(j,'% visibilidad'),''),nullif(public.imp_valor(j,'porcentaje'),'')) pct_txt
 from base),
 calculo as (select f.*,
  coalesce(nullif(regexp_replace(pct_txt,'[^0-9.\-]','','g'),'')::numeric,0) pct,
  array_remove(array[f.s40,f.s41,f.s42,f.s43,f.s44,f.s45,f.s46,f.s47],'') semanas
 from filas f),
 numeros as (select c.*,
  (select count(*) from unnest(c.semanas) x where lower(x) in ('destapada','cubierta')) dest,
  (select count(*) from unnest(c.semanas) x where lower(x)='obstruida') obs
 from calculo c)
 insert into public.camaras
  (id_eco,operador,visibilidad_s40,visibilidad_s41,visibilidad_s42,visibilidad_s43,
   visibilidad_s44,visibilidad_s45,visibilidad_s46,visibilidad_s47,porcentaje)
 select distinct on (c.unidad)
  c.unidad,c.operador,nullif(c.s40,''),nullif(c.s41,''),nullif(c.s42,''),nullif(c.s43,''),
  nullif(c.s44,''),nullif(c.s45,''),nullif(c.s46,''),nullif(c.s47,''),
  case when (c.dest+c.obs)=0 then c.pct
       else least(100,greatest(-100,round(100::numeric*(c.dest-c.obs)/(c.dest+c.obs)))) end
 from numeros c join public.unidades u on u.id_eco=c.unidad
 where c.unidad<>''
 order by c.unidad, (c.s40 <> '') desc
 on conflict (id_eco) do update set
  operador=excluded.operador,
  visibilidad_s40=excluded.visibilidad_s40, visibilidad_s41=excluded.visibilidad_s41,
  visibilidad_s42=excluded.visibilidad_s42, visibilidad_s43=excluded.visibilidad_s43,
  visibilidad_s44=excluded.visibilidad_s44, visibilidad_s45=excluded.visibilidad_s45,
  visibilidad_s46=excluded.visibilidad_s46, visibilidad_s47=excluded.visibilidad_s47,
  porcentaje=excluded.porcentaje;
 get diagnostics total=row_count;
 return total;
end $$;

select public.aplicar_mapa_camaras() as filas_guardadas;
