import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import { loadEnv } from 'vite';
import { defineConfig } from 'vitest/config';

export default defineConfig(({ mode }) => {
  // Reads apps/web/.env.local etc. VITE_API_PROXY_TARGET = the deployed API Gateway URL.
  const env = loadEnv(mode, process.cwd(), '');
  const apiTarget = env.VITE_API_PROXY_TARGET;

  return {
    // GitHub Pages build sets PAGES_BASE=/Ouroboros/ (the repo path); everything else serves at /.
    base: process.env.PAGES_BASE ?? '/',
    plugins: [react(), tailwindcss()],
    server: {
      port: 5173,
      strictPort: true,
      // Same-origin /api in dev, like CloudFront in production (ADR-010).
      proxy: apiTarget ? { '/api': { target: apiTarget, changeOrigin: true } } : undefined,
    },
    build: { sourcemap: true },
    test: {
      environment: 'jsdom',
      setupFiles: ['./test/setup.ts'],
    },
  };
});
