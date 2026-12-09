import type {
  Camara, EventoVelocidad, Incidencia, Operador, ParametroProveedor, Seguimiento, Unidad
} from './types';
import { AREAS_ESCALAMIENTO, REPORTA_VALORES } from './types';

/* Datos de demostración deterministas. NO son datos reales. */

const NOMBRES = [
  'Ricardo Mendoza', 'Javier Cortés', 'Alberto Salgado', 'Luis Hernández', 'Carlos Peña',
  'Miguel Ángel Ruiz', 'Fernando Díaz', 'Roberto Vega', 'Alejandro Cruz', 'Gerardo Ortega',
  'Enrique Soto', 'Francisco Javier Rojas', 'Martín Carrillo', 'Oscar Villanueva', 'Ramón Beltrán',
  'Sergio Navarro', 'Pablo Gdaray', 'Héctor Valdés', 'Israel Guillermo Gutiérrez', 'Felipe de Jesús Durán',
  'Daniel Ávila', 'Emilio Herrera', 'Gustavo Medina', 'Joel Ramírez', 'Julio César Farfán',
  'Manuel Sandoval', 'Néstor Toledo', 'Raúl Pacheco', 'Salvador Espinoza', 'Tomás Arroyo'
];

const TIPOS = [
  'Percance', 'Robo consumado', 'Robo parcial', 'Cristalazo', 'Volcadura',
  'Vandalismo', 'Siniestro con costo', 'Cám. tapada', 'Parada no autorizada', 'Desvío'
];

const CORREDORES = ['Puebla–Orizaba', 'Bajío', 'Acceso Edomex', 'Norte', 'Pacífico', 'Sur'];
const REGIONES = ['Centro', 'Bajío', 'Norte', 'Pacífico', 'Sur'];
const PROVEEDORES = ['TIP', 'General', 'DINA', 'Freightliner', 'International'];
const MARCAS = ['Operbus', 'Kenworth', 'Volvo', 'Scania', 'Freightliner'];
const BASES = ['Tlalnepantla', 'Puebla', 'Querétaro', 'Monterrey', 'Guadalajara', 'Mérida'];

function fechaISO(d: Date): string {
  return d.toISOString().slice(0, 10);
}

export const demoUnidades: Unidad[] = Array.from({ length: 20 }, (_, i) => {
  const n = i + 1;
  const proveedor = PROVEEDORES[i % PROVEEDORES.length];
  const marca = MARCAS[i % MARCAS.length];
  const remolque = i % 4 === 0;
  return {
    id_eco: (remolque ? 'R-' : 'T-') + (1000 + n),
    proveedor,
    marca,
    modelo: String(2014 + (i % 11)),
    n_serie: '3PBA2W' + String(627000 + n * 13),
    n_motor: 'M' + String(400000 + n * 37),
    placas: '029YG' + String(2 + n),
    poliza: 'POL-' + String(8000 + n),
    tipo: remolque ? 'Remolque' : 'Tracto',
    estatus: i % 7 === 0 ? 'En taller' : 'Activa',
    foto: '',
    documentos: i % 3 === 0 ? 'https://ejemplo.com/documentos/' + (1000 + n) + '.pdf' : ''
  };
});

export const demoOperadores: Operador[] = NOMBRES.map((nombre, i) => {
  const incidenciasMes = (i * 7) % 9;
  const abiertas = incidenciasMes > 4 ? 2 : incidenciasMes > 1 ? 1 : 0;
  const semaforo = abiertas >= 2 ? 'rojo' : abiertas === 1 ? 'amarillo' : 'verde';
  const hoy = new Date();
  const ultima = new Date(hoy.getFullYear(), hoy.getMonth(), Math.max(1, hoy.getDate() - (i % 20)));
  return {
    id: String(200 + i).padStart(4, '0'),
    nombre,
    unidad: demoUnidades[i % demoUnidades.length].id_eco,
    semaforo,
    puntaje: semaforo === 'rojo' ? 58 + (i % 8) : semaforo === 'amarillo' ? 74 + (i % 9) : 88 + (i % 11),
    incidenciasMes,
    ultimaIncidencia: fechaISO(ultima),
    abiertas,
    material: abiertas >= 2 ? '1 vencido' : 'Al corriente',
    telefono: '55' + String(10000000 + i * 13579).slice(0, 8),
    contacto: 'Familiar ' + String.fromCharCode(65 + (i % 26)),
    parentesco: ['Esposa', 'Hermano', 'Padre', 'Madre', 'Primo'][i % 5],
    base: BASES[i % BASES.length]
  };
});

