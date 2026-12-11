// Mapa esquemático de México + catálogo de UBICACIONES -> coordenada aproximada.
// Sin CDN ni librerías: el contorno viene de Natural Earth (dominio público)
// proyectado con Web Mercator y simplificado para caber en el SVG.

export type GeoPoint = {
  lat: number;
  lng: number;
  label: string;
  valor?: number;
  /** true cuando la coordenada se dedujo de UBICACION, no de lat/lng reales. */
  aprox?: boolean;
};

// Proyección compartida entre el contorno y las burbujas.
export const GEO_VIEW = {
  w: 320,
  h: 212,
  lngMin: -117.2,
  lngMax: -86.7,
  latMin: 14.4,
  latMax: 32.8,
  mercMin: 0.2540158453,
  mercMax: 0.6065701157
};

function mercY(lat: number) {
  return Math.log(Math.tan(Math.PI / 4 + (lat * Math.PI) / 180 / 2));
}

/** Coordenada geográfica -> punto dentro del viewBox del mapa. */
export function geoXY(lat: number, lng: number) {
  const span = GEO_VIEW.mercMax - GEO_VIEW.mercMin;
  return {
    x: ((lng - GEO_VIEW.lngMin) / (GEO_VIEW.lngMax - GEO_VIEW.lngMin)) * GEO_VIEW.w,
    y: ((GEO_VIEW.mercMax - mercY(lat)) / span) * GEO_VIEW.h
  };
}

// Contorno de México (Natural Earth 1:110m, simplificado con Douglas-Peucker).
export const MEXICO_PATH =
  'M0.8 3.3L26 1L25 3.4L64.8 18.1L94 18.1L94 13L112.2 13L116 17.3L127.6 26.6L131.1 33L133.7 39.6L139.1 43.2L147.8 46.9L154.4 37.3L163 37.1L170.4 41.9L175.7 50.1L179.3 57.1L185.5 63.9L187.8 72.2L190.7 77.7L198.9 81.3L206.4 83.9L210.5 83.5L206.4 93.7L204.6 102L203.8 117.4L202.8 122.9L204.6 129.1L207.9 134.6L209.9 143.3L216.9 151.7L219.4 158L223.5 163.5L234.6 166.4L238.9 171.1L248.1 168L256.1 166.8L270.6 163L277.3 158.4L279.8 151.9L280.6 142.5L282.5 139.2L289.6 136.3L300.7 133.7L309.9 134.1L316.3 133.1L318.8 135.5L318.5 140.9L312.8 147.6L310.3 154.4L312.3 156.3L308.1 169.8L305.4 166.9L301.2 167.3L297.5 173.9L295.6 172.6L294.3 173.1L294.4 174.8L274.9 174.7L274.9 180.9L270.1 180.9L274 184.5L277.9 187.1L279.1 189.5L280.8 190.1L280.5 193.8L267 193.9L262 202.8L263.5 204.8L262.3 207.3L262 210.5L250.1 198.8L244.7 195.3L236.2 192.4L230.3 193.2L221.9 197.3L216.6 198.4L209.2 195.5L201.3 193.4L191.5 188.4L183.6 186.9L171.8 181.8L163 176.5L160.3 173.6L154.5 172.9L143.7 169.4L139.4 164.4L128.1 158.1L122.8 151L120.3 145.6L123.8 144.5L122.7 141.3L125.2 138.4L125.2 134.5L121.7 129.4L120.7 124.9L117.2 119.2L108 107.8L97.4 98.8L92.3 91.6L83.3 86.9L81.4 84L83 76.8L77.6 74.1L71.4 68.4L68.8 60.1L63.2 59.1L52.2 47L51.7 43.3L46.1 34.2L42.3 24.9L42.5 20.2L34.9 15.3L31.4 15.8L25.4 12.4L23.7 17.4L25.5 23.3L26.5 32.5L30.1 37.5L37.9 45.8L39.6 48.6L41.2 49.4L42.6 53.5L44.5 53.4L46.6 61L49.8 64.1L52 68.2L58.6 74.2L62.1 85.1L68.1 95.6L68.7 101.7L73.7 102.1L81.7 112.4L81.5 114.5L77.1 118.7L75.2 118.6L72.4 111.7L65.6 105.1L58 99.6L52.6 96.6L53 88.2L51.4 81.9L39.2 73L37.8 74.5L35.2 71.4L28.7 68.6L22.5 61.7L23.3 60.8L27.6 61.5L31.5 57.1L31.9 51.7L23.8 43.1L17.6 39.8L5 14.4L0.8 3.3Z';

