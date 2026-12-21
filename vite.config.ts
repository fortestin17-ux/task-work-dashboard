import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

// Static SPA build for Cloudflare Pages. Everything under /public (legacy UI script,
// vendored i18next, _headers) is copied verbatim into dist/.
export default defineConfig({
  plugins: [react()],
  build: {
    outDir: 'dist',
    target: 'es2022',
    sourcemap: true,
  },
  server: {
    port: 5173,
    strictPort: true,
  },
});