export const demoIncidencias: Incidencia[] = Array.from({ length: 150 }, (_, i) => {
  const op = demoOperadores[i % demoOperadores.length];
  const dia = new Date(2025, 11 + (i % 12), 1 + (i % 27), 1 + (i % 22));
  const tipo = TIPOS[i % TIPOS.length];
  const critica = ['Robo consumado', 'Volcadura', 'Percance'].includes(tipo);
  const escalada = i % 5 === 0;
  const area = AREAS_ESCALAMIENTO[i % AREAS_ESCALAMIENTO.length];
  const escaladaEn = escalada ? new Date(dia.getTime() + 36e5).toISOString() : undefined;
  const atendidaEn = escalada && i % 10 === 0
    ? new Date(dia.getTime() + (5 + (i % 30)) * 36e5).toISOString()
    : undefined;
  return {
    id: 'INC-' + String(i + 1).padStart(4, '0'),
    id_externo: 'EXT-' + String(i + 1).padStart(4, '0'),
    id_operador: op.id,
    operador: op.nombre,
    unidad: op.unidad,
    fecha: dia.toISOString(),
    tipo,
    corredor: CORREDORES[i % CORREDORES.length],
    region: REGIONES[i % REGIONES.length],
    lat: 19.2 + ((i * 7) % 90) / 100,
    lng: -99.1 - ((i * 11) % 120) / 100,
    estatus: critica && i % 4 === 0 ? 'abierta' : 'cerrada',
    tipo_contacto: i % 2 ? 'Llamada' : 'WhatsApp',
    contesto: i % 3 === 0 ? 'Sí' : 'No',
    quien_detecta: REPORTA_VALORES[i % REPORTA_VALORES.length],
    ubicacion: CORREDORES[i % CORREDORES.length],
    causa_raiz: critica ? 'Parada no autorizada en zona de alto riesgo' : '',
    accion_correctiva: critica ? 'Reencuadre y seguimiento telefónico' : '',
    validacion_supervisor: critica ? 'Coincide con reporte de la casa de seguridad' : '',
    area_escalamiento: escalada ? area : undefined,
    escalada_en: escaladaEn,
    atendida_en: atendidaEn,
    estatus_final: escalada ? 'Sin relevancia' : undefined
  };
});

export const demoCamaras: Camara[] = demoUnidades.map((u, i) => {
  const estado = (k: number) => {
    if ((i + k) % 7 === 0) return 'Obstruida';
    if ((i + k) % 5 === 0) return 'Parcial';
    return 'Cubierta';
  };
  const semanas = Array.from({ length: 7 }, (_, k) => estado(k));
  const porcentaje = [0, 14, 43, 50, 57, 71, 86, 100][(i * 3) % 8];
  return {
    id: 'CAM-' + String(i + 1).padStart(3, '0'),
    id_eco: u.id_eco,
    operador: demoOperadores[i % demoOperadores.length].nombre,
    semanas,
    etiquetas: semanas.map((_, k) => 'S' + (42 + k)),
    porcentaje
  };
});

const VELOCIDAD_TIPOS = [
  'Exceso 10-15 km/h', 'Exceso 15-25 km/h', 'Exceso >25 km/h', 'Aceleración brusca', 'Frenado brusco'
];

