-- PASO 08 de 13 - Seguridad Patrimonial
-- Pegar en un New query vacio y dar Run. Sin DROP.
reset role;

do $$ begin if not exists ( select 1 from pg_policies where schemaname = 'public' and tablename = 'material' and policyname = 'material actualiza supervisor' ) then create policy "material actualiza supervisor" on public.material for update to authenticated using (public.es_rol('supervisor')) with check (public.es_rol('supervisor')); end if; end $$;

do $$ begin if not exists ( select 1 from pg_policies where schemaname = 'public' and tablename = 'prestamos_material' and policyname = 'prestamos escribe supervisor' ) then create policy "prestamos escribe supervisor" on public.prestamos_material for insert to authenticated with check (public.es_rol('supervisor') and creado_por = auth.uid()); end if; end $$;

do $$ begin if not exists ( select 1 from pg_policies where schemaname = 'public' and tablename = 'prestamos_material' and policyname = 'prestamos actualiza supervisor' ) then create policy "prestamos actualiza supervisor" on public.prestamos_material for update to authenticated using (public.es_rol('supervisor')) with check (public.es_rol('supervisor')); end if; end $$;

do $$ begin if not exists ( select 1 from pg_policies where schemaname = 'public' and tablename = 'cat_tipos_incidencia' and policyname = 'cat tipos escribe supervisor' ) then create policy "cat tipos escribe supervisor" on public.cat_tipos_incidencia for insert to authenticated with check (public.es_rol('supervisor')); end if; end $$;

do $$ begin if not exists ( select 1 from pg_policies where schemaname = 'public' and tablename = 'cat_tipos_incidencia' and policyname = 'cat tipos actualiza supervisor' ) then create policy "cat tipos actualiza supervisor" on public.cat_tipos_incidencia for update to authenticated using (public.es_rol('supervisor')) with check (public.es_rol('supervisor')); end if; end $$;

do $$ begin if not exists ( select 1 from pg_policies where schemaname = 'public' and tablename = 'cat_corredores' and policyname = 'cat corredores escribe supervisor' ) then create policy "cat corredores escribe supervisor" on public.cat_corredores for insert to authenticated with check (public.es_rol('supervisor')); end if; end $$;

do $$ begin if not exists ( select 1 from pg_policies where schemaname = 'public' and tablename = 'cat_corredores' and policyname = 'cat corredores actualiza supervisor' ) then create policy "cat corredores actualiza supervisor" on public.cat_corredores for update to authenticated using (public.es_rol('supervisor')) with check (public.es_rol('supervisor')); end if; end $$;

do $$ begin if not exists ( select 1 from pg_policies where schemaname = 'public' and tablename = 'cat_parametros' and policyname = 'cat parametros escribe supervisor' ) then create policy "cat parametros escribe supervisor" on public.cat_parametros for insert to authenticated with check (public.es_rol('supervisor')); end if; end $$;
