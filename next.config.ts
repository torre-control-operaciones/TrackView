import type { NextConfig } from 'next';

// En GitHub Actions el repositorio real llega en GITHUB_REPOSITORY
// (por ejemplo "usuario/TrackView"). Si se compila localmente, se usa
// TrackView como respaldo.
const REPO = process.env.GITHUB_REPOSITORY?.split('/')[1] || 'TrackView';

// Los sitios de usuario/organizacion (usuario.github.io) se publican en la
// raiz del dominio y no llevan basePath. Los demas repositorios se publican
// en https://usuario.github.io/Repositorio/.
const RAIZ = /\.github\.io$/i.test(REPO);
const BASE = RAIZ ? '' : '/' + REPO;

const nextConfig: NextConfig = {
  output: 'export',
  trailingSlash: true,
  images: { unoptimized: true },
  basePath: BASE || undefined,
  assetPrefix: BASE || undefined,
  reactStrictMode: true,
};

export default nextConfig;
