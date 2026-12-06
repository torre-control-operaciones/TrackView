-- INC 06 - Contacto de emergencia en "Operadores"
-- La pantalla Bitacoras edita telefono, contacto y parentesco. Se puede repetir.
reset role;

alter table public."Operadores"
  add column if not exists "CONTACTO" text;

create index if not exists operadores_empleado_idx
  on public."Operadores" ("NO. EMPLEADO");

select count(*) as operadores from public."Operadores";
