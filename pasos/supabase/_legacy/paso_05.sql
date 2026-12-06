-- PASO 05 de 13 - Seguridad Patrimonial
-- Pegar en un New query vacio y dar Run. Sin DROP.
reset role;

do $$ begin if not exists ( select 1 from pg_policies where schemaname = 'public' and tablename = 'unidades' and policyname = 'unidades leen' ) then create policy "unidades leen" on public.unidades for select to authenticated using (public.es_activo()); end if; end $$;

do $$ begin if not exists ( select 1 from pg_policies where schemaname = 'public' and tablename = 'camaras' and policyname = 'camaras leen' ) then create policy "camaras leen" on public.camaras for select to authenticated using (public.es_activo()); end if; end $$;

do $$ begin if not exists ( select 1 from pg_policies where schemaname = 'public' and tablename = 'eventos_velocidad' and policyname = 'velocidad leen' ) then create policy "velocidad leen" on public.eventos_velocidad for select to authenticated using (public.es_activo()); end if; end $$;

do $$ begin if not exists ( select 1 from pg_policies where schemaname = 'public' and tablename = 'incidencias' and policyname = 'incidencias leen' ) then create policy "incidencias leen" on public.incidencias for select to authenticated using (public.es_activo()); end if; end $$;

do $$ begin if not exists ( select 1 from pg_policies where schemaname = 'public' and tablename = 'seguimientos' and policyname = 'seguimientos leen' ) then create policy "seguimientos leen" on public.seguimientos for select to authenticated using (public.es_activo()); end if; end $$;

do $$ begin if not exists ( select 1 from pg_policies where schemaname = 'public' and tablename = 'alertas_proveedor' and policyname = 'alertas leen' ) then create policy "alertas leen" on public.alertas_proveedor for select to authenticated using (public.es_activo()); end if; end $$;

do $$ begin if not exists ( select 1 from pg_policies where schemaname = 'public' and tablename = 'material' and policyname = 'material leen' ) then create policy "material leen" on public.material for select to authenticated using (public.es_activo()); end if; end $$;

do $$ begin if not exists ( select 1 from pg_policies where schemaname = 'public' and tablename = 'prestamos_material' and policyname = 'prestamos leen' ) then create policy "prestamos leen" on public.prestamos_material for select to authenticated using (public.es_activo()); end if; end $$;

do $$ begin if not exists ( select 1 from pg_policies where schemaname = 'public' and tablename = 'cat_tipos_incidencia' and policyname = 'cat tipos leen' ) then create policy "cat tipos leen" on public.cat_tipos_incidencia for select to authenticated using (public.es_activo()); end if; end $$;

do $$ begin if not exists ( select 1 from pg_policies where schemaname = 'public' and tablename = 'cat_corredores' and policyname = 'cat corredores leen' ) then create policy "cat corredores leen" on public.cat_corredores for select to authenticated using (public.es_activo()); end if; end $$;
