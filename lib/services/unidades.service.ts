import 'server-only';

import { randomUUID } from 'node:crypto';
import { BUCKET_DOCUMENTOS, BUCKET_FOTOS, urlFirmadaFlota } from '@/lib/supabase/flota';
import type { FilaUnidad, FotoGaleria } from '@/lib/types/flota';
import type { Remolque, Unidad, Viaje } from '@/lib/types/dominio';
import { claveEco, claveEmpleado } from '@/lib/utils/claves';
import { ErrorServicio, TABLAS, col, sinIndefinidos, verificar } from './base';
import { requerirContexto } from './contexto';
import { cargarIndiceFlota, conFotos, listarRemolques, listarUnidades, type FiltrosUnidades } from './flota.service';
import { aUnidad } from './mapeos';
import { CACHE, invalidarCache } from './cache';
import { registrarCambio, registrarEventoAuditoria } from './auditoria.service';
import { resumenCambios } from './auditoria-formato';
import { cargarIndiceOperadores } from './operadores.service';
import { elegirViajeActual, listarViajes } from './viajes.service';
import { categoriaEstatus, normalEstatus } from '@/lib/utils/estatus-unidad';

/**
 * Módulo "Unidades" (control de tráileres en supabaseFlotaStorage.UNIDADES):
 * KPIs, exportación CSV, alta, documentos y galería en Storage privado.
 */

// ---------------------------------------------------------------- Estatus / KPIs

export { categoriaEstatus, type CategoriaEstatus } from '@/lib/utils/estatus-unidad';

/** Estatus sugeridos al capturar. Los valores existentes en la base también se ofrecen. */
export const ESTATUS_UNIDAD = ['Activa', 'En mantenimiento', 'Fuera de servicio'] as const;

const normal = normalEstatus;

/** Pestañas del listado: catálogo unificado, solo UNIDADES o solo REMOLQUES. */
export type TipoFlota = 'todas' | 'tractos' | 'remolques';

export interface ResumenUnidades {
  total: number;
  activas: number;
  mantenimiento: number;
  fueraServicio: number;
  /** Valores distintos de "Estatus" presentes en UNIDADES (para el filtro). */
  estatusDisponibles: string[];
}

/**
 * KPIs según la pestaña. REMOLQUES no tiene columna de estatus: sus filas suman
 * al total pero no a Activas / En mantenimiento / Fuera de servicio.
 */
export async function resumenUnidades(tipo: TipoFlota = 'tractos'): Promise<ResumenUnidades> {
  await requerirContexto();
  const { unidades, remolques } = await cargarIndiceFlota();
  const conTractos = tipo !== 'remolques';
  const r = {
    total: (conTractos ? unidades.length : 0) + (tipo !== 'tractos' ? remolques.length : 0),
    activas: 0, mantenimiento: 0, fueraServicio: 0
  };
  const distintos = new Map<string, string>();
  for (const u of unidades) {
    if (u.estatus) distintos.set(normal(u.estatus), u.estatus);
    if (!conTractos) continue;
    const c = categoriaEstatus(u.estatus);
    if (c === 'activa') r.activas++;
    else if (c === 'mantenimiento') r.mantenimiento++;
    else if (c === 'fuera') r.fueraServicio++;
  }
  return { ...r, estatusDisponibles: [...distintos.values()].sort((a, b) => a.localeCompare(b, 'es')) };
}

function coincideBusqueda(x: { eco: string; clave: string; placas: string | null; proveedor: string | null }, q: string) {
  const k = claveEco(q);
  return (
    x.eco.toUpperCase().includes(q) ||
    (k !== '' && x.clave.includes(k)) ||
    (x.placas ?? '').toUpperCase().includes(q) ||
    (x.proveedor ?? '').toUpperCase().includes(q)
  );
}

