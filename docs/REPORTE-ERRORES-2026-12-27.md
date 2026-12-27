# Reporte: errores al guardar préstamos y fotos (27/12/2026)

## Resumen

| Problema | Estado | Qué falta |
|---|---|---|
| Préstamos de manivelas | Causa reproducida en una copia local; corrección lista y probada ahí | Ejecutar `supabase/corregir_prestamos_material.sql` en **Operación** |
| Fotos de unidades | **Causa exacta sin confirmar**: no hubo acceso al proyecto Flota | Ejecutar `supabase/diagnostico_fotos_flota.sql` en **Flota** y revisar el resultado |

Son dos fallas distintas, en dos proyectos de Supabase distintos.

## Los 33 errores de la gráfica

- La gráfica parece ser del proyecto **Flota**: marca 0 solicitudes de Auth, y el inicio de sesión vive en
  Operación. Si es así, los 33 errores corresponden a Flota (fotos) y no incluyen los préstamos.
- Casi todos caen en la barra de las 6 p. m. aproximadamente, la misma hora del pico de Storage.
- No se pudieron leer los registros de Postgres de ninguno de los dos proyectos, así que no hay un desglose
  error por error.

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

**Lo que se sabe.**
- Sí funcionaba: la auditoría registra 6 fotos guardadas el 25/12 entre 6:50 y 6:53 p. m. (hora de México).
  El código no ha cambiado desde el 24/12, así que lo más probable es un cambio en Flota o en su configuración.
- Editar unidades funcionó el 26/12 a las 6:06 y 6:09 p. m. La conexión y el permiso para modificar `UNIDADES`
  están bien.
- El mensaje de la pantalla descarta tamaño, formato, sesión y permisos del usuario: esos casos muestran otro texto.
- Queda como sospechoso el registro del archivo en Storage o el guardado de la galería.

**Siguiente paso.** `supabase/diagnostico_fotos_flota.sql` repite cada paso de la subida, muestra el error exacto y
deshace todo. No se escribió una corrección porque sería adivinar.

## Cambios en la aplicación

- `lib/acciones/ficha360.ts`: el mensaje de error incluye el código, por ejemplo `(código 42501)`.
- `app/api/unidades/[eco]/archivos/route.ts`: el mensaje dice qué etapa falló, por ejemplo `Falló: Subir foto.`

No se cambió la lógica de guardado ni se eliminó código.
