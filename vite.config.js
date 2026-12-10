import { defineConfig } from 'vite';
import { resolve } from 'node:path';

// Two routes of the same site: the TV page (index.html) and the phone remote (remote.html).
export default defineConfig({
  base: './',
  build: {
    target: 'es2022',
    chunkSizeWarningLimit: 900,
    rollupOptions: { input: { tv: resolve(import.meta.dirname, 'index.html'), remote: resolve(import.meta.dirname, 'remote.html') } }
  },
  worker: { format: 'iife' }
});