/** Tractos (UNIDADES) filtrados por búsqueda (ECO, placas o proveedor) y Estatus. */
export async function buscarUnidades(f: { eco?: string; estatus?: string }): Promise<Unidad[]> {
  const lista = await listarUnidades({ estatus: f.estatus || undefined } satisfies FiltrosUnidades);
  const q = (f.eco ?? '').trim().toUpperCase();
  return q ? lista.filter((u) => coincideBusqueda(u, q)) : lista;
}

/** Remolques (REMOLQUES) filtrados por búsqueda (ECO, placas o proveedor). */
export async function buscarRemolques(f: { busqueda?: string }): Promise<Remolque[]> {
  const lista = await listarRemolques();
  const q = (f.busqueda ?? '').trim().toUpperCase();
  return q ? lista.filter((r) => coincideBusqueda(r, q)) : lista;
}

export type ElementoFlota =
  | { tipo: 'tracto'; unidad: Unidad }
  | { tipo: 'remolque'; remolque: Remolque };

/**
 * Lista de la pestaña activa. "todas" une UNIDADES + REMOLQUES ordenados por ECO.
 * El filtro de Estatus solo aplica a tractos (REMOLQUES no tiene estatus).
 */
export async function buscarFlota(f: { tipo: TipoFlota; busqueda?: string; estatus?: string }): Promise<ElementoFlota[]> {
  const [unidades, remolques] = await Promise.all([
    f.tipo === 'remolques' ? [] : buscarUnidades({ eco: f.busqueda, estatus: f.estatus }),
    f.tipo === 'tractos' || f.estatus ? [] : buscarRemolques({ busqueda: f.busqueda })
  ]);
  const lista: ElementoFlota[] = [
    ...unidades.map((unidad) => ({ tipo: 'tracto' as const, unidad })),
    ...remolques.map((remolque) => ({ tipo: 'remolque' as const, remolque }))
  ];
  if (f.tipo === 'todas') {
    const eco = (e: ElementoFlota) => (e.tipo === 'tracto' ? e.unidad.eco : e.remolque.eco);
    lista.sort((a, b) => eco(a).localeCompare(eco(b), 'es', { numeric: true }));
  }
  return lista;
}

// ---------------------------------------------------------------- Exportación

const COLUMNAS_CSV: [string, (u: Unidad) => string | null][] = [
  ['ECO', (u) => u.eco],
  ['PROVEEDOR', (u) => u.proveedor],
  ['MARCA', (u) => u.marca],
  ['MODELO', (u) => u.modelo],
  ['No. DE SERIE', (u) => u.noSerie],
  ['No. MOTOR', (u) => u.noMotor],
  ['PLACAS', (u) => u.placas],
  ['capacidad', (u) => u.capacidad],
  ['Estatus', (u) => u.estatus],
  ['POLIZA', (u) => u.poliza],
  ['T.P', (u) => u.tarjetaCirculacion],
  ['URL DOCUMENTOS', (u) => u.urlDocumentos]
];

