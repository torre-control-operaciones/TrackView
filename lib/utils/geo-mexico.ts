/**
 * Geografía básica de México para el módulo Análisis (sin dependencias ni red):
 *
 *  - Lectura de coordenadas en texto libre ("19.43, -99.13", enlaces de Maps…).
 *  - Diccionario de estados, ciudades, municipios y tramos carreteros
 *    principales para ubicar aproximadamente una "UBICACION" sin coordenadas.
 *  - Estado y Zona (región) más próximos a un punto: se usa el ancla conocida
 *    más cercana (capitales, ciudades y tramos), suficiente para agrupar.
 */

export interface Punto {
  lat: number;
  lng: number;
}

export const ZONAS = ['Noroeste', 'Norte', 'Noreste', 'Occidente', 'Bajío', 'Centro', 'Golfo', 'Sur', 'Sureste'] as const;
export type Zona = (typeof ZONAS)[number];

interface Estado extends Punto {
  nombre: string;
  zona: Zona;
  /** Variantes con las que aparece en los registros (sin acentos, mayúsculas). */
  alias: string[];
}

export const ESTADOS: Record<string, Estado> = {
  AGS: { nombre: 'Aguascalientes', zona: 'Bajío', lat: 21.88, lng: -102.29, alias: ['AGUASCALIENTES', 'AGS'] },
  BC: { nombre: 'Baja California', zona: 'Noroeste', lat: 30.6, lng: -115.4, alias: ['BAJA CALIFORNIA', 'B.C.', 'BC'] },
  BCS: { nombre: 'Baja California Sur', zona: 'Noroeste', lat: 25.9, lng: -111.6, alias: ['BAJA CALIFORNIA SUR', 'B.C.S.', 'BCS'] },
  CAMP: { nombre: 'Campeche', zona: 'Sureste', lat: 19.0, lng: -90.4, alias: ['CAMPECHE', 'CAMP'] },
  CHIS: { nombre: 'Chiapas', zona: 'Sur', lat: 16.5, lng: -92.6, alias: ['CHIAPAS', 'CHIS'] },
  CHIH: { nombre: 'Chihuahua', zona: 'Norte', lat: 28.6, lng: -106.1, alias: ['CHIHUAHUA', 'CHIH'] },
  CDMX: { nombre: 'Ciudad de México', zona: 'Centro', lat: 19.43, lng: -99.13, alias: ['CIUDAD DE MEXICO', 'CDMX', 'D.F.', 'DISTRITO FEDERAL', 'MEXICO DF', 'MEXICO D.F.'] },
  COAH: { nombre: 'Coahuila', zona: 'Norte', lat: 27.3, lng: -102.0, alias: ['COAHUILA', 'COAH'] },
  COL: { nombre: 'Colima', zona: 'Occidente', lat: 19.1, lng: -103.9, alias: ['COLIMA'] },
  DGO: { nombre: 'Durango', zona: 'Norte', lat: 24.6, lng: -104.7, alias: ['DURANGO', 'DGO'] },
  GTO: { nombre: 'Guanajuato', zona: 'Bajío', lat: 21.0, lng: -101.25, alias: ['GUANAJUATO', 'GTO'] },
  GRO: { nombre: 'Guerrero', zona: 'Sur', lat: 17.6, lng: -99.9, alias: ['GUERRERO', 'GRO'] },
  HGO: { nombre: 'Hidalgo', zona: 'Centro', lat: 20.5, lng: -98.9, alias: ['HIDALGO', 'HGO'] },
  JAL: { nombre: 'Jalisco', zona: 'Occidente', lat: 20.6, lng: -103.6, alias: ['JALISCO', 'JAL'] },
  MEX: { nombre: 'Estado de México', zona: 'Centro', lat: 19.35, lng: -99.65, alias: ['ESTADO DE MEXICO', 'EDO MEX', 'EDO. MEX', 'EDOMEX', 'EDO. DE MEXICO', 'EDO DE MEXICO'] },
  MICH: { nombre: 'Michoacán', zona: 'Occidente', lat: 19.2, lng: -101.9, alias: ['MICHOACAN', 'MICH'] },
  MOR: { nombre: 'Morelos', zona: 'Centro', lat: 18.75, lng: -99.07, alias: ['MORELOS', 'MOR'] },
  NAY: { nombre: 'Nayarit', zona: 'Occidente', lat: 21.75, lng: -104.85, alias: ['NAYARIT', 'NAY'] },
  NL: { nombre: 'Nuevo León', zona: 'Noreste', lat: 25.6, lng: -99.9, alias: ['NUEVO LEON', 'N.L.', 'NL'] },
  OAX: { nombre: 'Oaxaca', zona: 'Sur', lat: 17.0, lng: -96.5, alias: ['OAXACA', 'OAX'] },
  PUE: { nombre: 'Puebla', zona: 'Centro', lat: 19.0, lng: -97.9, alias: ['PUEBLA', 'PUE'] },
  QRO: { nombre: 'Querétaro', zona: 'Bajío', lat: 20.85, lng: -99.85, alias: ['QUERETARO', 'QRO'] },
  QROO: { nombre: 'Quintana Roo', zona: 'Sureste', lat: 19.6, lng: -88.0, alias: ['QUINTANA ROO', 'Q. ROO', 'QROO', 'Q.ROO'] },
  SLP: { nombre: 'San Luis Potosí', zona: 'Bajío', lat: 22.6, lng: -100.4, alias: ['SAN LUIS POTOSI', 'S.L.P.', 'SLP'] },
  SIN: { nombre: 'Sinaloa', zona: 'Noroeste', lat: 25.0, lng: -107.5, alias: ['SINALOA', 'SIN'] },
  SON: { nombre: 'Sonora', zona: 'Noroeste', lat: 29.6, lng: -110.7, alias: ['SONORA', 'SON'] },
  TAB: { nombre: 'Tabasco', zona: 'Sureste', lat: 18.0, lng: -92.6, alias: ['TABASCO', 'TAB'] },
  TAMPS: { nombre: 'Tamaulipas', zona: 'Noreste', lat: 24.3, lng: -98.6, alias: ['TAMAULIPAS', 'TAMPS'] },
  TLAX: { nombre: 'Tlaxcala', zona: 'Centro', lat: 19.4, lng: -98.2, alias: ['TLAXCALA', 'TLAX'] },
  VER: { nombre: 'Veracruz', zona: 'Golfo', lat: 19.5, lng: -96.6, alias: ['VERACRUZ', 'VER'] },
  YUC: { nombre: 'Yucatán', zona: 'Sureste', lat: 20.7, lng: -89.0, alias: ['YUCATAN', 'YUC'] },
  ZAC: { nombre: 'Zacatecas', zona: 'Norte', lat: 23.3, lng: -102.7, alias: ['ZACATECAS', 'ZAC'] }
};

