import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

export default defineConfig(({ mode }) => ({
  base: './',
  plugins: [react()],
  define: {
    __STUDIO__: JSON.stringify(mode === 'studio'),
  },
  build: {
    outDir: mode === 'studio' ? 'dist-studio' : 'dist',
  },
  server: {
    proxy: mode === 'studio' ? { '/api': `http://127.0.0.1:${process.env.YIKE_API_PORT ?? 8765}` } : undefined,
  },
}));
