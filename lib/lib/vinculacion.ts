import type { Incidencia, Operador } from './types';

/**
 * Utilidades para identificar al operador de una incidencia.
 * Se usan tanto en Bitácoras (carga CSV y vinculación) como en la Ficha 360.
 */

const NOMBRES_COMUNES = new Set(
  (
    'JOSE JUAN LUIS CARLOS JORGE FRANCISCO MIGUEL ANTONIO PEDRO MANUEL JESUS JAVIER ' +
    'ALEJANDRO ROBERTO FERNANDO RAUL RICARDO ARTURO EDUARDO ENRIQUE GERARDO ALBERTO ' +
    'ARMANDO DANIEL DAVID MARIO SERGIO MARTIN OSCAR HECTOR RUBEN FELIPE ALFREDO GABRIEL ' +
    'VICTOR MARCO ANDRES ADRIAN IVAN OMAR JULIO CESAR SALVADOR ERNESTO ALFONSO RAMIRO ' +
    'GUSTAVO IGNACIO MAURICIO RODRIGO EMILIO LEONARDO TOMAS AGUSTIN HUGO ISAAC JOAQUIN ' +
    'JULIAN LORENZO MARCOS NOE PABLO RENE ROGELIO ULISES ABEL ADOLFO BENJAMIN BERNARDO ' +
    'CRISTIAN DIEGO ELIAS EMMANUEL ESTEBAN EUSEBIO FEDERICO GENARO GILBERTO GONZALO ' +
    'GUILLERMO HERIBERTO HUMBERTO ISRAEL JAIME JONATHAN JOSUE LAZARO LEOPOLDO LUCAS ' +
    'MATEO MOISES NICOLAS OCTAVIO ORLANDO PATRICIO RAFAEL RAMON RIGOBERTO RODOLFO ' +
    'ROLANDO RUFINO SAMUEL SANTIAGO SAUL SEBASTIAN SIMON TOBIAS URIEL VALENTIN VICENTE ' +
    'WENCESLAO YAHIR ZACARIAS ANGEL ' +
    'MARIA ANA GUADALUPE ROSA ELIZABETH CARMEN PATRICIA LILIA LAURA SANDRA MARTHA ' +
    'VERONICA ALEJANDRA ADRIANA GABRIELA MONICA YOLANDA SONIA IRMA TERESA CECILIA ' +
    'BEATRIZ CLAUDIA DIANA ELENA ESTHER EVA GLORIA GRACIELA ISABEL JAZMIN JOSEFINA ' +
    'LETICIA LIDIA LUCIA MAGDALENA MARGARITA MARIBEL MARISOL MERCEDES MIREYA NORMA ' +
    'OLGA RAQUEL REBECA ROCIO ROSARIO SILVIA SOCORRO SOLEDAD SUSANA VIRGINIA XIMENA ' +
    'YESENIA ZULEMA'
  ).split(' ')
);