/** [nombre(s) separados por "|", estado, lat, lng] — ciudades, municipios y tramos frecuentes en rutas de carga. */
const LUGARES: [string, keyof typeof ESTADOS, number, number][] = [
  // Centro / Valle de México
  ['CUAUTITLAN IZCALLI|CUAUTITLAN', 'MEX', 19.65, -99.21], ['TULTITLAN', 'MEX', 19.64, -99.17], ['TEPOTZOTLAN', 'MEX', 19.71, -99.22],
  ['HUEHUETOCA', 'MEX', 19.83, -99.2], ['ECATEPEC', 'MEX', 19.6, -99.05], ['TLALNEPANTLA', 'MEX', 19.54, -99.19],
  ['NAUCALPAN', 'MEX', 19.48, -99.24], ['TOLUCA', 'MEX', 19.29, -99.66], ['LERMA', 'MEX', 19.28, -99.51],
  ['TEXCOCO', 'MEX', 19.51, -98.88], ['IXTAPALUCA', 'MEX', 19.32, -98.88], ['CHALCO', 'MEX', 19.26, -98.9],
  ['ATLACOMULCO', 'MEX', 19.8, -99.88], ['ZUMPANGO', 'MEX', 19.8, -99.1], ['TECAMAC', 'MEX', 19.71, -98.97],
  ['NEZAHUALCOYOTL|NEZA', 'MEX', 19.4, -99.02], ['ARCO NORTE', 'HGO', 19.88, -98.95], ['PACHUCA', 'HGO', 20.1, -98.76],
  ['TIZAYUCA', 'HGO', 19.84, -98.98], ['TULA', 'HGO', 20.05, -99.34], ['TEPEJI', 'HGO', 19.9, -99.34],
  ['IZTAPALAPA', 'CDMX', 19.36, -99.06], ['AZCAPOTZALCO', 'CDMX', 19.48, -99.18], ['VALLEJO', 'CDMX', 19.49, -99.15],
  ['CUERNAVACA', 'MOR', 18.92, -99.23], ['CUAUTLA', 'MOR', 18.81, -98.95],
  ['PUEBLA', 'PUE', 19.04, -98.2], ['SAN MARTIN TEXMELUCAN|TEXMELUCAN', 'PUE', 19.28, -98.43], ['ESPERANZA', 'PUE', 18.86, -97.37],
  ['PALMAR DE BRAVO', 'PUE', 18.84, -97.53], ['ACATZINGO', 'PUE', 18.98, -97.78], ['TEHUACAN', 'PUE', 18.46, -97.39],
  ['AMOZOC', 'PUE', 19.04, -98.05], ['TLAXCALA', 'TLAX', 19.32, -98.24], ['APIZACO', 'TLAX', 19.41, -98.14],
  ['CALPULALPAN', 'TLAX', 19.59, -98.57],
  // Bajío
  ['QUERETARO', 'QRO', 20.59, -100.39], ['SAN JUAN DEL RIO', 'QRO', 20.39, -99.99], ['PALMILLAS', 'QRO', 20.35, -99.95],
  ['PEDRO ESCOBEDO', 'QRO', 20.5, -100.14], ['EL MARQUES', 'QRO', 20.62, -100.27], ['CELAYA', 'GTO', 20.52, -100.81],
  ['IRAPUATO', 'GTO', 20.67, -101.35], ['SALAMANCA', 'GTO', 20.57, -101.19], ['LEON', 'GTO', 21.12, -101.68],
  ['SILAO', 'GTO', 20.95, -101.43], ['SAN MIGUEL DE ALLENDE', 'GTO', 20.91, -100.74], ['APASEO', 'GTO', 20.55, -100.68],
  ['SAN LUIS POTOSI', 'SLP', 22.15, -100.98], ['MATEHUALA', 'SLP', 23.65, -100.64], ['VILLA DE REYES', 'SLP', 21.8, -100.93],
  ['AGUASCALIENTES', 'AGS', 21.88, -102.29], ['ZACATECAS', 'ZAC', 22.77, -102.58], ['FRESNILLO', 'ZAC', 23.17, -102.87],
  // Occidente
  ['GUADALAJARA|GDL', 'JAL', 20.67, -103.35], ['ZAPOPAN', 'JAL', 20.72, -103.39], ['TLAQUEPAQUE', 'JAL', 20.64, -103.31],
  ['TLAJOMULCO', 'JAL', 20.47, -103.44], ['EL SALTO', 'JAL', 20.52, -103.18], ['LAGOS DE MORENO', 'JAL', 21.36, -101.93],
  ['OCOTLAN', 'JAL', 20.35, -102.77], ['TEPATITLAN', 'JAL', 20.82, -102.76], ['MORELIA', 'MICH', 19.7, -101.19],
  ['URUAPAN', 'MICH', 19.42, -102.06], ['ZAMORA', 'MICH', 19.98, -102.28], ['LAZARO CARDENAS', 'MICH', 17.96, -102.2],
  ['MANZANILLO', 'COL', 19.05, -104.32], ['COLIMA', 'COL', 19.24, -103.72], ['TEPIC', 'NAY', 21.5, -104.89],
  // Norte / Noreste
  ['MONTERREY|MTY', 'NL', 25.69, -100.32], ['APODACA', 'NL', 25.78, -100.19], ['ESCOBEDO', 'NL', 25.8, -100.32],
  ['SANTA CATARINA', 'NL', 25.68, -100.46], ['GUADALUPE NL', 'NL', 25.68, -100.26], ['SALINAS VICTORIA', 'NL', 25.96, -100.29],
  ['SABINAS HIDALGO', 'NL', 26.51, -100.18], ['LINARES', 'NL', 24.86, -99.57], ['NUEVO LAREDO', 'TAMPS', 27.48, -99.52],
  ['REYNOSA', 'TAMPS', 26.08, -98.28], ['MATAMOROS', 'TAMPS', 25.87, -97.5], ['TAMPICO', 'TAMPS', 22.25, -97.86],
  ['ALTAMIRA', 'TAMPS', 22.39, -97.94], ['CIUDAD VICTORIA|CD VICTORIA', 'TAMPS', 23.74, -99.15], ['SALTILLO', 'COAH', 25.42, -101.0],
  ['RAMOS ARIZPE', 'COAH', 25.54, -100.95], ['TORREON', 'COAH', 25.54, -103.41], ['MONCLOVA', 'COAH', 26.91, -101.42],
  ['PIEDRAS NEGRAS', 'COAH', 28.7, -100.52], ['GOMEZ PALACIO', 'DGO', 25.57, -103.5], ['DURANGO', 'DGO', 24.02, -104.66],
  ['CIUDAD JUAREZ|CD JUAREZ', 'CHIH', 31.69, -106.42], ['CHIHUAHUA', 'CHIH', 28.63, -106.07], ['DELICIAS', 'CHIH', 28.19, -105.47],
  ['PARRAL', 'CHIH', 26.93, -105.66],
  // Noroeste
  ['HERMOSILLO', 'SON', 29.07, -110.96], ['NOGALES', 'SON', 31.31, -110.94], ['CIUDAD OBREGON|CD OBREGON', 'SON', 27.49, -109.94],
  ['NAVOJOA', 'SON', 27.08, -109.44], ['GUAYMAS', 'SON', 27.92, -110.9], ['SAN LUIS RIO COLORADO', 'SON', 32.46, -114.77],
  ['CULIACAN', 'SIN', 24.8, -107.39], ['MAZATLAN', 'SIN', 23.25, -106.41], ['LOS MOCHIS', 'SIN', 25.79, -108.99],
  ['TIJUANA', 'BC', 32.51, -117.04], ['MEXICALI', 'BC', 32.62, -115.45], ['ENSENADA', 'BC', 31.87, -116.6],
  ['TECATE', 'BC', 32.57, -116.63], ['LA PAZ', 'BCS', 24.14, -110.31], ['LOS CABOS|SAN JOSE DEL CABO', 'BCS', 23.06, -109.7],
  // Golfo / Sur / Sureste
  ['VERACRUZ', 'VER', 19.17, -96.13], ['XALAPA|JALAPA', 'VER', 19.54, -96.91], ['ORIZABA', 'VER', 18.85, -97.1],
  ['CORDOBA', 'VER', 18.88, -96.93], ['CUMBRES DE MALTRATA|MALTRATA', 'VER', 18.81, -97.27], ['COATZACOALCOS', 'VER', 18.13, -94.46],
  ['MINATITLAN', 'VER', 17.99, -94.55], ['POZA RICA', 'VER', 20.53, -97.46], ['TUXPAN', 'VER', 20.96, -97.4],
  ['ACAYUCAN', 'VER', 17.95, -94.91], ['LA TINAJA', 'VER', 18.77, -96.47], ['COSAMALOAPAN', 'VER', 18.37, -95.8],
  ['VILLAHERMOSA', 'TAB', 17.99, -92.93], ['CARDENAS TAB', 'TAB', 18.0, -93.38], ['CIUDAD DEL CARMEN|CD DEL CARMEN', 'CAMP', 18.65, -91.81],
  ['CAMPECHE', 'CAMP', 19.83, -90.53], ['ESCARCEGA', 'CAMP', 18.61, -90.74], ['MERIDA', 'YUC', 20.97, -89.62],
  ['CANCUN', 'QROO', 21.16, -86.85], ['CHETUMAL', 'QROO', 18.5, -88.3], ['PLAYA DEL CARMEN', 'QROO', 20.63, -87.08],
  ['TUXTLA GUTIERREZ|TUXTLA', 'CHIS', 16.75, -93.12], ['TAPACHULA', 'CHIS', 14.9, -92.26], ['SAN CRISTOBAL DE LAS CASAS', 'CHIS', 16.74, -92.64],
  ['OAXACA', 'OAX', 17.07, -96.72], ['JUCHITAN', 'OAX', 16.43, -95.02], ['SALINA CRUZ', 'OAX', 16.17, -95.2],
  ['ACAPULCO', 'GRO', 16.85, -99.82], ['CHILPANCINGO', 'GRO', 17.55, -99.5], ['IGUALA', 'GRO', 18.35, -99.54]
];

