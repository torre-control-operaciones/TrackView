'use client';

import { useCallback, useEffect, useMemo, useRef, useState, type ChangeEvent, type FormEvent } from 'react';
import { Icon } from './Icons';
import UnidadCombobox from './UnidadCombobox';
import { DATOS_CAMBIADOS, dataService, leerFilasCSV } from '@/lib/dataService';
import { fechaHoraRegistrada } from '@/lib/format';
import { coordDeUbicacion } from '@/lib/geo';
import { claveOperador, limpiarNombreOperador, normalizarNumeroEmpleado, vinculacionesPendientes } from '@/lib/vinculacion';
import { REPORTA_VALORES } from '@/lib/types';
import type { EstatusPrestamo, Operador, Permisos, PrestamoMaterial, Semaforo, TipoIncidencia, Unidad } from '@/lib/types';

type Orden = 'nombre' | 'incidencias' | 'abiertas' | 'puntaje';
type Modal =
  | { modo: 'operador' }
  | { modo: 'incidencia'; operador: Operador }
  | { modo: 'editar'; operador: Operador }
  | { modo: 'prestamo'; operador: Operador }
  | null;

type IncidenciaForm = {
  fecha: string;
  hora: string;
  concepto: string;
  unidad: string;
  remolque_1: string;
  remolque_2: string;
  ubicacion: string;
  coordenadas: string;
  contesto: boolean;
  quien_detecta: string;
  comentarios: string;
  error: string;
  guardando: boolean;
};

type ResultadoImportacion = {
  archivo: string;
  leidas: number;
  agregados: number;
  omitidos: number;
  invalidas: number;
  errores: number;
  vinculadas: number;
  detalle: string;
};

type EdicionForm = {
  telefono: string;
  contacto: string;
  parentesco: string;
  error: string;
  guardando: boolean;
};

type PrestamoForm = {
  fecha_prestamo: string;
  condiciones_prestamo: string;
  fecha_entrega: string;
  condiciones_entrega: string;
  estatus: EstatusPrestamo;
  comentario: string;
  error: string;
  guardando: boolean;
};

type VistaPrestamo = 'formulario' | 'inicio' | 'devolucion' | 'confirmar';

const CONDICIONES_MATERIAL = ['Buena', 'Media', 'Mala'];

/** Solo el movimiento más reciente puede ser el préstamo vigente. */
function prestamoVigente(lista: PrestamoMaterial[]): PrestamoMaterial | null {
  const ultimo = lista[0];
  return ultimo && ultimo.estatus === 'Prestamo' ? ultimo : null;
}

const CONCEPTOS = [
  'Cámara cubierta', 'Exceso de velocidad', 'Falla mecánica', 'GPS no posiciona',
  'Percance', 'Detención de autoridades', 'Robo consumado', 'Robo parcial',
  'Robo recuperado', 'Robo frustrado', 'Cristalazo', 'Vandalismo', 'Volcadura'
];

function badgeSem(s: Semaforo) {
  const tono = s === 'rojo' ? 'is-rojo' : s === 'amarillo' ? 'is-amarillo' : 'is-verde';
  return <span className={'operator-card__badge ' + tono}>● {s[0].toUpperCase() + s.slice(1)}</span>;
}

function inicialesDe(nombre: string) {
  const partes = (nombre || '').trim().split(/\s+/).filter(Boolean);
  if (partes.length === 0) return '—';
  if (partes.length === 1) return partes[0].slice(0, 2).toUpperCase();
  return (partes[0][0] + partes[1][0]).toUpperCase();
}

function ahoraLocal() {
  const d = new Date();
  const dos = (n: number) => String(n).padStart(2, '0');
  return {
    fecha: `${d.getFullYear()}-${dos(d.getMonth() + 1)}-${dos(d.getDate())}`,
    hora: `${dos(d.getHours())}:${dos(d.getMinutes())}`
  };
}

/**
 * Fecha y hora exactas de la última incidencia.
 * Las fechas del sistema se construyen en UTC, así que se leen igual para no
 * desplazar la hora que está guardada en la base de datos.
 */
function fechaHoraMX(valor: string): string {
  return fechaHoraRegistrada(valor);
}

function inicialIncidencia(): IncidenciaForm {
  const ahora = ahoraLocal();
  return {
    fecha: ahora.fecha,
    hora: ahora.hora,
    concepto: '',
    unidad: '',
    remolque_1: '',
    remolque_2: '',
    ubicacion: '',
    coordenadas: '',
    contesto: false,
    quien_detecta: '',
    comentarios: '',
    error: '',
    guardando: false
  };
}

function estatusUnidad(v: string) {
  const s = (v || '').trim().toLowerCase();
  if (s.includes('corral') || s.includes('taller')) return 'Corralón';
  if (s.startsWith('inac') || s.includes('baja')) return 'Inactiva';
  if (s.startsWith('act')) return 'Activa';
  return v || 'Sin estatus';
}

function coordenadasDe(coordenadas: string, ubicacion: string): [number, number] {
  const nums = (coordenadas.match(/-?\d+(?:\.\d+)?/g) || []).map(Number);
  const esLat = (n: number) => n >= 14 && n <= 33;
  const esLng = (n: number) => n >= -118 && n <= -86;
  if (nums.length >= 2) {
    const [a, b] = nums;
    if (esLat(a) && esLng(b)) return [a, b];
    if (esLng(a) && esLat(b)) return [b, a];
  }
  return coordDeUbicacion(ubicacion) || [0, 0];
}

function normalizarEncabezado(valor: string) {
  return valor
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '');
}

function pareceNumeroEmpleado(valor: string) {
  const v = normalizarNumeroEmpleado(valor);
  return v.length > 0 && v.length <= 24 && /^[A-Za-z0-9_-]+$/.test(v) && /\d/.test(v);
}

function buscarIndiceColumna(cabecera: string[], exactas: string[], contiene: string[]) {
  for (const e of exactas) {
    const i = cabecera.indexOf(e);
    if (i >= 0) return i;
  }
  return cabecera.findIndex((n) => n !== '' && contiene.some((c) => n.includes(c)));
}

async function leerTextoCSV(archivo: File) {
  const buf = await archivo.arrayBuffer();
  const bytes = new Uint8Array(buf);
  if (bytes.length >= 2 && bytes[0] === 0x50 && bytes[1] === 0x4B) {
    throw new Error('El archivo parece ser Excel (.xlsx). Guárdalo como CSV UTF-8 y vuelve a intentar.');
  }
  if (bytes.length >= 2 && bytes[0] === 0xFF && bytes[1] === 0xFE) {
    return new TextDecoder('utf-16le').decode(buf);
  }
  if (bytes.length >= 2 && bytes[0] === 0xFE && bytes[1] === 0xFF) {
    return new TextDecoder('utf-16be').decode(buf);
  }
  const utf8 = new TextDecoder('utf-8').decode(buf);
  if (utf8.includes('\uFFFD')) {
    try { return new TextDecoder('windows-1252').decode(buf); } catch { return utf8; }
  }
  return utf8;
}

function mensajeError(e: unknown) {
  if (e instanceof Error) return e.message;
  if (e && typeof e === 'object') {
    const obj = e as { message?: unknown; details?: unknown; hint?: unknown; code?: unknown };
    const code = typeof obj.code === 'string' ? obj.code : '';
    if (code === '23505') return 'Ese numero de empleado ya está registrado.';
    if (code === '42501') {
      return 'Supabase rechazó el guardado por permisos. Ejecuta supabase/2_proyectos/inc_07_permisos_tablas.sql y vuelve a intentar.';
    }
    const texto = [obj.message, obj.details, obj.hint]
      .filter((v): v is string => typeof v === 'string' && v.trim() !== '')
      .join(' · ');
    if (texto) return code ? `${texto} (${code})` : texto;
  }
  return 'No se pudo guardar la información.';
}