function textoNormalizado(valor: string) {
  return (valor || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toUpperCase()
    .replace(/\s+/g, ' ')
    .trim();
}

/** Llave para comparar números de empleado: sin ceros a la izquierda. */
export function claveOperador(valor: string) {
  const v = (valor || '').trim().replace(/^'+|'+$/g, '');
  if (!v) return '';
  const compacto = v.replace(/\s+/g, '');
  return /^\d+$/.test(compacto) ? compacto.replace(/^0+(?=\d)/, '') : compacto.toLowerCase();
}

/** Limpia el número tal como se capturó (para guardarlo en operadores.id). */
export function normalizarNumeroEmpleado(valor: string) {
  let v = (valor || '').trim().replace(/^'+|'+$/g, '').replace(/\s+/g, '');
  if (/^\d+\.0+$/.test(v)) v = v.replace(/\.0+$/, '');
  if (/^\d+(?:\.\d+)?E\+\d+$/i.test(v)) {
    const n = Number(v);
    if (Number.isFinite(n)) v = String(Math.round(n));
  }
  return v;
}

/**
 * Deja el nombre como "NOMBRE(S) APELLIDO(S)".
 * - "PEREZ, JUAN" se convierte en "JUAN PEREZ".
 * - "PEREZ GARCIA, JUAN CARLOS" se convierte en "JUAN CARLOS PEREZ GARCIA".
 * - Sin coma detecta nombres propios comunes; si vienen después de apellidos, los reordena.
 */
export function limpiarNombreOperador(valor: string) {
  const limpio = (valor || '').replace(/\s+/g, ' ').trim();
  if (!limpio) return '';
  const idxComa = limpio.indexOf(',');
  if (idxComa > 0) {
    const apellidos = limpio.slice(0, idxComa).replace(/,/g, ' ').replace(/\s+/g, ' ').trim();
    const nombres = limpio.slice(idxComa + 1).replace(/,/g, ' ').replace(/\s+/g, ' ').trim();
    if (apellidos && nombres) return textoNormalizado(`${nombres} ${apellidos}`);
  }
  const tokens = limpio.split(' ').filter(Boolean);
  const idxNombre = tokens.findIndex((t) => NOMBRES_COMUNES.has(textoNormalizado(t)));
  if (idxNombre > 0) {
    const nombres = tokens.slice(idxNombre);
    const apellidos = tokens.slice(0, idxNombre);
    return textoNormalizado([...nombres, ...apellidos].join(' '));
  }
  return textoNormalizado(limpio);
}

/** Nombre comparable: MAYÚSCULAS, sin acentos ni signos. */
export function nombreClave(valor: string) {
  return limpiarNombreOperador(valor)
    .replace(/[^A-Z0-9 ]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

/** Firma sin importar el orden: "PEREZ JUAN" y "JUAN PEREZ" producen lo mismo. */
export function firmaNombre(valor: string) {
  return nombreClave(valor).split(' ').filter(Boolean).sort().join(' ');
}

export interface VinculacionIncidencia {
  id: string;
  id_operador: string;
}

export interface ResultadoVinculacion {
  vinculadas: number;
  errores: number;
  primerError: string;
  primerCodigo: string;
}

export interface IndiceOperadores {
  porId: Map<string, Operador>;
  porClave: Map<string, Operador | null>;
  porNombre: Map<string, Operador | null>;
  porFirma: Map<string, Operador | null>;
}

function agregar(
  mapa: Map<string, Operador | null>,
  clave: string,
  operador: Operador
) {
  if (!clave) return;
  if (!mapa.has(clave)) {
    mapa.set(clave, operador);
    return;
  }
  const previo = mapa.get(clave);
  if (!previo || previo.id !== operador.id) mapa.set(clave, null);
}

/** Índice de operadores por número de empleado y por nombre. Los empates quedan en null. */
export function indexarOperadores(operadores: Operador[]): IndiceOperadores {
  const indice: IndiceOperadores = {
    porId: new Map(),
    porClave: new Map(),
    porNombre: new Map(),
    porFirma: new Map()
  };
  operadores.forEach((operador) => {
    indice.porId.set(operador.id, operador);
    agregar(indice.porClave, claveOperador(operador.id), operador);
    agregar(indice.porNombre, nombreClave(operador.nombre), operador);
    agregar(indice.porFirma, firmaNombre(operador.nombre), operador);
  });
  return indice;
}

type IncidenciaIdentificable = Pick<Incidencia, 'id_operador' | 'no_empleado' | 'operador'>;

/**
 * Encuentra al operador de una incidencia:
 * 1. por id_operador enlazado,
 * 2. por número de empleado,
 * 3. por nombre (mismo orden) o por firma (sin importar el orden).
 */
export function resolverOperadorIncidencia(
  incidencia: IncidenciaIdentificable,
  indice: IndiceOperadores
): Operador | null {
  const id = (incidencia.id_operador || '').trim();
  if (id) {
    const directo = indice.porId.get(id);
    if (directo) return directo;
    const porClave = indice.porClave.get(claveOperador(id));
    if (porClave) return porClave;
  }
  const empleado = (incidencia.no_empleado || '').trim();
  if (empleado) {
    const porNumero = indice.porClave.get(claveOperador(empleado));
    if (porNumero) return porNumero;
  }
  const nombre = (incidencia.operador || '').trim();
  if (nombre) {
    const exacto = indice.porNombre.get(nombreClave(nombre));
    if (exacto) return exacto;
    const porFirma = indice.porFirma.get(firmaNombre(nombre));
    if (porFirma) return porFirma;
  }
  return null;
}

/**
 * Incidencias que todavía no están enlazadas con un operador existente
 * pero que sí pueden identificarse por número de empleado o nombre.
 */
export function vinculacionesPendientes(
  incidencias: Incidencia[],
  operadores: Operador[]
): VinculacionIncidencia[] {
  const indice = indexarOperadores(operadores);
  const salida: VinculacionIncidencia[] = [];
  const vistos = new Set<string>();
  incidencias.forEach((incidencia) => {
    const actual = (incidencia.id_operador || '').trim();
    if (actual) {
      const yaEnlazada = indice.porId.get(actual) || indice.porClave.get(claveOperador(actual));
      if (yaEnlazada) return;
    }
    const operador = resolverOperadorIncidencia(incidencia, indice);
    if (!operador || operador.id === actual) return;
    if (vistos.has(incidencia.id)) return;
    vistos.add(incidencia.id);
    salida.push({ id: incidencia.id, id_operador: operador.id });
  });
  return salida;
}