export const sinAcentosGeo = (s: string) => s.normalize('NFD').replace(/[̀-ͯ]/g, '');
const normal = (s: string) => ` ${sinAcentosGeo(s).toUpperCase().replace(/[^A-Z0-9.]+/g, ' ').replace(/\s+/g, ' ').trim()} `;

interface Ancla extends Punto {
  patron: string;
  estado: string;
  especifico: boolean;
}

const ANCLAS: Ancla[] = [
  ...LUGARES.flatMap(([nombres, estado, lat, lng]) =>
    nombres.split('|').map((n) => ({ patron: normal(n), estado, lat, lng, especifico: true }))
  ),
  ...Object.entries(ESTADOS).flatMap(([clave, e]) =>
    e.alias.filter((a) => a.length > 3 || a.includes('.')).map((a) => ({ patron: normal(a), estado: clave, lat: e.lat, lng: e.lng, especifico: false }))
  )
].sort((a, b) => Number(b.especifico) - Number(a.especifico) || b.patron.length - a.patron.length);

const PUNTOS_REFERENCIA: { estado: string; lat: number; lng: number }[] = [
  ...Object.entries(ESTADOS).map(([estado, e]) => ({ estado, lat: e.lat, lng: e.lng })),
  ...LUGARES.map(([, estado, lat, lng]) => ({ estado, lat, lng }))
];

