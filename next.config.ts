import type { NextConfig } from 'next';

const nextConfig: NextConfig = {
  reactStrictMode: true,
  poweredByHeader: false,
  experimental: {
    // Caché del router en el cliente: cada vista visitada (módulo, pestaña o
    // filtro) se reutiliza al instante durante 3 min; components/layout/
    // NavegacionRapida.tsx la revalida en segundo plano. Las Server Actions
    // que llaman revalidatePath (registrar/editar) la invalidan.
    staleTimes: { dynamic: 180, static: 180 },
    // Importación de OPERADORES (Bitácoras): hasta 5,000 filas por archivo.
    serverActions: { bodySizeLimit: '4mb' }
  },
  images: {
    // Fotos de unidades servidas desde Supabase Storage (URLs firmadas).
    remotePatterns: [{ protocol: 'https', hostname: '*.supabase.co' }]
  },
  async headers() {
    return [
      {
        // Cabeceras de seguridad en todas las rutas (páginas y /api/*).
        source: '/:path*',
        headers: [
          { key: 'X-Frame-Options', value: 'DENY' },
          { key: 'X-Content-Type-Options', value: 'nosniff' },
          { key: 'Referrer-Policy', value: 'strict-origin-when-cross-origin' },
          { key: 'Permissions-Policy', value: 'camera=(), microphone=(), geolocation=()' },
          // Solo HTTPS durante 2 años (el navegador lo ignora en http://localhost).
          { key: 'Strict-Transport-Security', value: 'max-age=63072000; includeSubDomains' }
        ]
      }
    ];
  }
};

export default nextConfig;
