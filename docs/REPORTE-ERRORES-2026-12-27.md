# Reporte: errores al guardar préstamos y fotos (27/12/2026)

## Resumen

| Problema | Estado | Qué falta |
|---|---|---|
| Préstamos de manivelas | Causa reproducida en una copia local; corrección lista y probada ahí | Ejecutar `supabase/corregir_prestamos_material.sql` en **Operación** |
| Fotos de unidades | Causa confirmada; código corregido en la rama | Publicar la rama y ligar las 35 fotos ya subidas |

Son dos fallas distintas, en dos proyectos de Supabase distintos.

## Los 33 errores de la gráfica

La gráfica corresponde a **Flota**. En sus 24 horas hay 32 fotos que llegaron a Storage pero no quedaron ligadas a
su unidad: cada una es una subida fallida con un error de Postgres. Queda 1 error sin identificar, porque no hubo
acceso a los registros. Los préstamos fallan en Operación y no están incluidos en esos 33.

## 1. Préstamos de manivelas

**Qué ocurrió.** El `id` de `MATERIAL` se agregó como `bigserial`. Ese tipo exige que el usuario tenga permiso
sobre la secuencia que genera el número. Las otras tablas usan `uuid` o `identity`, que no lo piden; por eso las
incidencias sí se guardan. El permiso venía en `seguridad_p1.sql`, que no se aplicó en este proyecto.

**Evidencia.**
- En producción, `MATERIAL` solo tiene 2 registros antiguos y la auditoría no muestra ninguno creado desde la app.
- En producción, una inserción con el rol de servicio pasa todas las validaciones de la tabla: los datos del
  formulario son correctos. Se usó un `id` ya existente para que la base la rechazara; no se guardó nada.
- En una copia local creada con los scripts del repositorio, guardar un préstamo falla con
  `42501: permission denied for sequence MATERIAL_id_seq`.

No se pudo leer el mensaje original de producción. El script también repone las políticas de `MATERIAL`, por si
faltaran, que es la otra causa posible.

**Solución.** `supabase/corregir_prestamos_material.sql`. Probado en la copia local, ejecutado dos veces:
- un usuario con permiso de edición registra el préstamo y la devolución;
- un usuario de solo lectura sigue bloqueado;
- no modifica registros ni toca otras tablas.

## 2. Fotos de unidades

**Qué ocurrió.** La columna `"URL IMAGEN"` de `UNIDADES` se eliminó del proyecto Flota. La app guardaba el archivo en
Storage y después consultaba esa columna; Postgres respondía `42703: column "URL IMAGEN" does not exist` y la foto
quedaba sin ligar.

**Cuándo.** El 25/12 entre las 6:53 y las 6:54 p. m. (hora de México): la última foto correcta es de las 6:53:16
(T-509) y la primera fallida, de las 6:54:26. No se sabe quién la eliminó ni qué valores contenía.

**Solución.** La app ya no usa esa columna: `fotos_galeria` ya indica cuál es la foto principal. No hace falta cambiar
la base. Probado con una base simulada que tiene las mismas columnas: la primera foto queda como principal y la
segunda se agrega a la galería.

**Fotos por recuperar.** Hay 35 fotos en Storage sin ligar, una por unidad, en 35 unidades. Además, 1 foto registrada
en una galería ya no tiene archivo en Storage.

## Cambios en la aplicación

- Fotos: se quitó el uso de `"URL IMAGEN"` en `lib/services` y `lib/types`.
- `lib/acciones/ficha360.ts`: el mensaje de error incluye el código, por ejemplo `(código 42501)`.
- `app/api/unidades/[eco]/archivos/route.ts`: el mensaje dice qué etapa falló, por ejemplo `Falló: Subir foto.`