/** México continental con margen. */
export const dentroDeMexico = (p: Punto) => p.lat >= 14 && p.lat <= 33.3 && p.lng >= -118.5 && p.lng <= -86.5;

/** Lee "19.43, -99.13", "19.43 -99.13", enlaces de Google Maps (@lat,lng / q=lat,lng) o lng/lat invertidos. */
export function leerCoordenadas(texto: unknown): Punto | null {
  const s = String(texto ?? '');
  const m = s.match(/(-?\d{1,3}\.\d{2,})\s*[,;/\s]\s*(-?\d{1,3}\.\d{2,})/);
  if (!m) return null;
  let a = Number(m[1]);
  let b = Number(m[2]);
  if (Math.abs(a) > 90) [a, b] = [b, a];
  // Longitud capturada sin signo (es común en registros manuales).
  if (b > 86 && b < 119) b = -b;
  const p = { lat: a, lng: b };
  return dentroDeMexico(p) ? p : null;
}

export function punto(lat: unknown, lng: unknown): Punto | null {
  const a = Number(String(lat ?? '').replace(',', '.'));
  let b = Number(String(lng ?? '').replace(',', '.'));
  if (!Number.isFinite(a) || !Number.isFinite(b) || (a === 0 && b === 0)) return null;
  if (b > 86 && b < 119) b = -b;
  const p = { lat: a, lng: b };
  return dentroDeMexico(p) ? p : null;
}

