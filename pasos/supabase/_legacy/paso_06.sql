-- PASO 06 de 13 - Seguridad Patrimonial
-- Pegar en un New query vacio y dar Run. Sin DROP.
reset role;

do $$ begin if not exists ( select 1 from pg_policies where schemaname = 'public' and tablename = 'cat_parametros' and policyname = 'cat parametros leen' ) then create policy "cat parametros leen" on public.cat_parametros for select to authenticated using (public.es_activo()); end if; end $$;

do $$ begin if not exists ( select 1 from pg_policies where schemaname = 'public' and tablename = 'evaluacion_proveedor' and policyname = 'evaluacion leen' ) then create policy "evaluacion leen" on public.evaluacion_proveedor for select to authenticated using (public.es_activo()); end if; end $$;

do $$ begin if not exists ( select 1 from pg_policies where schemaname = 'public' and tablename = 'auditoria' and policyname = 'auditoria leen' ) then create policy "auditoria leen" on public.auditoria for select to authenticated using (public.es_rol('supervisor') or public.es_rol('gerencia')); end if; end $$;

do $$ begin if not exists ( select 1 from pg_policies where schemaname = 'public' and tablename = 'operadores' and policyname = 'operadores escribe supervisor' ) then create policy "operadores escribe supervisor" on public.operadores for insert to authenticated with check (public.es_rol('supervisor') and creado_por = auth.uid()); end if; end $$;

do $$ begin if not exists ( select 1 from pg_policies where schemaname = 'public' and tablename = 'operadores' and policyname = 'operadores actualiza supervisor' ) then create policy "operadores actualiza supervisor" on public.operadores for update to authenticated using (public.es_rol('supervisor')) with check (public.es_rol('supervisor')); end if; end $$;

do $$ begin if not exists ( select 1 from pg_policies where schemaname = 'public' and tablename = 'unidades' and policyname = 'unidades escribe supervisor' ) then create policy "unidades escribe supervisor" on public.unidades for insert to authenticated with check (public.es_rol('supervisor') and creado_por = auth.uid()); end if; end $$;

do $$ begin if not exists ( select 1 from pg_policies where schemaname = 'public' and tablename = 'unidades' and policyname = 'unidades actualiza supervisor' ) then create policy "unidades actualiza supervisor" on public.unidades for update to authenticated using (public.es_rol('supervisor')) with check (public.es_rol('supervisor')); end if; end $$;

do $$ begin if not exists ( select 1 from pg_policies where schemaname = 'public' and tablename = 'camaras' and policyname = 'camaras escribe supervisor' ) then create policy "camaras escribe supervisor" on public.camaras for insert to authenticated with check (public.es_rol('supervisor') and creado_por = auth.uid()); end if; end $$;

do $$ begin if not exists ( select 1 from pg_policies where schemaname = 'public' and tablename = 'camaras' and policyname = 'camaras actualiza supervisor' ) then create policy "camaras actualiza supervisor" on public.camaras for update to authenticated using (public.es_rol('supervisor')) with check (public.es_rol('supervisor')); end if; end $$;