export default function BitacorasView({ onOpen, permisos }: {
  onOpen: (id: string, abrirForm?: boolean) => void;
  permisos: Permisos;
}) {
  const [rows, setRows] = useState<Operador[]>([]);
  const [unidades, setUnidades] = useState<Unidad[]>([]);
  const [remolques, setRemolques] = useState<Unidad[]>([]);
  const [q, setQ] = useState('');
  const [sem, setSem] = useState<Semaforo | 'todos'>('todos');
  const [orden, setOrden] = useState<Orden>('incidencias');
  const [modal, setModal] = useState<Modal>(null);
  const [opForm, setOpForm] = useState({ nombre: '', numero: '', error: '', guardando: false });
  const [incForm, setIncForm] = useState<IncidenciaForm>(inicialIncidencia);
  const [editForm, setEditForm] = useState<EdicionForm>({
    telefono: '', contacto: '', parentesco: '', error: '', guardando: false
  });
  const [prestamoForm, setPrestamoForm] = useState<PrestamoForm>({
    fecha_prestamo: ahoraLocal().fecha,
    condiciones_prestamo: '',
    fecha_entrega: '',
    condiciones_entrega: '',
    estatus: 'Prestamo',
    comentario: '',
    error: '',
    guardando: false
  });
  const [tipos, setTipos] = useState<TipoIncidencia[]>([]);
  const [prestamos, setPrestamos] = useState<PrestamoMaterial[]>([]);
  const [cargandoPrestamo, setCargandoPrestamo] = useState(false);
  const [vistaPrestamo, setVistaPrestamo] = useState<VistaPrestamo>('formulario');
  const [cierrePrestamo, setCierrePrestamo] = useState({
    fecha_entrega: ahoraLocal().fecha,
    condiciones_entrega: '',
    estatus: 'Entregado' as EstatusPrestamo,
    comentario: '',
    error: '',
    guardando: false
  });
  const [aviso, setAviso] = useState('');
  const avisoTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const [menuOperador, setMenuOperador] = useState(false);
  const [subiendo, setSubiendo] = useState(false);
  const [vinculando, setVinculando] = useState(false);
  const [resultadoImport, setResultadoImport] = useState<ResultadoImportacion | null>(null);
  const archivoOperadores = useRef<HTMLInputElement | null>(null);
  const menuOperadorRef = useRef<HTMLDivElement | null>(null);

  const cargar = useCallback(async (vivo: () => boolean = () => true) => {
    const [ops, uns, rems] = await Promise.all([
      dataService.getOperadores(),
      dataService.getUnidades(),
      dataService.getRemolques().catch(() => [] as Unidad[])
    ]);
    if (vivo()) {
      setRows([...ops]);
      setUnidades([...uns]);
      setRemolques([...rems]);
    }
  }, []);

  useEffect(() => {
    let vivo = true;
    void cargar(() => vivo);
    function actualizar() { void cargar(() => vivo); }
    window.addEventListener(DATOS_CAMBIADOS, actualizar);
    return () => {
      vivo = false;
      window.removeEventListener(DATOS_CAMBIADOS, actualizar);
    };
  }, [cargar]);

  useEffect(() => {
    let vivo = true;
    dataService.getTiposIncidencia()
      .then((t) => { if (vivo && t.length) setTipos(t); })
      .catch(() => { /* se usa la lista de respaldo */ });
    return () => { vivo = false; };
  }, []);

  useEffect(() => {
    if (!menuOperador) return;
    function fuera(e: MouseEvent) {
      if (menuOperadorRef.current && !menuOperadorRef.current.contains(e.target as Node)) {
        setMenuOperador(false);
      }
    }
    document.addEventListener('mousedown', fuera);
    return () => document.removeEventListener('mousedown', fuera);
  }, [menuOperador]);

  function avisar(mensaje: string, ms = 2800) {
    setAviso(mensaje);
    if (avisoTimer.current) clearTimeout(avisoTimer.current);
    avisoTimer.current = setTimeout(() => setAviso(''), ms);
  }

  const filtradas = useMemo(() => {
    const texto = q.trim().toLowerCase();
    const out = rows.filter((r) => {
      if (texto && ![r.nombre, r.id, r.unidad].some((v) => (v || '').toLowerCase().includes(texto))) return false;
      if (sem !== 'todos' && r.semaforo !== sem) return false;
      return true;
    });
    out.sort((a, b) => {
      if (orden === 'nombre') return a.nombre.localeCompare(b.nombre);
      if (orden === 'abiertas') return b.abiertas - a.abiertas;
      if (orden === 'puntaje') return a.puntaje - b.puntaje;
      return b.incidenciasMes - a.incidenciasMes;
    });
    return out;
  }, [rows, q, sem, orden]);

  const unidadesT = useMemo(() => unidades
    .filter((u) => /^T/i.test((u.id_eco || '').trim()))
    .sort((a, b) => a.id_eco.localeCompare(b.id_eco)), [unidades]);

  /** Remolques reales de la base; si la tabla no existe se usan los ECO R de Unidades. */
  const unidadesR = useMemo(() => {
    const mapa = new Map<string, Unidad>();
    remolques.forEach((u) => {
      const eco = (u.id_eco || '').trim();
      if (eco) mapa.set(eco.toUpperCase(), u);
    });
    unidades
      .filter((u) => /^R/i.test((u.id_eco || '').trim()))
      .forEach((u) => {
        const eco = (u.id_eco || '').trim();
        if (eco && !mapa.has(eco.toUpperCase())) mapa.set(eco.toUpperCase(), u);
      });
    return Array.from(mapa.values())
      .sort((a, b) => (a.id_eco || '').localeCompare(b.id_eco || ''));
  }, [remolques, unidades]);

  const activos = rows.length;
  const verdes = rows.filter((r) => r.semaforo === 'verde').length;
  const amarillos = rows.filter((r) => r.semaforo === 'amarillo').length;
  const rojo = rows.filter((r) => r.semaforo === 'rojo').length;
  const conceptos = tipos.length ? tipos.map((t) => t.descripcion) : CONCEPTOS;
  const esSisSodisa = incForm.quien_detecta === 'SIS' || incForm.quien_detecta === 'Sodisa';
  const totalAbiertas = rows.reduce((n, r) => n + (r.abiertas || 0), 0);

  function abrirOperador() {
    setOpForm({ nombre: '', numero: '', error: '', guardando: false });
    setModal({ modo: 'operador' });
  }

  function abrirIncidencia(operador: Operador) {
    setIncForm(inicialIncidencia());
    setModal({ modo: 'incidencia', operador });
  }

  function abrirEdicion(operador: Operador) {
    setEditForm({
      telefono: operador.telefono || '',
      contacto: operador.contacto || '',
      parentesco: operador.parentesco || '',
      error: '',
      guardando: false
    });
    setModal({ modo: 'editar', operador });
  }

  async function abrirPrestamo(operador: Operador) {
    setPrestamoForm({
      fecha_prestamo: ahoraLocal().fecha,
      condiciones_prestamo: '',
      fecha_entrega: '',
      condiciones_entrega: '',
      estatus: 'Prestamo',
      comentario: '',
      error: '',
      guardando: false
    });
    setCierrePrestamo({
      fecha_entrega: ahoraLocal().fecha,
      condiciones_entrega: '',
      estatus: 'Entregado',
      comentario: '',
      error: '',
      guardando: false
    });
    setPrestamos([]);
    setCargandoPrestamo(true);
    setVistaPrestamo('formulario');
    setModal({ modo: 'prestamo', operador });
    try {
      const pres = await dataService.getPrestamos(operador.id);
      setPrestamos(pres);
      setVistaPrestamo(pres.some((p) => p.estatus === 'Prestamo') ? 'inicio' : 'formulario');
    } catch (err) {
      setPrestamoForm((f) => ({ ...f, error: mensajeError(err) }));
    } finally {
      setCargandoPrestamo(false);
    }
  }

  function cerrar() {
    if (opForm.guardando || incForm.guardando || editForm.guardando || prestamoForm.guardando) return;
    setModal(null);
  }

  async function guardarEdicion(e: FormEvent) {
    e.preventDefault();
    if (modal?.modo !== 'editar') return;
    setEditForm((f) => ({ ...f, error: '', guardando: true }));
    try {
      await dataService.actualizarOperador(modal.operador.id, {
        telefono: editForm.telefono.trim(),
        contacto: editForm.contacto.trim(),
        parentesco: editForm.parentesco.trim()
      });
      await cargar();
      setModal(null);
      avisar('Datos del operador actualizados.');
    } catch (err) {
      setEditForm((f) => ({ ...f, error: mensajeError(err), guardando: false }));
    }
  }

  async function guardarPrestamo(e: FormEvent) {
    e.preventDefault();
    if (modal?.modo !== 'prestamo') return;
    if (!prestamoForm.condiciones_prestamo.trim()) {
      setPrestamoForm((f) => ({ ...f, error: 'Captura las condiciones del préstamo.' }));
      return;
    }
    setPrestamoForm((f) => ({ ...f, error: '', guardando: true }));
    try {
      await dataService.crearPrestamo({
        operador: modal.operador.nombre,
        no_empleado: modal.operador.id,
        fecha_prestamo: prestamoForm.fecha_prestamo,
        condiciones_prestamo: prestamoForm.condiciones_prestamo.trim(),
        fecha_entrega: prestamoForm.fecha_entrega,
        condiciones_entrega: prestamoForm.condiciones_entrega.trim(),
        estatus: prestamoForm.estatus,
        comentario: prestamoForm.comentario.trim()
      });
      const pres = await dataService.getPrestamos(modal.operador.id);
      setPrestamos(pres);
      setPrestamoForm((f) => ({
        ...f,
        fecha_prestamo: ahoraLocal().fecha,
        condiciones_prestamo: '',
        fecha_entrega: '',
        condiciones_entrega: '',
        estatus: 'Prestamo',
        comentario: '',
        guardando: false
      }));
      setVistaPrestamo(pres.some((p) => p.estatus === 'Prestamo') ? 'inicio' : 'formulario');
      avisar('Préstamo de material registrado.');
    } catch (err) {
      const texto = mensajeError(err);
      const permisosError = /permisos|42501/i.test(texto);
      setPrestamoForm((f) => ({
        ...f,
        guardando: false,
        error: permisosError
          ? 'Supabase rechazó el préstamo por permisos. Ejecuta supabase/2_proyectos/inc_07_permisos_tablas.sql y vuelve a intentar.'
          : texto
      }));
    }
  }

  async function registrarDevolucion(e: FormEvent) {
    e.preventDefault();
    if (modal?.modo !== 'prestamo') return;
    const vigente = prestamoVigente(prestamos);
    if (!vigente) {
      setCierrePrestamo((f) => ({ ...f, error: 'No hay un préstamo vigente para cancelar.' }));
      return;
    }
    if (!cierrePrestamo.condiciones_entrega) {
      setCierrePrestamo((f) => ({ ...f, error: 'Selecciona las condiciones de la entrega.' }));
      return;
    }
    setCierrePrestamo((f) => ({ ...f, error: '', guardando: true }));
    try {
      await dataService.crearPrestamo({
        operador: vigente.operador || modal.operador.nombre,
        no_empleado: vigente.no_empleado || modal.operador.id,
        fecha_prestamo: vigente.fecha_prestamo || ahoraLocal().fecha,
        condiciones_prestamo: vigente.condiciones_prestamo || '',
        fecha_entrega: cierrePrestamo.fecha_entrega || ahoraLocal().fecha,
        condiciones_entrega: cierrePrestamo.condiciones_entrega,
        estatus: 'Entregado',
        comentario: cierrePrestamo.comentario.trim() || 'Devolución del préstamo vigente'
      });
      const pres = await dataService.getPrestamos(modal.operador.id);
      setPrestamos(pres);
      setCierrePrestamo({
        fecha_entrega: ahoraLocal().fecha,
        condiciones_entrega: '',
        estatus: 'Entregado',
        comentario: '',
        error: '',
        guardando: false
      });
      setVistaPrestamo(prestamoVigente(pres) ? 'inicio' : 'formulario');
      avisar('Devolución registrada. El préstamo quedó como Entregado.');
    } catch (err) {
      const texto = mensajeError(err);
      setCierrePrestamo((f) => ({
        ...f,
        guardando: false,
        error: /permisos|42501/i.test(texto)
          ? 'Supabase rechazó el registro por permisos. Ejecuta supabase/2_proyectos/inc_07_permisos_tablas.sql.'
          : texto
      }));
    }
  }

  async function confirmarNuevoPrestamo(e: FormEvent) {
    e.preventDefault();
    if (modal?.modo !== 'prestamo') return;
    const vigente = prestamoVigente(prestamos);
    if (!vigente) {
      setCierrePrestamo((f) => ({ ...f, error: 'No hay un préstamo vigente que confirmar.' }));
      return;
    }
    if (!cierrePrestamo.condiciones_entrega) {
      setCierrePrestamo((f) => ({ ...f, error: 'Selecciona las condiciones de la entrega del préstamo anterior.' }));
      return;
    }
    setCierrePrestamo((f) => ({ ...f, error: '', guardando: true }));
    try {
      await dataService.crearPrestamo({
        operador: vigente.operador || modal.operador.nombre,
        no_empleado: vigente.no_empleado || modal.operador.id,
        fecha_prestamo: vigente.fecha_prestamo || ahoraLocal().fecha,
        condiciones_prestamo: vigente.condiciones_prestamo || '',
        fecha_entrega: cierrePrestamo.fecha_entrega || ahoraLocal().fecha,
        condiciones_entrega: cierrePrestamo.condiciones_entrega,
        estatus: cierrePrestamo.estatus,
        comentario: cierrePrestamo.comentario.trim() || 'Cierre por nuevo préstamo'
      });
      const pres = await dataService.getPrestamos(modal.operador.id);
      setPrestamos(pres);
      setPrestamoForm({
        fecha_prestamo: ahoraLocal().fecha,
        condiciones_prestamo: '',
        fecha_entrega: '',
        condiciones_entrega: '',
        estatus: 'Prestamo',
        comentario: '',
        error: '',
        guardando: false
      });
      setCierrePrestamo({
        fecha_entrega: ahoraLocal().fecha,
        condiciones_entrega: '',
        estatus: 'Entregado',
        comentario: '',
        error: '',
        guardando: false
      });
      setVistaPrestamo(prestamoVigente(pres) ? 'inicio' : 'formulario');
      avisar('Estatus del préstamo anterior registrado. Captura el nuevo préstamo.');
    } catch (err) {
      const texto = mensajeError(err);
      setCierrePrestamo((f) => ({
        ...f,
        guardando: false,
        error: /permisos|42501/i.test(texto)
          ? 'Supabase rechazó el registro por permisos. Ejecuta supabase/2_proyectos/inc_07_permisos_tablas.sql.'
          : texto
      }));
    }
  }

  async function guardarOperador(e: FormEvent) {
    e.preventDefault();
    const nombre = opForm.nombre.trim();
    const numero = opForm.numero.trim();
    if (!nombre || !numero) {
      setOpForm((f) => ({ ...f, error: 'Captura el nombre del operador y el numero de empleado.' }));
      return;
    }
    if (rows.some((r) => claveOperador(r.id) === claveOperador(numero))) {
      setOpForm((f) => ({ ...f, error: 'Ese numero de empleado ya está registrado.' }));
      return;
    }
    setOpForm((f) => ({ ...f, error: '', guardando: true }));
    try {
      await dataService.crearOperador({ id: numero, nombre });
      await cargar();
      setModal(null);
      avisar('Operador guardado correctamente.');
    } catch (err) {
      setOpForm((f) => ({ ...f, error: mensajeError(err), guardando: false }));
    }
  }

  async function vincularIncidenciasExistentes(mostrarAviso: boolean) {
    if (vinculando) return { vinculadas: 0, errores: 0, detalle: '' };
    setVinculando(true);
    try {
      const [ops, incs] = await Promise.all([
        dataService.getOperadores(),
        dataService.getIncidencias()
      ]);
      const pendientesVinculacion = vinculacionesPendientes(incs, ops);
      if (pendientesVinculacion.length === 0) {
        if (mostrarAviso) avisar('No hay incidencias pendientes de vincular.', 6000);
        return { vinculadas: 0, errores: 0, detalle: '' };
      }
      const resultado = await dataService.vincularIncidencias(pendientesVinculacion);
      await cargar();
      const detalle = resultado.errores
        ? resultado.primerCodigo === '42501'
          ? 'Supabase rechazó el enlace por permisos. Ejecuta supabase/2_proyectos/inc_07_permisos_tablas.sql y vuelve a intentar.'
          : resultado.primerError
        : '';
      if (mostrarAviso) {
        const partes = [`${resultado.vinculadas} incidencia(s) vinculada(s)`];
        if (resultado.errores) partes.push(`${resultado.errores} con error`);
        avisar(`Vinculación: ${partes.join(' · ')}.`, 8000);
      }
      return { vinculadas: resultado.vinculadas, errores: resultado.errores, detalle };
    } catch (err) {
      const detalle = mensajeError(err);
      if (mostrarAviso) avisar(detalle, 8000);
      return { vinculadas: 0, errores: 1, detalle };
    } finally {
      setVinculando(false);
    }
  }

  async function importarOperadores(e: ChangeEvent<HTMLInputElement>) {
    const archivo = e.target.files?.[0];
    e.target.value = '';
    if (!archivo) return;
    if (subiendo) return;
    setSubiendo(true);
    setResultadoImport(null);
    try {
      const texto = await leerTextoCSV(archivo);
      const filasCrudas = leerFilasCSV(texto)
        .map((f) => f.map((c) => String(c ?? '').trim()))
        .filter((f) => f.some((c) => c !== ''));

      if (filasCrudas.length === 0) {
        setResultadoImport({
          archivo: archivo.name, leidas: 0, agregados: 0, omitidos: 0,
          invalidas: 0, errores: 0, vinculadas: 0, detalle: 'El archivo está vacío.'
        });
        avisar('El archivo CSV está vacío.', 5000);
        return;
      }

      const idxCabecera = filasCrudas.findIndex((f) => {
        const n = f.map(normalizarEncabezado);
        return n.some((c) => c.includes('operador')) || n.some((c) => c.includes('empleado'));
      });
      const cabecera = idxCabecera >= 0 ? filasCrudas[idxCabecera] : ['OPERADOR', 'NO. EMPLEADO'];
      const datos = idxCabecera >= 0 ? filasCrudas.slice(idxCabecera + 1) : filasCrudas;
      const normCab = cabecera.map(normalizarEncabezado);

      let iOperador = buscarIndiceColumna(normCab,
        ['operador', 'nombre_operador', 'nombre_completo', 'nombre', 'conductor', 'operador_nombre'],
        ['operador', 'conductor']);
      let iEmpleado = buscarIndiceColumna(normCab,
        ['no_empleado', 'numero_empleado', 'num_empleado', 'no_de_empleado', 'numero_de_empleado', 'id_empleado', 'empleado'],
        ['empleado']);
      if (iEmpleado < 0) iEmpleado = buscarIndiceColumna(normCab, ['numero', 'id'], ['identificador']);
      if (iOperador < 0) iOperador = normCab.findIndex((_, i) => i !== iEmpleado);
      if (iOperador < 0) iOperador = 0;
      if (iEmpleado < 0) iEmpleado = iOperador === 0 ? 1 : 0;

      const existentes = new Set(rows.map((r) => claveOperador(r.id)));
      const vistos = new Set<string>();
      let agregados = 0;
      let omitidos = 0;
      let invalidas = 0;
      let errores = 0;
      let primerError = '';
      let ejemploInvalido = '';

      for (const fila of datos) {
        const celdas = [...fila];
        while (celdas.length > 0 && celdas[celdas.length - 1] === '') celdas.pop();
        if (celdas.every((c) => c === '')) continue;

        const extra = Math.max(0, celdas.length - cabecera.length);
        const celdasNombre = celdas.slice(iOperador, iOperador + 1 + extra).filter((c) => c !== '');
        let nombreRaw = celdasNombre.join(', ');
        const idxEmpleado = iEmpleado > iOperador ? iEmpleado + extra : iEmpleado;
        let numeroRaw = celdas[idxEmpleado] || '';

        if (!pareceNumeroEmpleado(numeroRaw)) {
          const candidato = celdas.find((c) => pareceNumeroEmpleado(c));
          if (candidato) numeroRaw = candidato;
        }
        if (!nombreRaw) {
          nombreRaw = celdas.filter((c) => c !== numeroRaw).join(', ');
        }
        if (pareceNumeroEmpleado(nombreRaw) && !pareceNumeroEmpleado(numeroRaw)) {
          [nombreRaw, numeroRaw] = [numeroRaw, nombreRaw];
        }

        const nombre = limpiarNombreOperador(nombreRaw);
        const numero = normalizarNumeroEmpleado(numeroRaw);

        if (!nombre || !numero) {
          invalidas += 1;
          if (!ejemploInvalido) ejemploInvalido = fila.filter(Boolean).join(' | ').slice(0, 120);
          continue;
        }

        const clave = claveOperador(numero);
        if (existentes.has(clave) || vistos.has(clave)) {
          omitidos += 1;
          continue;
        }
        vistos.add(clave);

        try {
          await dataService.crearOperador({ id: numero, nombre });
          existentes.add(clave);
          agregados += 1;
        } catch (err) {
          errores += 1;
          if (!primerError) primerError = mensajeError(err);
        }
      }

      await cargar();
      const vinculacion = await vincularIncidenciasExistentes(false);
      const detalle = [
        errores && primerError ? primerError : '',
        invalidas && ejemploInvalido ? `Ejemplo de fila no leída: ${ejemploInvalido}` : ''
      ].filter(Boolean).join(' · ');
      setResultadoImport({
        archivo: archivo.name, leidas: datos.length, agregados, omitidos, invalidas, errores,
        vinculadas: vinculacion.vinculadas, detalle
      });
      const partes = [`${agregados} agregado(s)`];
      if (omitidos) partes.push(`${omitidos} omitido(s) por ya existir`);
      if (invalidas) partes.push(`${invalidas} fila(s) sin OPERADOR o NO. EMPLEADO`);
      if (errores) partes.push(`${errores} con error al guardar`);
      if (vinculacion.vinculadas) partes.push(`${vinculacion.vinculadas} incidencia(s) vinculada(s)`);
      if (vinculacion.errores) partes.push(`${vinculacion.errores} incidencia(s) sin permiso para vincular`);
      avisar(`Importación CSV: ${partes.join(' · ')}.`, 9000);
    } catch (err) {
      const detalle = mensajeError(err);
      setResultadoImport({
        archivo: archivo.name, leidas: 0, agregados: 0, omitidos: 0,
        invalidas: 0, errores: 1, vinculadas: 0, detalle
      });
      avisar(detalle, 8000);
    } finally {
      setSubiendo(false);
    }
  }

  async function guardarIncidencia(e: FormEvent) {
    e.preventDefault();
    if (!modal || modal.modo !== 'incidencia') return;
    const operador = modal.operador;
    if (!/^\d{4}-\d{2}-\d{2}$/.test(incForm.fecha) || !/^\d{2}:\d{2}$/.test(incForm.hora)) {
      setIncForm((f) => ({ ...f, error: 'Captura una fecha y una hora válidas.' }));
      return;
    }
    if (!incForm.concepto) {
      setIncForm((f) => ({ ...f, error: 'Selecciona un concepto.' }));
      return;
    }
    if (!incForm.unidad) {
      setIncForm((f) => ({ ...f, error: 'Selecciona una unidad.' }));
      return;
    }
    setIncForm((f) => ({ ...f, error: '', guardando: true }));
    try {
      const [lat, lng] = coordenadasDe(incForm.coordenadas, incForm.ubicacion);
      await dataService.crearIncidencia({
        id_operador: operador.id,
        operador: operador.nombre || '',
        no_empleado: operador.id,
        unidad: incForm.unidad,
        remolque_1: incForm.remolque_1 || undefined,
        remolque_2: incForm.remolque_2 || undefined,
        fecha: `${incForm.fecha}T${incForm.hora}:00Z`,
        hora: incForm.hora,
        tipo: incForm.concepto,
        ubicacion: incForm.ubicacion.trim(),
        coordenadas: incForm.coordenadas.trim(),
        lat,
        lng,
        // ¿Contestó? solo aplica cuando reportan SIS o Sodisa.
        contesto: esSisSodisa ? (incForm.contesto ? 'SI' : 'NO') : undefined,
        quien_detecta: incForm.quien_detecta || undefined,
        comentarios: incForm.comentarios.trim(),
        corredor: incForm.ubicacion.trim(),
        region: 'Todas'
      });
      await cargar();
      setModal(null);
      avisar('Incidencia guardada. Dashboard · Incidencias actualizado.');
    } catch (err) {
      setIncForm((f) => ({ ...f, error: mensajeError(err), guardando: false }));
    }
  }

  const prestamoActual = prestamoVigente(prestamos);

  return (
    <>
      <div className="kpis bitacoras-kpis">
        <div className="kpi">
          <small>Operadores activos</small><b>{activos}</b>
          <small>{totalAbiertas} incidencia(s) abierta(s)</small>
        </div>
        <div className="kpi ok">
          <small>Operadores en verde</small><b>{verdes}</b>
          <small>Sin incidencias recientes</small>
        </div>
        <div className="kpi warn">
          <small>Operadores en amarillo</small><b>{amarillos}</b>
          <small>Requieren seguimiento</small>
        </div>
        <div className="kpi danger">
          <small>Operadores en rojo</small><b>{rojo}</b>
          <small>Atención inmediata</small>
        </div>
      </div>

      <div className="card bitacoras-toolbar">
        <div className="bt-toolbar-row">
          <label className="field bt-search">
            <Icon name="i-search" />
            <input placeholder="Buscar operador, ID o unidad" value={q} onChange={(e) => setQ(e.target.value)} />
          </label>
          <div className="bt-chips">
            {(['todos', 'rojo', 'amarillo', 'verde'] as const).map((s) => (
              <span key={s} className={'chip' + (sem === s ? ' on' : '')} onClick={() => setSem(s)}>
                {s === 'todos' ? 'Todos' : s[0].toUpperCase() + s.slice(1)}
              </span>
            ))}
          </div>
          <label className="field bt-order">
            <span>Orden</span>
            <select value={orden} onChange={(e) => setOrden(e.target.value as Orden)}>
              <option value="incidencias">Incidencias</option>
              <option value="abiertas">Abiertas</option>
              <option value="puntaje">Puntaje</option>
              <option value="nombre">Nombre</option>
            </select>
          </label>
          {permisos.puede_editar && (
          <div ref={menuOperadorRef} style={{ position: 'relative' }}>
            <button type="button" className="btn primary" onClick={() => setMenuOperador((v) => !v)} disabled={subiendo}>
              <Icon name="i-plus" />{subiendo ? 'Subiendo CSV…' : 'Nuevo operador'}
            </button>
            {menuOperador && (
              <div role="menu" style={{
                position: 'absolute', right: 0, top: 'calc(100% + 6px)', zIndex: 40,
                background: 'var(--panel)', border: '1px solid var(--line)', borderRadius: 12,
                boxShadow: '0 12px 30px rgba(0,0,0,.18)', minWidth: 200, padding: 6,
                display: 'grid', gap: 4
              }}>
                <button type="button" className="btn ghost" style={{ justifyContent: 'flex-start' }}
                  onClick={() => { setMenuOperador(false); abrirOperador(); }}>
                  Crear
                </button>
                <button type="button" className="btn ghost" style={{ justifyContent: 'flex-start' }}
                  onClick={() => { setMenuOperador(false); archivoOperadores.current?.click(); }}>
                  Subir CSV
                </button>
                <button type="button" className="btn ghost" style={{ justifyContent: 'flex-start' }}
                  onClick={() => { setMenuOperador(false); void vincularIncidenciasExistentes(true); }}
                  disabled={vinculando}>
                  {vinculando ? 'Vinculando…' : 'Vincular incidencias'}
                </button>
              </div>
            )}
            <input ref={archivoOperadores} type="file" accept=".csv,text/csv"
              style={{ display: 'none' }} onChange={importarOperadores} />
          </div>
          )}
        </div>
        <div className="bt-toolbar-meta">
          <span><b>{filtradas.length}</b> de <b>{rows.length}</b> operadores visibles</span>
          <span>Semáforo calculado con incidencias del mes y abiertas</span>
        </div>
      </div>

      {resultadoImport && (
        <div className="card" style={{ marginBottom: 14, padding: 12, display: 'grid', gap: 6 }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', gap: 10, flexWrap: 'wrap', alignItems: 'center' }}>
            <b style={{ fontSize: 13 }}>Importación CSV · {resultadoImport.archivo}</b>
            <button type="button" className="btn ghost" onClick={() => setResultadoImport(null)}>Cerrar</button>
          </div>
          <div style={{ display: 'flex', gap: 16, flexWrap: 'wrap', fontSize: 13 }}>
            <span>Filas leídas: <b>{resultadoImport.leidas}</b></span>
            <span style={{ color: 'var(--ok)' }}>Agregados: <b>{resultadoImport.agregados}</b></span>
            <span style={{ color: 'var(--amber)' }}>Omitidos: <b>{resultadoImport.omitidos}</b></span>
            <span style={{ color: 'var(--red)' }}>Inválidas: <b>{resultadoImport.invalidas}</b></span>
            <span style={{ color: 'var(--red)' }}>Errores: <b>{resultadoImport.errores}</b></span>
            <span style={{ color: 'var(--ok)' }}>Vinculadas: <b>{resultadoImport.vinculadas}</b></span>
          </div>
          {resultadoImport.detalle && <small style={{ color: 'var(--muted)' }}>{resultadoImport.detalle}</small>}
        </div>
      )}

      <div className="bitacoras-grid">
        {filtradas.map((r) => {
          const contacto = [
            r.telefono,
            [r.contacto, r.parentesco].filter(Boolean).join(' · '),
            r.material ? 'Material: ' + r.material : ''
          ].filter(Boolean).join(' · ');
          const nombreVisible = limpiarNombreOperador(r.nombre) || r.nombre || 'Sin nombre';
          return (
            <article key={r.id} className={'operator-card is-' + r.semaforo} role="button" tabIndex={0}
              aria-label={'Abrir ficha 360 de ' + nombreVisible}
              onClick={() => onOpen(r.id)}
              onKeyDown={(e) => {
                if (e.target !== e.currentTarget) return;
                if (e.key === 'Enter' || e.key === ' ') {
                  e.preventDefault();
                  onOpen(r.id);
                }
              }}>
              <header className="operator-card__header">
                <div className="operator-card__identity">
                  <div className="operator-card__avatar" aria-hidden="true">
                    <span>{inicialesDe(nombreVisible)}</span>
                  </div>
                  <div className="operator-card__title-group">
                    <h3 className="operator-card__name">{nombreVisible}</h3>
                    <p className="operator-card__subtitle" title="Última unidad reportada">
                      {r.unidad ? 'Última unidad: ' + r.unidad : 'Sin unidad reportada'}
                    </p>
                  </div>
                </div>
                {badgeSem(r.semaforo)}
              </header>

              <section className="operator-card__stats" aria-label="Indicadores del operador">
                <div><b>{r.incidenciasMes}</b><small>Inc. mes</small></div>
                <div><b>{r.abiertas}</b><small>Abiertas</small></div>
                <div><b>{r.puntaje}</b><small>Puntaje</small></div>
              </section>

              <section className="operator-card__contact" aria-label="Resumen actual del operador">
                <p className="operator-card__contact-line">
                  <span>ID {r.id}</span>
                  <span className="operator-card__dot">·</span>
                  <span>Última: {fechaHoraMX(r.ultimaIncidencia)}</span>
                </p>
                <p className="operator-card__contact-line">{contacto || 'Sin datos de contacto'}</p>
              </section>

              <footer className="operator-card__actions">
                {permisos.puede_editar && (
                  <>
                    <button type="button" className="operator-card__action is-alert"
                      aria-label={'Nueva incidencia para ' + nombreVisible}
                      title="Registrar incidencia"
                      onClick={(e) => { e.stopPropagation(); abrirIncidencia(r); }}>
                      <Icon name="i-alert" />
                    </button>
                    <button type="button" className="operator-card__action"
                      aria-label={'Préstamo de material para ' + nombreVisible}
                      title="Préstamo de material"
                      onClick={(e) => { e.stopPropagation(); void abrirPrestamo(r); }}>
                      <Icon name="i-wrench" />
                    </button>
                    <button type="button" className="operator-card__action"
                      aria-label={'Editar datos de ' + nombreVisible}
                      title="Editar datos del operador"
                      onClick={(e) => { e.stopPropagation(); abrirEdicion(r); }}>
                      <Icon name="i-edit" />
                    </button>
                  </>
                )}
              </footer>
            </article>
          );
        })}
      </div>
      {filtradas.length === 0 && <div className="empty">No hay operadores con estos filtros.</div>}

      {modal?.modo === 'operador' && (
        <div className="modal-overlay" onMouseDown={(e) => { if (e.target === e.currentTarget) cerrar(); }}>
          <form className="modal-card" onSubmit={guardarOperador}>
            <div className="modal-head">
              <div><h3>Nuevo operador</h3><p>Captura el nombre y el numero de empleado.</p></div>
              <button type="button" className="modal-close" aria-label="Cerrar" onClick={cerrar}>×</button>
            </div>
            <div className="modal-grid">
              <div className="modal-field">
                <label htmlFor="opNombre">Nombre del operador</label>
                <input id="opNombre" required autoFocus value={opForm.nombre}
                  onChange={(e) => setOpForm((f) => ({ ...f, nombre: e.target.value, error: '' }))} />
              </div>
              <div className="modal-field">
                <label htmlFor="opNumero">Numero de empleado</label>
                <input id="opNumero" required inputMode="numeric" value={opForm.numero}
                  onChange={(e) => setOpForm((f) => ({ ...f, numero: e.target.value, error: '' }))} />
              </div>
              {opForm.error && <div className="modal-error">{opForm.error}</div>}
            </div>
            <div className="modal-actions">
              <button type="button" className="btn ghost" onClick={cerrar} disabled={opForm.guardando}>Cancelar</button>
              <button type="submit" className="btn primary" disabled={opForm.guardando}>
                {opForm.guardando ? 'Guardando...' : 'Guardar'}
              </button>
            </div>
          </form>
        </div>
      )}

      {modal?.modo === 'editar' && (
        <div className="modal-overlay" onMouseDown={(e) => { if (e.target === e.currentTarget) cerrar(); }}>
          <form className="modal-card" onSubmit={guardarEdicion}>
            <div className="modal-head">
              <div>
                <h3>Editar operador</h3>
                <p>{limpiarNombreOperador(modal.operador.nombre) || modal.operador.nombre} · Numero de empleado {modal.operador.id}</p>
              </div>
              <button type="button" className="modal-close" aria-label="Cerrar" onClick={cerrar}>×</button>
            </div>
            <div className="modal-grid">
              <div className="modal-field">
                <label htmlFor="opTelefono">Teléfono</label>
                <input id="opTelefono" type="tel" value={editForm.telefono}
                  onChange={(e) => setEditForm((f) => ({ ...f, telefono: e.target.value, error: '' }))} />
              </div>
              <div className="modal-field">
                <label htmlFor="opContacto">Contacto de emergencia</label>
                <input id="opContacto" value={editForm.contacto}
                  onChange={(e) => setEditForm((f) => ({ ...f, contacto: e.target.value, error: '' }))} />
              </div>
              <div className="modal-field">
                <label htmlFor="opParentesco">Parentesco</label>
                <input id="opParentesco" value={editForm.parentesco}
                  onChange={(e) => setEditForm((f) => ({ ...f, parentesco: e.target.value, error: '' }))} />
              </div>
              {editForm.error && <div className="modal-error">{editForm.error}</div>}
            </div>
            <div className="modal-actions">
              <button type="button" className="btn ghost" onClick={cerrar} disabled={editForm.guardando}>Cancelar</button>
              <button type="submit" className="btn primary" disabled={editForm.guardando}>
                {editForm.guardando ? 'Guardando...' : 'Guardar'}
              </button>
            </div>
          </form>
        </div>
      )}

      {modal?.modo === 'prestamo' && (
        <div className="modal-overlay" onMouseDown={(e) => { if (e.target === e.currentTarget) cerrar(); }}>
          <form className="modal-card" onSubmit={
            vistaPrestamo === 'devolucion' ? registrarDevolucion
              : vistaPrestamo === 'confirmar' ? confirmarNuevoPrestamo
                : guardarPrestamo
          }>
            <div className="modal-head">
              <div>
                <h3>Préstamo de material</h3>
                <p>{limpiarNombreOperador(modal.operador.nombre) || modal.operador.nombre} · Numero de empleado {modal.operador.id}</p>
              </div>
              <button type="button" className="modal-close" aria-label="Cerrar" onClick={cerrar}>×</button>
            </div>

            <div className="modal-grid">
              {cargandoPrestamo ? (
                <div className="modal-field modal-full">
                  <small style={{ color: 'var(--muted)' }}>Cargando préstamos del operador…</small>
                </div>
              ) : vistaPrestamo === 'inicio' ? (
                <>
                  <div className="modal-field">
                    <label>Operador</label>
                    <input value={limpiarNombreOperador(modal.operador.nombre) || modal.operador.nombre} readOnly />
                  </div>
                  <div className="modal-field">
                    <label>No. Empleado</label>
                    <input value={modal.operador.id} readOnly />
                  </div>
                  <div className="modal-field modal-full">
                    <div style={{ background: 'var(--amber-bg)', borderRadius: 10, padding: 12, fontSize: 13 }}>
                      <b>Este operador tiene un préstamo vigente.</b>
                      <p style={{ marginTop: 6 }}>
                        Puedes <b>cancelar el préstamo vigente</b> registrando la devolución,
                        o <b>realizar un nuevo préstamo</b> confirmando antes el estatus del anterior.
                      </p>
                    </div>
                  </div>
                  {prestamoActual && (
                    <div className="modal-field modal-full">
                      <label>Detalle del préstamo vigente</label>
                      <div style={{ fontSize: 13 }}>
                        Fecha del préstamo: <b>{prestamoActual.fecha_prestamo || '—'}</b>
                        {' · '}Condiciones: <b>{prestamoActual.condiciones_prestamo || '—'}</b>
                        {' · '}Estatus: <b>{prestamoActual.estatus}</b>
                      </div>
                    </div>
                  )}
                </>
              ) : vistaPrestamo === 'devolucion' ? (
                <>
                  <div className="modal-field">
                    <label>Operador</label>
                    <input value={limpiarNombreOperador(modal.operador.nombre) || modal.operador.nombre} readOnly />
                  </div>
                  <div className="modal-field">
                    <label>No. Empleado</label>
                    <input value={modal.operador.id} readOnly />
                  </div>
                  <div className="modal-field">
                    <label htmlFor="devolucionFecha">Fecha de entrega</label>
                    <input id="devolucionFecha" type="date" value={cierrePrestamo.fecha_entrega}
                      onChange={(e) => setCierrePrestamo((f) => ({ ...f, fecha_entrega: e.target.value, error: '' }))} />
                  </div>
                  <div className="modal-field">
                    <label htmlFor="devolucionCondiciones">Condiciones de la entrega</label>
                    <select id="devolucionCondiciones" value={cierrePrestamo.condiciones_entrega}
                      onChange={(e) => setCierrePrestamo((f) => ({ ...f, condiciones_entrega: e.target.value, error: '' }))}>
                      <option value="">Selecciona una condición</option>
                      {CONDICIONES_MATERIAL.map((c) => <option key={c} value={c}>{c}</option>)}
                    </select>
                  </div>
                  <div className="modal-field">
                    <label>Estatus</label>
                    <input value="Entregado" readOnly />
                  </div>
                  <div className="modal-field modal-full">
                    <label htmlFor="devolucionComentario">Comentario</label>
                    <textarea id="devolucionComentario" rows={2} value={cierrePrestamo.comentario}
                      onChange={(e) => setCierrePrestamo((f) => ({ ...f, comentario: e.target.value, error: '' }))} />
                  </div>
                  {cierrePrestamo.error && <div className="modal-error">{cierrePrestamo.error}</div>}
                </>
              ) : vistaPrestamo === 'confirmar' ? (
                <>
                  <div className="modal-field modal-full">
                    <div style={{ background: 'var(--amber-bg)', borderRadius: 10, padding: 12, fontSize: 13 }}>
                      Antes de capturar el nuevo préstamo, confirma el estatus del préstamo anterior.
                      Si eliges <b>Reposición</b>, queda registrado con cargo al operador.
                    </div>
                  </div>
                  <div className="modal-field modal-full">
                    <label>Estatus del último préstamo</label>
                    <div style={{ display: 'flex', gap: 18, flexWrap: 'wrap', alignItems: 'center' }}>
                      <label style={{ display: 'flex', gap: 8, alignItems: 'center', fontSize: 13 }}>
                        <input type="radio" name="estatusCierre" checked={cierrePrestamo.estatus === 'Entregado'}
                          onChange={() => setCierrePrestamo((f) => ({ ...f, estatus: 'Entregado', error: '' }))} />
                        Entregado (sin cargo)
                      </label>
                      <label style={{ display: 'flex', gap: 8, alignItems: 'center', fontSize: 13 }}>
                        <input type="radio" name="estatusCierre" checked={cierrePrestamo.estatus === 'Reposicion'}
                          onChange={() => setCierrePrestamo((f) => ({ ...f, estatus: 'Reposicion', error: '' }))} />
                        Reposición (con cargo al operador)
                      </label>
                    </div>
                  </div>
                  <div className="modal-field">
                    <label htmlFor="confirmarFecha">Fecha de entrega</label>
                    <input id="confirmarFecha" type="date" value={cierrePrestamo.fecha_entrega}
                      onChange={(e) => setCierrePrestamo((f) => ({ ...f, fecha_entrega: e.target.value, error: '' }))} />
                  </div>
                  <div className="modal-field">
                    <label htmlFor="confirmarCondiciones">Condiciones de la entrega</label>
                    <select id="confirmarCondiciones" value={cierrePrestamo.condiciones_entrega}
                      onChange={(e) => setCierrePrestamo((f) => ({ ...f, condiciones_entrega: e.target.value, error: '' }))}>
                      <option value="">Selecciona una condición</option>
                      {CONDICIONES_MATERIAL.map((c) => <option key={c} value={c}>{c}</option>)}
                    </select>
                  </div>
                  <div className="modal-field modal-full">
                    <label htmlFor="confirmarComentario">Comentario</label>
                    <textarea id="confirmarComentario" rows={2} value={cierrePrestamo.comentario}
                      onChange={(e) => setCierrePrestamo((f) => ({ ...f, comentario: e.target.value, error: '' }))} />
                  </div>
                  {cierrePrestamo.error && <div className="modal-error">{cierrePrestamo.error}</div>}
                </>
              ) : (
                <>
                  <div className="modal-field">
                    <label>Operador</label>
                    <input value={limpiarNombreOperador(modal.operador.nombre) || modal.operador.nombre} readOnly />
                  </div>
                  <div className="modal-field">
                    <label>No. Empleado</label>
                    <input value={modal.operador.id} readOnly />
                  </div>
                  <div className="modal-field">
                    <label htmlFor="prestamoFecha">Fecha del préstamo</label>
                    <input id="prestamoFecha" type="date" value={prestamoForm.fecha_prestamo}
                      onChange={(e) => setPrestamoForm((f) => ({ ...f, fecha_prestamo: e.target.value, error: '' }))} />
                  </div>
                  <div className="modal-field">
                    <label htmlFor="prestamoCondiciones">Condiciones del préstamo</label>
                    <select id="prestamoCondiciones" value={prestamoForm.condiciones_prestamo}
                      onChange={(e) => setPrestamoForm((f) => ({ ...f, condiciones_prestamo: e.target.value, error: '' }))}>
                      <option value="">Selecciona una condición</option>
                      {CONDICIONES_MATERIAL.map((c) => <option key={c} value={c}>{c}</option>)}
                    </select>
                  </div>
                  <div className="modal-field">
                    <label htmlFor="prestamoEstatus">Estatus préstamo</label>
                    <select id="prestamoEstatus" value={prestamoForm.estatus}
                      onChange={(e) => setPrestamoForm((f) => ({ ...f, estatus: e.target.value as EstatusPrestamo, error: '' }))}>
                      <option value="Prestamo">Prestamo</option>
                      <option value="Entregado">Entregado</option>
                      <option value="Reposicion">Reposicion</option>
                    </select>
                  </div>
                  <div className="modal-field modal-full">
                    <label htmlFor="prestamoComentario">Comentario</label>
                    <textarea id="prestamoComentario" rows={2} value={prestamoForm.comentario}
                      onChange={(e) => setPrestamoForm((f) => ({ ...f, comentario: e.target.value, error: '' }))} />
                  </div>
                  {prestamoForm.error && <div className="modal-error">{prestamoForm.error}</div>}
                </>
              )}

              <div className="modal-field modal-full">
                <label>Seguimiento de Préstamos registrados (últimos 3 movimientos)</label>
                {prestamos.length > 0 ? (
                  <div className="tbl-wrap">
                    <table className="tbl">
                      <thead>
                        <tr>
                          <th>Operador</th><th>No. Empleado</th><th>Fecha préstamo</th>
                          <th>Condiciones del préstamo</th><th>Fecha entrega</th>
                          <th>Condiciones de la entrega</th><th>Estatus</th><th>Comentario</th>
                        </tr>
                      </thead>
                      <tbody>
                        {prestamos.slice(0, 3).map((p) => (
                          <tr key={p.id}>
                            <td>{p.operador || '—'}</td>
                            <td>{p.no_empleado || '—'}</td>
                            <td>{p.fecha_prestamo || '—'}</td>
                            <td>{p.condiciones_prestamo || '—'}</td>
                            <td>{p.fecha_entrega || '—'}</td>
                            <td>{p.condiciones_entrega || '—'}</td>
                            <td>{p.estatus || '—'}</td>
                            <td>{p.comentario || '—'}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                ) : (
                  <small style={{ color: 'var(--muted)' }}>
                    {cargandoPrestamo ? 'Cargando préstamos...' : 'Sin préstamos registrados para este operador.'}
                  </small>
                )}
              </div>
            </div>

            <div className="modal-actions">
              {vistaPrestamo === 'inicio' ? (
                <>
                  <button type="button" className="btn ghost" onClick={cerrar}>Cerrar</button>
                  <button type="button" className="btn ghost" onClick={() => setVistaPrestamo('devolucion')}>
                    Cancelar préstamo vigente
                  </button>
                  <button type="button" className="btn primary" onClick={() => setVistaPrestamo('confirmar')}>
                    Realizar nuevo préstamo
                  </button>
                </>
              ) : vistaPrestamo === 'devolucion' ? (
                <>
                  <button type="button" className="btn ghost" onClick={() => setVistaPrestamo('inicio')}
                    disabled={cierrePrestamo.guardando}>Volver</button>
                  <button type="submit" className="btn primary" disabled={cierrePrestamo.guardando}>
                    {cierrePrestamo.guardando ? 'Guardando...' : 'Registrar devolución'}
                  </button>
                </>
              ) : vistaPrestamo === 'confirmar' ? (
                <>
                  <button type="button" className="btn ghost" onClick={() => setVistaPrestamo('inicio')}
                    disabled={cierrePrestamo.guardando}>Volver</button>
                  <button type="submit" className="btn primary" disabled={cierrePrestamo.guardando}>
                    {cierrePrestamo.guardando ? 'Guardando...' : 'Confirmar y capturar nuevo préstamo'}
                  </button>
                </>
              ) : (
                <>
                  <button type="button" className="btn ghost" onClick={cerrar}
                    disabled={prestamoForm.guardando}>Cerrar</button>
                  <button type="submit" className="btn primary"
                    disabled={prestamoForm.guardando || cargandoPrestamo}>
                    {prestamoForm.guardando ? 'Guardando...' : 'Registrar préstamo'}
                  </button>
                </>
              )}
            </div>
          </form>
        </div>
      )}

      {modal?.modo === 'incidencia' && (
        <div className="modal-overlay" onMouseDown={(e) => { if (e.target === e.currentTarget) cerrar(); }}>
          <form className="modal-card" onSubmit={guardarIncidencia}>
            <div className="modal-head">
              <div>
                <h3>Nueva incidencia</h3>
                <p>{limpiarNombreOperador(modal.operador.nombre) || modal.operador.nombre} · Numero de empleado {modal.operador.id}</p>
              </div>
              <button type="button" className="modal-close" aria-label="Cerrar" onClick={cerrar}>×</button>
            </div>

            <div className="modal-grid">
              <div className="modal-field">
                <label htmlFor="incFecha">Fecha</label>
                <input id="incFecha" type="date" required value={incForm.fecha}
                  onChange={(e) => setIncForm((f) => ({ ...f, fecha: e.target.value, error: '' }))} />
              </div>
              <div className="modal-field">
                <label htmlFor="incHora">Hora</label>
                <div className="modal-inline">
                  <input id="incHora" type="time" required value={incForm.hora}
                    onChange={(e) => setIncForm((f) => ({ ...f, hora: e.target.value, error: '' }))} />
                  <button type="button" className="btn ghost" onClick={() => {
                    const ahora = ahoraLocal();
                    setIncForm((f) => ({ ...f, fecha: ahora.fecha, hora: ahora.hora, error: '' }));
                  }}>Ahora</button>
                </div>
              </div>

              <div className="modal-field modal-full">
                <label htmlFor="incConcepto">Concepto</label>
                <select id="incConcepto" required value={incForm.concepto}
                  onChange={(e) => setIncForm((f) => ({ ...f, concepto: e.target.value, error: '' }))}>
                  <option value="">Selecciona un concepto</option>
                  {conceptos.map((c) => <option key={c} value={c}>{c}</option>)}
                </select>
              </div>

              <div className="modal-full" style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit,minmax(160px,1fr))', gap: 12 }}>
                <div className="modal-field">
                  <label htmlFor="incUnidad">Unidad</label>
                  <UnidadCombobox id="incUnidad" required value={incForm.unidad}
                    unidades={unidadesT}
                    onChange={(valor) => setIncForm((f) => ({ ...f, unidad: valor, error: '' }))} />
                  <small style={{ color: 'var(--muted)' }}>Escribe para buscar; si no existe, se guarda el texto capturado.</small>
                </div>
                <div className="modal-field">
                  <label htmlFor="incRemolque1">Remolque 1</label>
                  <select id="incRemolque1" value={incForm.remolque_1}
                    onChange={(e) => setIncForm((f) => ({ ...f, remolque_1: e.target.value, error: '' }))}>
                    <option value="">Sin remolque</option>
                    {unidadesR.map((u) => (
                      <option key={u.id_eco} value={u.id_eco}>{u.id_eco} · {estatusUnidad(u.estatus)}</option>
                    ))}
                  </select>
                </div>
                <div className="modal-field">
                  <label htmlFor="incRemolque2">Remolque 2</label>
                  <select id="incRemolque2" value={incForm.remolque_2}
                    onChange={(e) => setIncForm((f) => ({ ...f, remolque_2: e.target.value, error: '' }))}>
                    <option value="">Sin remolque</option>
                    {unidadesR.map((u) => (
                      <option key={u.id_eco} value={u.id_eco}>{u.id_eco} · {estatusUnidad(u.estatus)}</option>
                    ))}
                  </select>
                </div>
              </div>
              <div className="modal-field">
                <label htmlFor="incUbicacion">Ubicación</label>
                <input id="incUbicacion" value={incForm.ubicacion}
                  onChange={(e) => setIncForm((f) => ({ ...f, ubicacion: e.target.value, error: '' }))} />
              </div>
              <div className="modal-field">
                <label htmlFor="incCoordenadas">Coordenadas</label>
                <input id="incCoordenadas" placeholder="Ej. 19.43, -99.13" value={incForm.coordenadas}
                  onChange={(e) => setIncForm((f) => ({ ...f, coordenadas: e.target.value, error: '' }))} />
              </div>
              <div className="modal-field">
                <label htmlFor="incDetecta">Quién reporta</label>
                <select id="incDetecta" value={incForm.quien_detecta}
                  onChange={(e) => {
                    const quien = e.target.value;
                    setIncForm((f) => ({
                      ...f,
                      quien_detecta: quien,
                      contesto: quien === 'SIS' || quien === 'Sodisa' ? f.contesto : false,
                      error: ''
                    }));
                  }}>
                  <option value="">Sin dato</option>
                  {REPORTA_VALORES.map((v) => <option key={v} value={v}>{v}</option>)}
                </select>
                <small style={{ color: 'var(--muted)' }}>SIS y Sodisa habilitan ¿Contestó?</small>
              </div>
              {esSisSodisa && (
                <div className="modal-field">
                  <label htmlFor="incContesto">¿Contestó?</label>
                  <label style={{ display: 'flex', gap: 8, alignItems: 'center', fontSize: 13, height: 42 }}>
                    <input id="incContesto" type="checkbox" checked={incForm.contesto}
                      onChange={(e) => setIncForm((f) => ({ ...f, contesto: e.target.checked, error: '' }))} />
                    Marcado = SI · en blanco = NO
                  </label>
                </div>
              )}

              <div className="modal-field modal-full">
                <label htmlFor="incComentarios">Comentarios</label>
                <textarea id="incComentarios" rows={3} value={incForm.comentarios}
                  onChange={(e) => setIncForm((f) => ({ ...f, comentarios: e.target.value, error: '' }))} />
              </div>

              {incForm.error && <div className="modal-error">{incForm.error}</div>}
            </div>

            <div className="modal-actions">
              <button type="button" className="btn ghost" onClick={cerrar} disabled={incForm.guardando}>Cancelar</button>
              <button type="submit" className="btn primary" disabled={incForm.guardando}>
                {incForm.guardando ? 'Guardando...' : 'Guardar'}
              </button>
            </div>
          </form>
        </div>
      )}

      {aviso && <div className="toast">{aviso}</div>}
    </>
  );
}