/** Lugar conocido mencionado en el texto (la coincidencia más específica gana). */
export function buscarLugar(texto: unknown): (Punto & { estado: string }) | null {
  const t = normal(String(texto ?? ''));
  if (t.trim().length < 3) return null;
  const hallados = ANCLAS.filter((x) => t.includes(x.patron));
  // "NUEVO LEON" no debe ubicarse en la ciudad de León: se descartan las
  // coincidencias contenidas dentro de otra más larga.
  const validos = hallados.filter((x) => !hallados.some((y) => y !== x && y.patron.length > x.patron.length && y.patron.includes(x.patron.trim())));
  // Ciudades/tramos antes que estados; entre ellos, el mencionado al final
  // ("AUT. MEXICO-QUERETARO KM 150 PALMILLAS" -> Palmillas).
  const a = validos.sort((x, y) => Number(y.especifico) - Number(x.especifico) || t.lastIndexOf(y.patron) - t.lastIndexOf(x.patron))[0];
  return a ? { lat: a.lat, lng: a.lng, estado: a.estado } : null;
}

/** Clave del estado cuyo punto de referencia está más cerca. */
export function estadoMasCercano(p: Punto): string {
  let mejor = PUNTOS_REFERENCIA[0];
  let d = Infinity;
  const cos = Math.cos((p.lat * Math.PI) / 180);
  for (const r of PUNTOS_REFERENCIA) {
    const dx = (r.lng - p.lng) * cos;
    const dy = r.lat - p.lat;
    const x = dx * dx + dy * dy;
    if (x < d) { d = x; mejor = r; }
  }
  return mejor.estado;
}

/** Clave de estado a partir de un nombre ("Nuevo León", "N.L.", "EDO MEX"…). */
export function estadoPorNombre(texto: unknown): string | null {
  const t = normal(String(texto ?? ''));
  if (t.trim().length < 2) return null;
  for (const [clave, e] of Object.entries(ESTADOS)) {
    if (e.alias.some((a) => t === normal(a)) || t === normal(e.nombre)) return clave;
  }
  for (const [clave, e] of Object.entries(ESTADOS)) {
    if (e.alias.some((a) => a.length > 4 && t.includes(normal(a)))) return clave;
  }
  return null;
}

export const zonaDeEstado = (clave: string | null): Zona | null => (clave ? ESTADOS[clave]?.zona ?? null : null);
export const nombreEstado = (clave: string | null): string | null => (clave ? ESTADOS[clave]?.nombre ?? null : null);
