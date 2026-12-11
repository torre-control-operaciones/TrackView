# Paleta · Seguridad Patrimonial

Muestreo de píxeles sobre las 15 imágenes de `referencias/` (agrupando por tono
y luminosidad). Los tokens viven en `app/globals.css` (`@theme` de Tailwind v4)
y se usan como clases: `bg-marca-500`, `text-critico-texto`, `border-alerta-borde`…

| Uso | Token | Hex | Dónde aparece |
|---|---|---|---|
| Acción principal | `marca-500` | `#0048F0` | Botones "Ver seguimiento", tab activa, logo |
| Hover acción | `marca-600` | `#003FD6` | — (derivado) |
| Fila seleccionada | `marca-100` | `#CCD8F4` | Fila activa en tablas |
| Chip de folio | `marca-50` | `#E6EDFE` | Folios en Entrega de turno |
| Barra lateral | `lateral-950` → `lateral-900` | `#041020` → `#081424` | Fondo del menú |
| Ítem activo menú | `lateral-activo` / `lateral-borde` | `#142C54` / `#1C3460` | Opción seleccionada |
| Fondo app | `fondo` | `#F0F0F4` | Lienzo general |
| Tarjetas | `superficie` / `superficie-suave` | `#FFFFFF` / `#F8F8F8` | Tarjetas y paneles |
| Bordes | `borde` / `borde-suave` | `#E4E8EC` / `#E8ECF0` | Tarjetas, tablas |
| Texto | `tinta` / `tinta-suave` | `#061224` / `#5C6478` | Títulos / subtítulos |
| Crítico | `critico-fondo` · `-borde` · `-texto` | `#F6E1E1` · `#F0C0BC` · `#A80000` | "Crítica", "Vencido", "Fuera de servicio" |
| Alerta | `alerta-fondo` · `-pildora` · `-borde` · `-texto` | `#F6EAD2` · `#F6E7B7` · `#F4E0B8` · `#784206` | "En seguimiento", "Por vencer", "En taller" |
| Éxito | `exito-fondo` · `-pildora` · `-borde` · `-texto` | `#E4F3E1` · `#C9E7CC` · `#B8D8C0` · `#085414` | "Activa", "En curso", "Devuelto" |
| Neutro | `neutro-pildora` · `neutro-texto` | `#E4E8EC` · `#3C4456` | "Baja", "En plazo", "Sin asignar" |
