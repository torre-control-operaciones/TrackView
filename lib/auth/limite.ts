/**
 * Límite de peticiones en memoria del proceso (ventana deslizante).
 *
 * Es un freno básico contra fuerza bruta y ráfagas: cada instancia del
 * servidor lleva su propia cuenta. Lógica pura (sin dependencias de Node), se
 * usa en proxy.ts y en /api/auth/login.
 */

export interface Limitador {
  /** true si la clave ya alcanzó el máximo dentro de la ventana. */
  excedido(clave: string): boolean;
  /** Registra un evento (intento fallido o petición) para la clave. */
  registrar(clave: string): void;
  /** Olvida la clave (p. ej. tras un inicio de sesión correcto). */
  limpiar(clave: string): void;
  /** Segundos que faltan para que la clave vuelva a tener cupo. */
  esperaSegundos(clave: string): number;
}

export function crearLimitador(maximo: number, ventanaMs: number, maxClaves = 10_000): Limitador {
  const eventos = new Map<string, number[]>();

  const vigentes = (clave: string, ahora = Date.now()) => {
    const lista = (eventos.get(clave) ?? []).filter((t) => ahora - t < ventanaMs);
    if (lista.length) eventos.set(clave, lista);
    else eventos.delete(clave);
    return lista;
  };

  return {
    excedido: (clave) => vigentes(clave).length >= maximo,
    registrar(clave) {
      const ahora = Date.now();
      const lista = vigentes(clave, ahora);
      lista.push(ahora);
      eventos.set(clave, lista);
      if (eventos.size > maxClaves) {
        // Purga las claves vencidas y, si no basta, las más antiguas.
        for (const k of eventos.keys()) vigentes(k, ahora);
        while (eventos.size > maxClaves) eventos.delete(eventos.keys().next().value as string);
      }
    },
    limpiar: (clave) => void eventos.delete(clave),
    esperaSegundos(clave) {
      const lista = vigentes(clave);
      if (lista.length < maximo) return 0;
      return Math.max(1, Math.ceil((lista[0] + ventanaMs - Date.now()) / 1000));
    }
  };
}

/** IP del cliente según el proxy de la plataforma (Vercel) o "local". */
export function ipCliente(cabeceras: Headers): string {
  return (
    cabeceras.get('x-real-ip')?.trim() ||
    cabeceras.get('x-forwarded-for')?.split(',')[0]?.trim() ||
    'local'
  );
}
