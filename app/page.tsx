import { redirect } from 'next/navigation';
import { RUTA_INICIO } from '@/lib/auth/modulos';

/** El proxy ya redirige "/"; esto cubre el caso sin variables de Supabase. */
export default function Raiz() {
  redirect(RUTA_INICIO);
}
