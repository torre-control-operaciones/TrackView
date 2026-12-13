/**
 * Intérprete de preguntas en español del Asistente IA (motor interno, sin
 * servicios externos). Convierte el texto libre en una consulta estructurada:
 * intenciones (qué quiere saber) y entidades (folios, empleados, ECOs).
 * Es una función pura: no consulta la base de datos, así se puede probar sola.
 */

export type Intencion =
  | 'seguimientos'
  | 'unidades'
  | 'material'
  | 'entregas'
  | 'patrones'
  | 'siniestros'
  | 'expediente'
  | 'ayuda';

export interface ConsultaAsistente {
  /** Pregunta normalizada (minúsculas, sin acentos). */
  texto: string;
  intenciones: Intencion[];
  /** Folios "INC-1042" (en mayúsculas). */
  folios: string[];
  /** Números de empleado tal como se escribieron ("OP-01234", "1234"). */
  empleados: string[];
  /** Candidatos a ECO de unidad / remolque ("T-441", "R-120", "441"). */
  ecos: string[];
  /** Palabras significativas para buscar operadores por nombre. */
  palabras: string[];
  filtros: {
    soloVencidos: boolean;
    soloPorVencer: boolean;
    soloMantenimiento: boolean;
    soloFuera: boolean;
    soloRemolques: boolean;
    soloTractos: boolean;
  };
}

export const normalizar = (s: string) =>
  s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/\s+/g, ' ').trim();

const PALABRAS_VACIAS = new Set([
  'que', 'cual', 'cuales', 'cuanto', 'cuantos', 'cuantas', 'como', 'donde', 'cuando', 'quien', 'quienes', 'del', 'de', 'la', 'las',
  'los', 'el', 'en', 'un', 'una', 'unos', 'unas', 'por', 'para', 'con', 'sin', 'sobre', 'hay', 'tiene', 'tienen', 'esta', 'estan',
  'este', 'esta', 'estos', 'estas', 'ese', 'esa', 'mes', 'dia', 'hoy', 'ayer', 'semana', 'dame', 'dime', 'muestra', 'muestrame',
  'quiero', 'ver', 'saber', 'lista', 'listado', 'todos', 'todas', 'resumen', 'informacion', 'info', 'datos', 'favor', 'porfavor',
  'operador', 'operadores', 'unidad', 'unidades', 'folio', 'folios', 'empleado', 'numero', 'expediente', 'busca', 'buscar',
  'hola', 'buenas', 'buenos', 'dias', 'tardes', 'noches', 'gracias', 'sus', 'mis', 'nos', 'les', 'ella', 'ellos', 'tiene',
  'incidencia', 'incidencias', 'seguimiento', 'seguimientos', 'vencer', 'vencidos', 'vencidas', 'taller', 'mantenimiento',
  'material', 'turno', 'entrega', 'entregas', 'patrones', 'patron', 'focos', 'rojos', 'velocidad', 'estadias', 'camaras',
  'remolque', 'remolques', 'tracto', 'tractos', 'servicio', 'fuera', 'siniestro', 'siniestros', 'tramo', 'zona', 'riesgo'
]);

const RE = {
  seguimientos: /seguimiento|vencid|por vencer|vence|venc[ea]|pendient|atrasad|\bsla\b|abiert|activ[oa]s? (folios|incidencias)|alerta|critic|sin area|escalad/,
  unidades: /mantenimiento|taller|fuera de servicio|fuera de operacion|\bunidad(es)?\b|tracto|remolque|\bcajas?\b|flota|reparaci|corralon|\bplacas?\b|inactiv|de baja/,
  material: /material|prestamo|prestad|devolver|devoluci|herramient|equipo prestado|reposici/,
  entregas: /entrega(s)? de turno|\bturnos?\b|relevo|cambio de turno|bitacora de turno/,
  patrones: /patron|foco|rojo|tendenc|reincid|recurren|repetitiv|exceso|velocidad|\bkm\b|estadia|camara|visibilidad|riesgo|ranking|top\b|del mes|este mes|ultimos 30|hallazgo|anomal/,
  siniestros: /siniestr|aseguradora|ajustador|costo|accidente|robo|choque|percance|cristalazo|volcadura/,
  ayuda: /\bayuda\b|que puedes|que sabes|como funciona|ejemplos?|opciones|menu|^hola\b|^buen[oa]s?\b|estado de la operacion|resumen general|panorama/
};

