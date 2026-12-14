-- =============================================================================
-- SEGURIDAD PATRIMONIAL · Blindaje RLS y Storage — Proyecto 2 (Flota y Storage)
-- Proyecto Supabase: supabaseFlotaStorage (NEXT_PUBLIC_SUPABASE_FLOTA_URL)
--
-- Qué hace:
--   1. Activa ROW LEVEL SECURITY en "UNIDADES", "REMOLQUES", "ESTADIAS",
--      "VELOCIDADES" y "CAMARAS" y retira sus políticas anteriores.
--   2. anon (la llave pública) no tiene ningún acceso. Solo peticiones
--      autenticadas: authenticated puede LEER; las escrituras quedan para el
--      servidor de Next.js con service_role, que valida antes la sesión y los
--      permisos del usuario en el Proyecto 1 (lib/services/contexto.ts).
--   3. Buckets de Storage "fotos-unidades" y "documentos-unidades" PRIVADOS
--      (public = false), sin políticas de lectura pública. La app entrega
--      URLs firmadas temporales de 15 minutos (createSignedUrl, ver
--      lib/supabase/flota.ts) en lugar de enlaces públicos permanentes.
--
-- IMPORTANTE: este proyecto no tiene usuarios propios. Desactiva el registro
-- abierto para que nadie pueda crearse una cuenta "authenticated" aquí:
--   Authentication -> Sign In / Providers -> desactivar "Allow new users to
--   sign up" (y "Allow anonymous sign-ins").
--
-- Cómo ejecutarlo: Supabase -> proyecto de Flota -> SQL Editor -> pegar todo
-- -> Run. Una sola transacción e idempotente (se puede repetir).
-- =============================================================================

begin;

-- =============================================================================
-- 1. Tablas de flota: RLS + solo lectura autenticada
-- =============================================================================
do $$
declare
  t text;
  p record;
begin
  foreach t in array array['UNIDADES', 'REMOLQUES', 'ESTADIAS', 'VELOCIDADES', 'CAMARAS'] loop
    if to_regclass(format('public.%I', t)) is null then
      raise notice 'La tabla public.% no existe; se omite.', t;
      continue;
    end if;

    execute format('alter table public.%I enable row level security', t);

    for p in select policyname from pg_policies where schemaname = 'public' and tablename = t loop
      execute format('drop policy if exists %I on public.%I', p.policyname, t);
    end loop;

    execute format('revoke all on public.%I from anon', t);
    execute format('revoke insert, update, delete, truncate on public.%I from authenticated', t);
    execute format('grant select on public.%I to authenticated', t);
    execute format('grant all on public.%I to service_role', t);

    -- Solo peticiones con un usuario autenticado (no anónimo).
    execute format(
      'create policy sp_lectura_autenticada on public.%I for select to authenticated
         using (auth.uid() is not null and coalesce((auth.jwt() ->> ''is_anonymous'')::boolean, false) = false)', t);
  end loop;
end $$;

revoke all on all sequences in schema public from anon;


-- =============================================================================
-- 2. Storage privado (fotos y documentos de unidades)
-- =============================================================================
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values
  ('fotos-unidades', 'fotos-unidades', false, 10485760,
   array['image/jpeg', 'image/png', 'image/webp']),
  ('documentos-unidades', 'documentos-unidades', false, 20971520,
   array['application/pdf', 'image/jpeg', 'image/png'])
on conflict (id) do update
  set public = false;

-- Retira las políticas de storage.objects que mencionan estos buckets y las
-- de anon/public que no se limitan a un bucket concreto (p. ej. un "Public
-- read" general creado desde el panel, que también expondría estos archivos).
do $$
declare
  p record;
begin
  for p in
    select policyname
    from pg_policies
    where schemaname = 'storage' and tablename = 'objects'
      and (
        coalesce(qual, '') || ' ' || coalesce(with_check, '') ~* '(fotos-unidades|documentos-unidades)'
        or (roles && array['anon', 'public']::name[]
            and coalesce(qual, '') || ' ' || coalesce(with_check, '') !~* 'bucket_id')
      )
  loop
    execute format('drop policy if exists %I on storage.objects', p.policyname);
  end loop;
end $$;

-- Sin políticas para anon: solo service_role (servidor) sube, borra y firma
-- URLs. Un usuario autenticado puede leer los objetos de estos buckets.
drop policy if exists sp_unidades_lectura_autenticada on storage.objects;
create policy sp_unidades_lectura_autenticada on storage.objects
  for select to authenticated
  using (
    bucket_id in ('fotos-unidades', 'documentos-unidades')
    and auth.uid() is not null
    and coalesce((auth.jwt() ->> 'is_anonymous')::boolean, false) = false
  );

commit;


-- =============================================================================
-- 3. Verificación (solo lectura)
-- =============================================================================
select tablename, rowsecurity
from pg_tables
where schemaname = 'public'
  and tablename in ('UNIDADES', 'REMOLQUES', 'ESTADIAS', 'VELOCIDADES', 'CAMARAS')
order by tablename;

select schemaname, tablename, policyname, cmd, roles
from pg_policies
where (schemaname = 'public' and tablename in ('UNIDADES', 'REMOLQUES', 'ESTADIAS', 'VELOCIDADES', 'CAMARAS'))
   or (schemaname = 'storage' and tablename = 'objects')
order by schemaname, tablename, policyname;

-- Debe devolver public = false en ambos.
select id, public from storage.buckets where id in ('fotos-unidades', 'documentos-unidades');