/** Celda CSV escapada y protegida contra inyección de fórmulas en Excel. */
function celda(v: string | null): string {
  let t = v ?? '';
  if (/^[=+\-@\t\r]/.test(t)) t = `'${t}`;
  return /[",\r\n;]/.test(t) ? `"${t.replace(/"/g, '""')}"` : t;
}

export async function exportarUnidadesCsv(f: { eco?: string; estatus?: string }): Promise<{ nombre: string; csv: string }> {
  const unidades = await buscarUnidades(f);
  const lineas = [COLUMNAS_CSV.map(([h]) => celda(h)).join(',')];
  for (const u of unidades) lineas.push(COLUMNAS_CSV.map(([, g]) => celda(g(u))).join(','));
  const fecha = new Date().toISOString().slice(0, 10);
  await registrarEventoAuditoria('EXPORT', `Exportó ${unidades.length} unidades a CSV`, {
    tabla: TABLAS.unidades,
    datos: { filtros: f, filas: unidades.length }
  }).catch((e) => console.error('[unidades] auditoría de exportación:', e));
  // BOM para que Excel respete acentos.
  return { nombre: `unidades-${fecha}.csv`, csv: '﻿' + lineas.join('\r\n') + '\r\n' };
}

// ---------------------------------------------------------------- Alta / edición

export interface DatosUnidad {
  eco?: string;
  proveedor?: string | null;
  marca?: string | null;
  modelo?: string | null;
  noSerie?: string | null;
  noMotor?: string | null;
  placas?: string | null;
  capacidad?: string | null;
  estatus?: string | null;
  poliza?: string | null;
  tarjetaCirculacion?: string | null;
  /** Enlace externo al expediente (UNIDADES."URL DOCUMENTOS"). */
  urlDocumentos?: string | null;
}

/** Solo enlaces http(s); vacío = sin enlace. */
function enlaceDocumentos(v: string | null | undefined): string | null | undefined {
  if (v === undefined) return undefined;
  const t = (v ?? '').trim();
  if (!t) return null;
  let url: URL;
  try {
    url = new URL(t);
  } catch {
    throw new ErrorServicio('DATOS_INVALIDOS', 'El enlace de documentos no es una URL válida (debe iniciar con https://).');
  }
  if (url.protocol !== 'https:' && url.protocol !== 'http:') {
    throw new ErrorServicio('DATOS_INVALIDOS', 'El enlace de documentos debe iniciar con https://.');
  }
  if (t.length > 2000) throw new ErrorServicio('DATOS_INVALIDOS', 'El enlace de documentos es demasiado largo.');
  return t;
}

function limpio(v: string | null | undefined): string | null | undefined {
  if (v === undefined) return undefined;
  const t = (v ?? '').trim();
  return t ? t.slice(0, 500) : null;
}

function aFilaUnidad(d: DatosUnidad): Record<string, unknown> {
  return sinIndefinidos({
    PROVEEDOR: limpio(d.proveedor),
    MARCA: limpio(d.marca),
    MODELO: limpio(d.modelo),
    'No. DE SERIE': limpio(d.noSerie),
    'No. MOTOR': limpio(d.noMotor),
    PLACAS: limpio(d.placas)?.toUpperCase() ?? limpio(d.placas),
    capacidad: limpio(d.capacidad),
    Estatus: limpio(d.estatus),
    POLIZA: limpio(d.poliza),
    'T.P': limpio(d.tarjetaCirculacion),
    'URL DOCUMENTOS': enlaceDocumentos(d.urlDocumentos)
  });
}

export async function crearUnidad(d: DatosUnidad): Promise<Unidad> {
  const ctx = await requerirContexto('editar');
  const eco = (d.eco ?? '').trim().toUpperCase();
  if (!eco || eco.length > 40) throw new ErrorServicio('DATOS_INVALIDOS', 'El ECO es obligatorio (máx. 40 caracteres).');
  if (!claveEco(eco)) throw new ErrorServicio('DATOS_INVALIDOS', `"${eco}" no es un ECO válido.`);
  if ((await cargarIndiceFlota()).unidadPorEco.has(claveEco(eco))) {
    throw new ErrorServicio('DATOS_INVALIDOS', `Ya existe una unidad con ECO ${eco}.`);
  }
  const data = verificar(
    await ctx.flota.from(TABLAS.unidades).insert({ ...aFilaUnidad(d), ECO: eco }).select('*').single(),
    `Registrar unidad ${eco}`
  );
  await registrarCambio('unidad_creada',
    [`Alta de la unidad ${eco}`, [d.marca, d.modelo].filter(Boolean).join(' '), d.placas && `placas ${String(d.placas).toUpperCase()}`].filter(Boolean).join(' · '),
    { tabla: TABLAS.unidades, registroId: eco, datos: { eco } });
  invalidarCache(CACHE.indiceFlota);
  return aUnidad(data as FilaUnidad);
}

/** Edición de datos técnicos y documentales (no cambia el ECO). */
export async function editarUnidad(eco: string, d: DatosUnidad): Promise<Unidad> {
  const ctx = await requerirContexto('editar');
  const actual = (await cargarIndiceFlota()).unidadPorEco.get(claveEco(eco));
  if (!actual) throw new ErrorServicio('NO_ENCONTRADO', `No existe la unidad ${eco}.`);
  const { eco: _ignorado, ...resto } = d;
  void _ignorado;
  // Un archivo antiguo de Storage en "URL DOCUMENTOS" se conserva si no se cambia.
  if ((resto.urlDocumentos ?? '').trim() === (actual.urlDocumentos ?? '').trim()) resto.urlDocumentos = undefined;
  const fila = aFilaUnidad(resto);
  const previa = (await ctx.flota.from(TABLAS.unidades).select('*').eq('id', actual.id).maybeSingle()).data as Record<string, unknown> | null;
  const data = verificar(
    await ctx.flota.from(TABLAS.unidades).update(fila).eq('id', actual.id).select('*').single(),
    `Actualizar unidad ${eco}`
  );
  const antes = previa ? Object.fromEntries(Object.keys(fila).map((k) => [k, previa[k]])) : null;
  const cambios = resumenCambios(antes, fila);
  await registrarCambio('unidad_editada', `Edición de la unidad ${actual.eco}${cambios ? ` — ${cambios}` : ' — sin cambios de valor'}`, {
    tabla: TABLAS.unidades, registroId: actual.eco, antes, datos: { eco: actual.eco, ...fila }
  });
  invalidarCache(CACHE.indiceFlota);
  return aUnidad(data as FilaUnidad);
}

// ---------------------------------------------------------------- Documentos

export type TipoDocumento = 'poliza' | 'tp' | 'documentos';

export const DOCUMENTOS: Record<TipoDocumento, { columna: 'POLIZA' | 'T.P' | 'URL DOCUMENTOS'; etiqueta: string }> = {
  poliza: { columna: 'POLIZA', etiqueta: 'Póliza de seguro' },
  tp: { columna: 'T.P', etiqueta: 'Tarjeta de circulación' },
  documentos: { columna: 'URL DOCUMENTOS', etiqueta: 'Expediente de documentos' }
};

export interface DocumentoUnidad {
  tipo: TipoDocumento;
  etiqueta: string;
  columna: string;
  /** Valor guardado en la columna (ruta de Storage, URL o texto como el número de póliza). */
  valor: string | null;
  /** URL firmada (15 min) o URL absoluta externa; null si el valor no es un archivo accesible. */
  url: string | null;
}

/** Firma lo que parece archivo (URL o ruta con extensión/carpeta); el texto libre devuelve null. */
async function firmarDocumento(valor: string | null): Promise<string | null> {
  const pareceArchivo = !!valor && (/^https?:\/\//i.test(valor) || /[/.]/.test(valor));
  return pareceArchivo ? urlFirmadaFlota(BUCKET_DOCUMENTOS, valor) : null;
}

async function documentosDe(valores: Record<TipoDocumento, string | null>): Promise<DocumentoUnidad[]> {
  return Promise.all(
    (Object.keys(DOCUMENTOS) as TipoDocumento[]).map(async (tipo) => ({
      tipo,
      etiqueta: DOCUMENTOS[tipo].etiqueta,
      columna: DOCUMENTOS[tipo].columna,
      valor: valores[tipo],
      url: await firmarDocumento(valores[tipo])
    }))
  );
}

/** Resuelve las URLs firmadas de POLIZA, T.P y URL DOCUMENTOS. */
export async function documentosUnidad(u: Unidad): Promise<DocumentoUnidad[]> {
  return documentosDe({ poliza: u.poliza, tp: u.tarjetaCirculacion, documentos: u.urlDocumentos });
}

/** Datos que muestra (y edita) el panel lateral del listado. */
export interface DatosVistaFlota {
  proveedor: string | null;
  marca: string | null;
  modelo: string | null;
  noSerie: string | null;
  /** Solo tractos. */
  noMotor: string | null;
  placas: string | null;
  /** Solo tractos. */
  capacidad: string | null;
  /** Solo remolques (REMOLQUES.TIPO). */
  tipo: string | null;
  /** Solo tractos (REMOLQUES no tiene estatus). */
  estatus: string | null;
  /** POLIZA (tractos) o POLIZAS (remolques). */
  poliza: string | null;
  tarjetaCirculacion: string | null;
  /** Valor crudo de "URL DOCUMENTOS" (para el formulario de edición). */
  urlDocumentos: string | null;
}

export interface ViajeVista {
  codigo: string;
  origen: string | null;
  destino: string | null;
  estatus: string;
}

/** Panel lateral del listado de Unidades: datos, fotos, documentos, operador y viaje. */
export interface VistaPreviaUnidad {
  eco: string;
  tipo: 'tracto' | 'remolque';
  /** Foto principal ("URL IMAGEN") seguida de la galería, ya firmadas. */
  fotos: string[];
  datos: DatosVistaFlota;
  /** Enlace utilizable de "URL DOCUMENTOS" (externo o firmado). */
  enlaceDocumentos: string | null;
  operador: string | null;
  viaje: ViajeVista | null;
}

const aViajeVista = (v: Viaje | null): ViajeVista | null =>
  v ? { codigo: v.codigo, origen: v.origen, destino: v.destino, estatus: v.estatus } : null;

/** Viajes recientes; si la tabla aún no existe o falla, el panel sigue funcionando. */
async function viajesRecientes(f: { unidadEco?: string }): Promise<Viaje[]> {
  return listarViajes({ ...f, limite: 500 }).catch((e) => {
    console.error('[unidades] viajes de la vista previa', e);
    return [];
  });
}

export async function vistaPreviaUnidad(eco: string): Promise<VistaPreviaUnidad | null> {
  await requerirContexto();
  const base = (await cargarIndiceFlota()).unidadPorEco.get(claveEco(eco));
  if (!base) return null;
  const [u, enlaceDocumentos, viajes, ops] = await Promise.all([
    conFotos(base),
    firmarDocumento(base.urlDocumentos),
    viajesRecientes({ unidadEco: base.eco }),
    cargarIndiceOperadores().catch(() => null)
  ]);
  const viaje = elegirViajeActual(viajes);
  const noEmpleado = u.operadorNoEmpleado ?? viaje?.noEmpleado ?? null;
  const galeria = [...u.fotosGaleria].sort((a, b) => Number(!!b.principal) - Number(!!a.principal));
  const fotos = [...new Set([u.urlImagen, ...galeria.map((g) => g.url)].filter((x): x is string => !!x))];
  return {
    eco: u.eco,
    tipo: 'tracto',
    fotos,
    datos: {
      proveedor: u.proveedor, marca: u.marca, modelo: u.modelo, noSerie: u.noSerie, noMotor: u.noMotor,
      placas: u.placas, capacidad: u.capacidad, tipo: null, estatus: u.estatus, poliza: u.poliza,
      tarjetaCirculacion: u.tarjetaCirculacion, urlDocumentos: u.urlDocumentos
    },
    enlaceDocumentos,
    operador: noEmpleado ? ops?.porClave.get(claveEmpleado(noEmpleado))?.nombre ?? null : null,
    viaje: aViajeVista(viaje)
  };
}

/** Vista previa de un remolque (REMOLQUES no tiene fotos ni operador). */
export async function vistaPreviaRemolque(eco: string): Promise<VistaPreviaUnidad | null> {
  await requerirContexto();
  const r = (await cargarIndiceFlota()).remolquePorEco.get(claveEco(eco));
  if (!r) return null;
  const clave = claveEco(r.eco);
  const [enlaceDocumentos, viajes] = await Promise.all([firmarDocumento(r.urlDocumentos), viajesRecientes({})]);
  const viaje = elegirViajeActual(
    viajes.filter((v) => claveEco(v.remolque1) === clave || claveEco(v.remolque2) === clave)
  );
  return {
    eco: r.eco,
    tipo: 'remolque',
    fotos: [],
    datos: {
      proveedor: r.proveedor, marca: r.marca, modelo: r.modelo, noSerie: r.noSerie, noMotor: null,
      placas: r.placas, capacidad: null, tipo: r.tipo, estatus: null, poliza: r.polizas,
      tarjetaCirculacion: r.tarjetaCirculacion, urlDocumentos: r.urlDocumentos
    },
    enlaceDocumentos,
    operador: null,
    viaje: aViajeVista(viaje)
  };
}

// ---------------------------------------------------------------- Storage

const MB = 1024 * 1024;
const TIPOS_FOTO: Record<string, string> = { 'image/jpeg': 'jpg', 'image/png': 'png', 'image/webp': 'webp' };
const TIPOS_DOC: Record<string, string> = { 'application/pdf': 'pdf', ...TIPOS_FOTO };
/** Vercel rechaza peticiones de más de 4.5 MB antes de que lleguen a la aplicación. */
export const LIMITE_FOTO_MB = 4;
export const LIMITE_DOC_MB = 4;

/** Carpeta segura derivada del ECO (sin "/", "..", espacios ni acentos). */
function carpetaEco(u: Unidad): string {
  return (u.clave || claveEco(u.eco) || 'SIN-ECO').replace(/[^A-Z0-9]/gi, '_');
}

/** Valida el contenido real del archivo (firma de bytes), no solo el tipo declarado. */
async function validarArchivo(archivo: File, permitidos: Record<string, string>, limiteMb: number) {
  if (!archivo || typeof archivo.arrayBuffer !== 'function' || archivo.size === 0) {
    throw new ErrorServicio('DATOS_INVALIDOS', 'Selecciona un archivo.');
  }
  if (archivo.size > limiteMb * MB) {
    throw new ErrorServicio('DATOS_INVALIDOS', `El archivo supera ${limiteMb} MB.`);
  }
  const ext = permitidos[archivo.type];
  if (!ext) {
    throw new ErrorServicio('DATOS_INVALIDOS', `Formato no permitido (${Object.values(permitidos).join(', ')}).`);
  }
  const bytes = new Uint8Array(await archivo.arrayBuffer());
  const h = (i: number) => bytes[i];
  const firma =
    (ext === 'pdf' && h(0) === 0x25 && h(1) === 0x50 && h(2) === 0x44 && h(3) === 0x46) ||
    (ext === 'jpg' && h(0) === 0xff && h(1) === 0xd8 && h(2) === 0xff) ||
    (ext === 'png' && h(0) === 0x89 && h(1) === 0x50 && h(2) === 0x4e && h(3) === 0x47) ||
    (ext === 'webp' && String.fromCharCode(...bytes.slice(0, 4)) === 'RIFF' &&
      String.fromCharCode(...bytes.slice(8, 12)) === 'WEBP');
  if (!firma) throw new ErrorServicio('DATOS_INVALIDOS', 'El contenido del archivo no coincide con su formato.');
  return { ext, bytes };
}

async function unidadPorEco(eco: string): Promise<Unidad> {
  const u = (await cargarIndiceFlota()).unidadPorEco.get(claveEco(eco));
  if (!u) throw new ErrorServicio('NO_ENCONTRADO', `No existe la unidad ${eco}.`);
  return u;
}

/** Sube una foto al bucket privado y la agrega a UNIDADES.fotos_galeria. */
export async function subirFotoUnidad(eco: string, archivo: File, descripcion?: string): Promise<void> {
  const ctx = await requerirContexto('editar');
  const u = await unidadPorEco(eco);
  const { ext, bytes } = await validarArchivo(archivo, TIPOS_FOTO, LIMITE_FOTO_MB);
  const ruta = `${carpetaEco(u)}/fotos/${Date.now()}-${randomUUID()}.${ext}`;

  const subida = await ctx.flota.storage.from(BUCKET_FOTOS).upload(ruta, bytes, {
    contentType: archivo.type,
    upsert: false
  });
  if (subida.error) throw new ErrorServicio('BASE_DE_DATOS', `Subir foto: ${subida.error.message}`, { code: subida.error.statusCode });

  // Se relee la fila para no perder metadatos (subida_en) que el modelo de dominio omite.
  const fila = verificar(
    await ctx.flota.from(TABLAS.unidades).select(`${col('URL IMAGEN')},fotos_galeria`).eq('id', u.id).single(),
    `Leer galería de ${u.eco}`
  ) as Pick<FilaUnidad, 'URL IMAGEN' | 'fotos_galeria'>;
  const galeria: FotoGaleria[] = Array.isArray(fila.fotos_galeria) ? fila.fotos_galeria : [];
  const sinPrincipal = !(fila['URL IMAGEN'] ?? '').trim() && !galeria.some((g) => g.principal);
  galeria.push({
    ruta,
    descripcion: (descripcion ?? '').trim().slice(0, 200) || undefined,
    principal: sinPrincipal || undefined,
    subida_en: new Date().toISOString()
  });

  const r = await ctx.flota
    .from(TABLAS.unidades)
    .update(sinIndefinidos({ fotos_galeria: galeria, 'URL IMAGEN': sinPrincipal ? ruta : undefined }))
    .eq('id', u.id);
  if (r.error) {
    await ctx.flota.storage.from(BUCKET_FOTOS).remove([ruta]);
    throw new ErrorServicio('BASE_DE_DATOS', `Guardar galería de ${u.eco}: ${r.error.message}`, { code: r.error.code });
  }
  await registrarCambio('unidad_foto', `Nueva foto en la galería de la unidad ${u.eco}${sinPrincipal ? ' (foto principal)' : ''}`, {
    tabla: TABLAS.unidades, registroId: u.eco, datos: { eco: u.eco }
  });
  invalidarCache(CACHE.indiceFlota);
}

/** Sube un documento (PDF/imagen) y guarda su ruta en POLIZA, T.P o URL DOCUMENTOS. */
export async function subirDocumentoUnidad(eco: string, tipo: TipoDocumento, archivo: File): Promise<void> {
  const ctx = await requerirContexto('editar');
  const def = DOCUMENTOS[tipo];
  if (!def) throw new ErrorServicio('DATOS_INVALIDOS', 'Tipo de documento no válido.');
  const u = await unidadPorEco(eco);
  const { ext, bytes } = await validarArchivo(archivo, TIPOS_DOC, LIMITE_DOC_MB);
  const ruta = `${carpetaEco(u)}/${tipo}/${Date.now()}-${randomUUID()}.${ext}`;

  const subida = await ctx.flota.storage.from(BUCKET_DOCUMENTOS).upload(ruta, bytes, {
    contentType: archivo.type,
    upsert: false
  });
  if (subida.error) throw new ErrorServicio('BASE_DE_DATOS', `Subir documento: ${subida.error.message}`, { code: subida.error.statusCode });

  const r = await ctx.flota.from(TABLAS.unidades).update({ [def.columna]: ruta }).eq('id', u.id);
  if (r.error) {
    await ctx.flota.storage.from(BUCKET_DOCUMENTOS).remove([ruta]);
    throw new ErrorServicio('BASE_DE_DATOS', `Guardar ${def.etiqueta}: ${r.error.message}`, { code: r.error.code });
  }
  await registrarCambio('unidad_documento', `Carga de ${def.etiqueta} de la unidad ${u.eco}`, {
    tabla: TABLAS.unidades, registroId: u.eco, datos: { eco: u.eco, documento: tipo }
  });
  invalidarCache(CACHE.indiceFlota);
}