const unico = <T,>(xs: T[]) => [...new Set(xs)];

export function interpretarPregunta(pregunta: string): ConsultaAsistente {
  const crudo = pregunta.slice(0, 2000);
  const texto = normalizar(crudo);

  // ── Entidades
  const folios = unico([...texto.matchAll(/\binc[\s\-_]*(\d{1,7})\b/g)].map((m) => `INC-${m[1]}`));
  // "folio 1042" sin prefijo también se interpreta como INC-1042.
  for (const m of texto.matchAll(/\bfolio\s*(?:no\.?|num(?:ero)?\.?|#)?\s*(\d{1,7})\b/g)) folios.push(`INC-${m[1]}`);

  const empleados = unico([
    ...[...texto.matchAll(/\bop[\s\-_]*(\d{2,8})\b/g)].map((m) => `OP-${m[1]}`),
    ...[...texto.matchAll(/\b(?:empleado|no\.? ?emp(?:leado)?|num(?:ero)? de empleado|n[uú]mero de empleado)\s*(?:no\.?|#)?\s*([a-z]{0,3}-?\d{2,8})\b/g)].map((m) => m[1].toUpperCase())
  ]);

  const ecos = unico([
    // T-441, R-120, TR-15, C-12 …
    ...[...texto.matchAll(/\b([a-z]{1,3})[\-_]?(\d{2,5})\b/g)]
      .filter((m) => !['inc', 'op', 'km', 'kmh', 'hrs', 'min', 'no', 'num', 'de', 'el', 'la', 'en', 'los', 'las', 'mas', 'top', 's'].includes(m[1]))
      .map((m) => `${m[1].toUpperCase()}-${m[2]}`),
    // "unidad 441", "eco 441", "remolque 120"
    ...[...texto.matchAll(/\b(?:unidad|eco|economico|tracto|remolque|caja)\s*(?:no\.?|#)?\s*([a-z]{0,3}-?\d{2,5})\b/g)].map((m) => m[1].toUpperCase())
  ]);

  const palabras = unico(
    texto.replace(/[^a-z0-9ñ ]+/g, ' ').split(' ')
      .filter((p) => p.length >= 3 && !/\d/.test(p) && !PALABRAS_VACIAS.has(p))
  );

  // ── Intenciones
  const intenciones: Intencion[] = [];
  if (folios.length || empleados.length) intenciones.push('expediente');
  if (RE.seguimientos.test(texto)) intenciones.push('seguimientos');
  if (RE.material.test(texto)) intenciones.push('material');
  if (RE.entregas.test(texto)) intenciones.push('entregas');
  if (RE.siniestros.test(texto) && !folios.length) intenciones.push('siniestros');
  // "del mes" / "este mes" solo es tema de patrones si la pregunta no trata ya de siniestros o percances.
  const textoPatrones = intenciones.includes('siniestros') ? texto.replace(/\b(del|este|el) mes\b|ultimos 30/g, ' ') : texto;
  if (RE.patrones.test(textoPatrones) && !folios.length && !empleados.length) intenciones.push('patrones');
  // "unidades en taller" es listado; "unidad T-441" es expediente.
  if (RE.unidades.test(texto) && !(ecos.length && !/mantenimiento|taller|fuera de servicio/.test(texto))) intenciones.push('unidades');
  if (ecos.length && !intenciones.includes('unidades')) intenciones.push('expediente');
  if (RE.ayuda.test(texto) && !intenciones.length) intenciones.push('ayuda');

  return {
    texto,
    intenciones: unico(intenciones),
    folios: unico(folios),
    empleados,
    ecos,
    palabras,
    filtros: {
      soloVencidos: /vencid|atrasad/.test(texto) && !/por vencer|proxim/.test(texto),
      soloPorVencer: /por vencer|proxim[oa]s? a vencer|vence(n)? pronto/.test(texto) && !/vencid/.test(texto),
      soloMantenimiento: /mantenimiento|taller|reparaci/.test(texto) && !/fuera/.test(texto),
      soloFuera: /fuera de servicio|fuera de operacion|de baja|inactiv/.test(texto) && !/mantenimiento|taller/.test(texto),
      soloRemolques: /remolque|\bcajas?\b/.test(texto) && !/tracto|\bunidad/.test(texto),
      soloTractos: /tracto/.test(texto) && !/remolque|\bcajas?\b/.test(texto)
    }
  };
}