/**
 * Coordenadas aproximadas (cabecera municipal / punto medio de corredor)
 * para las 122 UBICACIONES reales del archivo KCC. Las que no existen aquí
 * (ND y números sueltos) se omiten del mapa en lugar de inventar un punto.
 */
const UBICACIONES: Record<string, [number, number]> = {
  'TLALNEPANTLA DE BAZ': [19.537, -99.1954],
  'CUAUTITLAN IZCALLI': [19.6464, -99.18],
  'TEPOTZOTLAN': [19.7161, -99.2236],
  'ECATEPEC DE MORELOS': [19.6018, -99.05],
  'CHALCO': [19.2617, -98.8967],
  'TULTITLAN': [19.6464, -99.1694],
  'CENTRO': [19.4326, -99.1332],
  'SAN MARTIN TEXMELUCAN': [19.284, -98.434],
  'MORELIA': [19.706, -101.195],
  'TETLA': [19.4333, -98.1],
  'SAN JUAN DEL RIO': [20.389, -99.996],
  'CARDENAS': [18.0013, -93.3758],
  'TULTEPEC': [19.685, -99.128],
  'TEPEJI DEL RIO DE OCAMPO': [19.905, -99.343],
  'HUIMANGUILLO': [17.8333, -93.3833],
  'CIENEGA DE FLORES': [25.95, -100.1667],
  'SAN LUIS POTOSI': [22.1565, -100.9855],
  'COSAMALOAPAN': [18.3667, -95.8],
  'IXTAPALUCA': [19.3167, -98.8833],
  'SALINAS VICTORIA': [25.95, -100.2833],
  'RAMOS ARIZPE': [25.55, -100.95],
  'LAS VIGAS DE RAMIREZ': [19.6333, -99.4667],
  'VISTA HERMOSA': [18.8667, -102.2],
  'CHAMPOTON': [19.35, -90.7167],
  'JILOTEPEC': [19.95, -99.5333],
  'MONTERREY': [25.6866, -100.3161],
  'NEXTLALPAN': [19.75, -99.1667],
  'AZCAPOTZALCO': [19.4833, -99.1833],
  'OCOTLAN': [20.35, -102.7667],
  'CORTAZAR': [20.4833, -100.9667],
  'VILLA DE TEZONTEPEC': [19.8333, -98.8833],
  'CUAJIMALPA DE MORELOS': [19.3667, -99.3],
  'EL MARQUES': [19.4, -100.25],
  'PUEBLA': [19.0414, -98.2063],
  'MEX - QRO': [19.9, -99.6],
  'EL SALTO': [20.5167, -103.2],
  'SAN MIGUEL XOXTLA': [19.1667, -98.3167],
  'EMILIANO ZAPATA': [18.8333, -99.1833],
  'GUSTAVO A. MADERO': [19.4833, -99.1],
  'GENERAL ESCOBEDO': [25.8, -100.3167],
  'GALEANA': [24.8333, -100.0833],
  'SAN JOSE ITURBIDE': [20.9833, -100.3833],
  'CUNDUACAN': [18.0667, -93.1667],
  'MARAVATIO': [19.8833, -100.45],
  'ESPERANZA': [18.8667, -97.4],
  'CUAUTITLAN': [19.6667, -99.1833],
  'SALTILLO': [25.4267, -100.9955],
  'TEPATITLAN DE MORELOS': [20.8167, -102.7667],
  'PUEBLA - XALAPA': [19.3, -97.6],
  'MEX - PUEBLA': [19.2, -98.6],
  'TIMILPAN': [19.8667, -99.7167],
  'CENTLA': [18.5, -92.65],
  'CUAUHTEMOC': [19.4333, -99.1667],
  'SAN MARTIN - TLAXCALA': [19.3, -98.34],
  'ECATEPEC': [19.6018, -99.05],
  'ZINAPECUARO': [19.8667, -100.8],
  'MARAVATIO - ATLACOMULCO': [19.75, -100.1],
  'ZAPOTLANEJO': [20.55, -103.1],
  'JALTENCO': [19.75, -99.2],
  'KIMBERLY CLARK': [19.6, -99.06],
  'LAS AMERICAS': [19.55, -99.15],
  'TEXCOCO': [19.5167, -98.8833],
  'TEPETITLA DE LARDIZABAL': [19.2833, -98.3833],
  'SAN JUAN BAUTISTA TUXTEPEC': [18.0833, -96.1167],
  'JILOTEPEC,MEXICO CARRETERA DE CUOTAQUERETARO - MEXICO': [19.95, -99.5333],
  'PEROTE': [19.5667, -97.25],
  'HUANIQUEO': [20.0, -100.5],
  'LAGOS DE MORENO - ZAPOTLANEJO': [21.0, -102.5],
  'XOCHIMILCO': [19.25, -99.1],
  'CHAPA DE MOTA': [19.8, -99.55],
  'CUAPIAXTLA': [19.3, -97.7],
  'CORONANGO': [19.15, -98.3],
  'ACAMBAY': [19.95, -99.85],
  'GDL - MORELIA': [20.2, -102.0],
  'CALLE ZACATECAS, CEYLAN TLANEPANTLA': [19.55, -99.2],
  'SOYANIQUILPAN DE JUAREZ': [19.65, -99.4],
  'LOS AGUILARES': [19.6, -99.3],
  'VILLAHERMOSA': [17.9892, -92.9281],
  'COACALCO DE BERRIOZABAL': [19.6333, -99.1],
  'CORDOBA - VERACRUZ': [19.0, -96.7],
  'COATZACOALCOS': [18.15, -94.45],
  'JESUS MARIA': [21.96, -102.34],
  'NACAJUCA': [18.1667, -92.9],
  'CEDRAL': [23.8167, -100.7167],
  'HUEJOTZINGO': [19.15, -98.4],
  'IXTACZOQUITLAN': [18.85, -97.05],
  'SAN JUAN DE LOS LAGOS - LAGOS DE MORENO': [21.5, -102.1],
  'TLAXCALA': [19.3189, -98.2375],
  'MORELOS Y PAVON, IXTACZOQUITLAN, VERACRUZ': [18.85, -97.05],
  'TEOTZOTLAN': [19.7161, -99.2236],
  'LA CHIMENEA': [19.5, -99.2],
  'YAUHQUEMEHCAN': [19.35, -98.75],
  'SAN MIGUEL DE LOS JAGUEYES': [19.55, -98.97],
  'TOLUCA': [19.2826, -99.6557],
  'ATITALAQUIA': [20.05, -99.2],
  'APIZACO': [19.4167, -98.6],
  'NEZAHUALCOYOTL': [19.4, -99.05],
  'JOCOTEPEC': [20.2833, -103.4333],
  'COSOLEACAQUE': [18.0, -94.6],
  'HUEHUETOCA': [19.8333, -99.2],
  'METEPEC': [19.25, -99.6],
  'SAN PEDRO TLAQUEPAQUE': [20.6, -103.4],
  'TULA DE ALLENDE': [20.05, -99.35],
  'APODACA': [25.7833, -100.1833],
  'TLANEPANTLA - CUATUTLAN': [19.6, -99.2],
  'MINATITLAN': [17.9833, -94.55],
  'MERIDA': [20.9674, -89.5926],
  'MICHIACAN': [19.7, -101.2],
  'ACULCO': [20.1, -99.8333],
  'TEPEJI': [19.905, -99.343],
  'SAN LUIS DE LA PAZ': [21.3, -100.5167],
  'SAN PABLO DEL MONTE': [19.1167, -98.1],
  'PARADOR LA CABANA': [19.5, -99.5],
  'LIB. DE MATEHUALA': [23.65, -100.65],
  'SAN BLAS OCZACATIPAN': [21.53, -105.29],
  'VILLA DEL CARBON': [19.7333, -99.4667],
  // Alias / variantes que aparecen escritas distinto en los archivos.
  'TLALNEPANTLA': [19.537, -99.1954],
  'TLANEPANTLA': [19.537, -99.1954],
  'IZCALLI': [19.6464, -99.18],
  'CIUDAD DE MEXICO': [19.4326, -99.1332],
  'CDMX': [19.4326, -99.1332],
  'ATLACOMULCO': [19.799, -99.875]
};

function normaliza(texto: string) {
  return (texto || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toUpperCase()
    .replace(/[.,;]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

const INDICE = new Map<string, [number, number]>(
  Object.entries(UBICACIONES).map(([clave, valor]) => [normaliza(clave), valor])
);

/**
 * Devuelve la coordenada de una UBICACION escrita a mano.
 * Primero busca coincidencia exacta y luego la clave más larga contenida
 * en el texto (así "JILOTEPEC, MEXICO CARRETERA..." cae en JILOTEPEC).
 */
export function coordDeUbicacion(ubicacion: string): [number, number] | null {
  const texto = normaliza(ubicacion);
  if (!texto) return null;
  const exacta = INDICE.get(texto);
  if (exacta) return exacta;

  let mejorClave = '';
  let mejorValor: [number, number] | null = null;
  INDICE.forEach((valor, clave) => {
    if (clave.length >= 5 && texto.includes(clave) && clave.length > mejorClave.length) {
      mejorClave = clave;
      mejorValor = valor;
    }
  });
  return mejorValor;
}
