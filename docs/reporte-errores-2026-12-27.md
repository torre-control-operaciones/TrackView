# Reporte: errores al guardar préstamos y fotos (26–27 dic 2026)

## Resumen

| Falla | Estado | Qué falta |
|---|---|---|
| Préstamos (manivela, extintor) | Causa acotada a permisos; corrección escrita y probada en una base local | Ejecutar `supabase/corregir_prestamos_material.sql` en **Operación** |
| Fotos de unidades | **Causa sin confirmar**: no hubo acceso al proyecto Flota | Ver el error exacto (abajo) |
| Los 33 errores de Postgres | **No se leyeron uno por uno**: no hubo acceso a los registros (logs) | Ídem |

La app usa dos proyectos de Supabase: **Operación** (préstamos, incidencias, usuarios) y **Flota** (unidades y fotos).
La gráfica de los 33 errores muestra 249 peticiones de Storage. Operación no tiene ningún bucket, así que
probablemente es la de Flota, y los errores de préstamos estarían en los registros de Operación.

## 1. Préstamos

**Qué ocurrió.** La app guarda con la sesión del usuario (rol `authenticated`) y ese rol no tiene completo el permiso
para agregar filas en `MATERIAL`. No depende de lo que se capture.

**Evidencia en la base real**

- `MATERIAL` tiene solo 2 filas antiguas y ningún movimiento en la auditoría: no hay rastro de que un préstamo se haya guardado desde la app.
- El mismo registro que envía la app, mandado con la llave de servidor, pasa todas las validaciones. Los valores
  ("Manivela", "Bueno", "Por devolver", la fecha), las columnas y el número automático (`id`) están bien.
- Incidencias, seguimientos y viajes sí se guardan con la misma sesión. La diferencia es el permiso de esta tabla.
- El único script que daba esos permisos a `MATERIAL` es `seguridad_p1.sql`, y no parece aplicado: faltan sus funciones.

Queda por exclusión una de tres piezas: política RLS, permiso de la tabla o permiso de la secuencia de `id`. El script
corrige las tres y muestra una columna **antes** que dice cuál faltaba.

**Solución.** `supabase/corregir_prestamos_material.sql`: lee un perfil activo y escribe quien puede editar. No modifica
registros ni retira otras políticas; se puede repetir. En una base local, el alta falló en las tres variantes antes
del script y funcionó después. También incluye el permiso para registrar devoluciones.

## 2. Fotos

**Lo que se sabe**

- La función sirvió: 12 fotos registradas, las últimas 6 el 25 dic entre 18:50 y 18:53 (hora de México). Después, ninguna.
- El código de subida no cambió entre esas fotos y la falla.
- Editar unidades en Flota siguió funcionando el 26 dic a las 18:06 y 18:09. No es una caída general.
- El mensaje "No se pudo subir el archivo." era el mismo para cualquier causa, por eso la captura no permite distinguirla.

**Cómo obtener la causa** (cualquiera sirve)

1. Vercel → proyecto → Logs → buscar `[unidades/archivos]`. Ahí ya está el error completo.
2. Supabase → proyecto Flota → Logs → Postgres, filtrar por *Error* el 26 dic cerca de las 18:00.
3. Con esta versión publicada, repetir la subida: el mensaje ya incluye el código.

## 3. Cambios en el código

| Archivo | Cambio |
|---|---|
| `supabase/corregir_prestamos_material.sql` | Nuevo: permisos de `MATERIAL` |
| `lib/acciones/ficha360.ts` | Un permiso denegado ya no dice "Intenta de nuevo": avisa que hay que llamar al administrador |
| `lib/services/unidades.service.ts`, `app/api/unidades/[eco]/archivos/route.ts`, `SubirArchivo.tsx` | El error de subida muestra su código |
| `README.md` | Menciona el script nuevo |

No se cambió el flujo de guardado ni se eliminó código. Verificación: tipos correctos y 16 de 16 pruebas.

## 4. Pruebas hechas sobre la base real

Se enviaron 6 altas a `MATERIAL` diseñadas para ser rechazadas (repetían un `id` existente). No quedó ningún registro:
siguen las mismas 2 filas. Dejan 6 errores "duplicate key … MATERIAL_pkey" en los registros de Operación del 27 dic,
y el siguiente préstamo puede saltarse un número de `id`.

## 5. Hallazgo aparte: contraseñas

`PERFILES` tiene una columna `contraseña` con valor en los 4 perfiles. No se consultó su contenido. La app no la usa
(las contraseñas viven cifradas en Auth); conviene revisarla y vaciarla. No se modificó.
