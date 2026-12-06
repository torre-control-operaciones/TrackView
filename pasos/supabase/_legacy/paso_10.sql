-- PASO 10 de 13 - Seguridad Patrimonial
-- Pegar en un New query vacio y dar Run. Sin DROP.
reset role;

create or replace view public.v_calificacion_proveedor with (security_invoker = true) as select e.mes, e.region, round(sum( least(1::numeric, greatest(0::numeric, e.resultado / nullif(p.meta, 0))) * p.peso ), 1) as calificacion, 80::numeric as meta from public.evaluacion_proveedor e join public.cat_parametros p on p.codigo = e.parametro_codigo group by e.mes, e.region;

insert into storage.buckets (id, name, public) values ('fotos-unidades', 'fotos-unidades', false) on conflict (id) do nothing;

do $$ begin if not exists ( select 1 from pg_policies where schemaname = 'storage' and tablename = 'objects' and policyname = 'fotos leen activos' ) then create policy "fotos leen activos" on storage.objects for select to authenticated using (bucket_id = 'fotos-unidades' and public.es_activo()); end if; end $$;

do $$ begin if not exists ( select 1 from pg_policies where schemaname = 'storage' and tablename = 'objects' and policyname = 'fotos sube supervisor' ) then create policy "fotos sube supervisor" on storage.objects for insert to authenticated with check (bucket_id = 'fotos-unidades' and public.es_rol('supervisor')); end if; end $$;

do $$ begin if not exists ( select 1 from pg_policies where schemaname = 'storage' and tablename = 'objects' and policyname = 'fotos actualiza supervisor' ) then create policy "fotos actualiza supervisor" on storage.objects for update to authenticated using (bucket_id = 'fotos-unidades' and public.es_rol('supervisor')) with check (bucket_id = 'fotos-unidades' and public.es_rol('supervisor')); end if; end $$;

insert into public.cat_tipos_incidencia (codigo, descripcion, critica) values ('percance','Percance',true), ('robo_consumado','Robo consumado',true), ('robo_parcial','Robo parcial',true), ('cristalazo','Cristalazo',false), ('volcadura','Volcadura',true), ('vandalismo','Vandalismo',false), ('siniestro_costo','Siniestro con costo',false), ('camara_tapada','Cám. tapada',false), ('parada_no_aut','Parada no autorizada',false), ('desvio','Desvío',false), ('robo','Robo',true) on conflict (codigo) do nothing;

insert into public.cat_corredores (codigo, descripcion, region) values ('puebla_orizaba','Puebla–Orizaba','Centro'), ('bajio','Bajío','Bajío'), ('acceso_edomex','Acceso Edomex','Centro'), ('norte','Norte','Norte'), ('pacífico','Pacífico','Pacífico'), ('sur','Sur','Sur') on conflict (codigo) do nothing;
