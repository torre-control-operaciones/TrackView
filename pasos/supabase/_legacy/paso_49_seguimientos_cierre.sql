-- PASO 49 - seguimientos enlazado al cierre de incidencias
-- Agrega los datos del cierre y quita la llave foránea a la tabla vieja incidencias.
-- No borra filas. Se puede repetir.
reset role;

alter table public.seguimientos
  add column if not exists tipo text not null default 'seguimiento',
  add column if not exists causa_raiz text not null default '',
  add column if not exists accion_correctiva text not null default '',
  add column if not exists validacion_supervisor text not null default '';

do $$
declare c record;
begin
  for c in
    select conname from pg_constraint
    where conrelid = 'public.seguimientos'::regclass and contype = 'f'
      and confrelid in (to_regclass('public.incidencias'), to_regclass('public.imp_incidencias'))
  loop
    execute format('alter table public.seguimientos drop constraint %I', c.conname);
  end loop;
end $$;

create index if not exists seguimientos_incidencia_idx
  on public.seguimientos (id_incidencia);
create index if not exists seguimientos_fecha_idx
  on public.seguimientos (fecha_hora desc);

alter table public.seguimientos enable row level security;
drop policy if exists "seguimientos leen" on public.seguimientos;
create policy "seguimientos leen" on public.seguimientos
  for select to authenticated using (public.es_activo());
drop policy if exists "seguimientos insertan" on public.seguimientos;
create policy "seguimientos insertan" on public.seguimientos
  for insert to authenticated with check (public.es_activo());

grant usage on schema public to authenticated;
grant select, insert on public.seguimientos to authenticated;

select count(*) as filas from public.seguimientos;