export const demoVelocidades: EventoVelocidad[] = Array.from({ length: 120 }, (_, i) => {
  const op = demoOperadores[i % demoOperadores.length];
  const dia = new Date(2025, 11, 1 + (i % 360), 5 + (i % 18));
  return {
    id: 'VEL-' + String(i + 1).padStart(4, '0'),
    id_operador: op.id,
    operador: op.nombre,
    unidad: op.unidad,
    region: op.base === 'Querétaro' ? 'Bajío'
      : op.base === 'Monterrey' ? 'Norte'
      : op.base === 'Guadalajara' ? 'Pacífico'
      : op.base === 'Mérida' ? 'Sur' : 'Centro',
    fecha: dia.toISOString(),
    tipo: VELOCIDAD_TIPOS[i % VELOCIDAD_TIPOS.length],
    velocidad_max: 95 + ((i * 13) % 60),
    lat: 19.2 + ((i * 5) % 90) / 100,
    lng: -99.1 - ((i * 9) % 120) / 100
  };
});

export const demoParametrosProveedor: ParametroProveedor[] = [
  { codigo: 'aviso_oportuno', descripcion: 'Oportunidad de aviso en críticas', formula: 'avisos en tiempo / críticas', fuente: 'Alertas proveedor', meta: 80, peso: 20, resultado: 86 },
  { codigo: 'precision', descripcion: 'Precisión de alertas', formula: 'alertas válidas / alertas', fuente: 'Alertas proveedor', meta: 90, peso: 20, resultado: 83 },
  { codigo: 'no_detectados', descripcion: 'Eventos no detectados', formula: '1 - no detectados / total', fuente: 'Bitácora interna', meta: 95, peso: 20, resultado: 91 },
  { codigo: 'calidad_reporte', descripcion: 'Calidad del reporte', formula: 'reportes completos / reportes', fuente: 'Reportes diarios', meta: 90, peso: 10, resultado: 88 },
  { codigo: 'contacto_critical', descripcion: 'Contacto al operador en críticas', formula: 'contactos / críticas', fuente: 'Seguimientos', meta: 95, peso: 10, resultado: 92 },
  { codigo: 'cobertura', descripcion: 'Cobertura de cámaras y GPS', formula: 'unidades cubiertas / unidades', fuente: 'Cámaras y GPS', meta: 90, peso: 10, resultado: 78 },
  { codigo: 'reportes_tiempo', descripcion: 'Reportes periódicos a tiempo', formula: 'reportes a tiempo / reportes', fuente: 'Reportes diarios', meta: 95, peso: 5, resultado: 94 },
  { codigo: 'recuperacion', descripcion: 'Recuperación de unidades', formula: 'recuperadas / robadas', fuente: 'Incidencias', meta: 80, peso: 5, resultado: 75 }
];

export const demoSeguimientos: Seguimiento[] = demoIncidencias
  .filter((x) => x.estatus === 'abierta')
  .slice(0, 6)
  .map((inc, i) => ({
    id: 'SEG-' + String(i + 1).padStart(4, '0'),
    id_incidencia: inc.id,
    fecha_hora: inc.fecha,
    coordinador: 'Carlos Ruiz',
    canal: i % 2 ? 'Llamada' : 'Whatsapp',
    contesto: i % 5 !== 0,
    version_operador: 'El operador reportó detención por tráfico y confirmó que la unidad está detenida en ' + inc.corredor + '.',
    paso_protocolo: '1. Contacto inicial',
    cumple: i % 4 !== 0,
    validacion: (i % 3 === 0 ? 'no_verificable' : i % 3 === 1 ? 'coincide' : 'no_coincide') as Seguimiento['validacion'],
    siguiente_paso: 'Confirmar ubicación con el proveedor y llamar al contacto de emergencia.',
    responsable: 'Carlos Ruiz',
    fecha_limite: new Date(Date.now() + (i % 5 - 2) * 86400000).toISOString(),
    creado_por: 'demo',
    creado_en: inc.fecha
  }));
