-- PASO 26 - Asegurar perfiles y permisos de lectura
-- Ejecutar si la app no muestra los datos que ya estan en Supabase.
-- Se puede repetir. No borra nada.
reset role;

insert into public.perfiles (id, nombre, rol, region, activo)
select u.id,
       coalesce(nullif(split_part(coalesce(u.email, 'usuario'), '@', 1), ''), 'Usuario'),
       'coordinador', 'Todas', true
from auth.users u
on conflict (id) do nothing;

update public.perfiles set activo = true where activo is distinct from true;

grant usage on schema public to authenticated;
grant select on all tables in schema public to authenticated;

do $$
declare t text;
begin
  foreach t in array array['operadores','unidades','incidencias','seguimientos',
    'camaras','eventos_velocidad','alertas_proveedor','material',
    'prestamos_material','cat_tipos_incidencia','cat_corredores',
    'cat_parametros','evaluacion_proveedor'] loop
    if not exists (select 1 from pg_policies where schemaname='public'
        and tablename=t and policyname=t || ' leen') then
      execute format('create policy %I on public.%I for select to authenticated using (public.es_activo())',
                     t || ' leen', t);
    end if;
  end loop;
end $$;

select u.email, p.rol, p.activo
from auth.users u left join public.perfiles p on p.id = u.id
order by u.email;
