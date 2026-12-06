-- PASO 07 de 13 - Seguridad Patrimonial
-- Pegar en un New query vacio y dar Run. Sin DROP.
reset role;

do $$ begin if not exists ( select 1 from pg_policies where schemaname = 'public' and tablename = 'eventos_velocidad' and policyname = 'velocidad escribe supervisor' ) then create policy "velocidad escribe supervisor" on public.eventos_velocidad for insert to authenticated with check (public.es_rol('supervisor') and creado_por = auth.uid()); end if; end $$;

do $$ begin if not exists ( select 1 from pg_policies where schemaname = 'public' and tablename = 'eventos_velocidad' and policyname = 'velocidad actualiza supervisor' ) then create policy "velocidad actualiza supervisor" on public.eventos_velocidad for update to authenticated using (public.es_rol('supervisor')) with check (public.es_rol('supervisor')); end if; end $$;

do $$ begin if not exists ( select 1 from pg_policies where schemaname = 'public' and tablename = 'incidencias' and policyname = 'incidencias inserta equipo' ) then create policy "incidencias inserta equipo" on public.incidencias for insert to authenticated with check ( (public.es_rol('coordinador') or public.es_rol('supervisor')) and creado_por = auth.uid() and (estatus <> 'cerrada' or public.es_rol('supervisor')) ); end if; end $$;

do $$ begin if not exists ( select 1 from pg_policies where schemaname = 'public' and tablename = 'incidencias' and policyname = 'incidencias cierra supervisor' ) then create policy "incidencias cierra supervisor" on public.incidencias for update to authenticated using (public.es_rol('supervisor')) with check ( public.es_rol('supervisor') and ( estatus <> 'cerrada' or ( length(btrim(causa_raiz)) > 0 and length(btrim(accion_correctiva)) > 0 and length(btrim(validacion_supervisor)) > 0 ) ) ); end if; end $$;

do $$ begin if not exists ( select 1 from pg_policies where schemaname = 'public' and tablename = 'seguimientos' and policyname = 'seguimientos inserta equipo' ) then create policy "seguimientos inserta equipo" on public.seguimientos for insert to authenticated with check ( (public.es_rol('coordinador') or public.es_rol('supervisor')) and creado_por = auth.uid() ); end if; end $$;

do $$ begin if not exists ( select 1 from pg_policies where schemaname = 'public' and tablename = 'alertas_proveedor' and policyname = 'alertas inserta supervisor' ) then create policy "alertas inserta supervisor" on public.alertas_proveedor for insert to authenticated with check (public.es_rol('supervisor') and creado_por = auth.uid()); end if; end $$;

do $$ begin if not exists ( select 1 from pg_policies where schemaname = 'public' and tablename = 'material' and policyname = 'material escribe supervisor' ) then create policy "material escribe supervisor" on public.material for insert to authenticated with check (public.es_rol('supervisor') and creado_por = auth.uid()); end if; end $$;
