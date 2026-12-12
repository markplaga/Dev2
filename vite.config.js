import { defineConfig } from 'vite';
import { resolve } from 'node:path';
import { pwa } from './tools/pwa-plugin.js';

// Two routes of the same site: the TV page (index.html) and the phone remote (remote.html).
export default defineConfig({
  base: './',
  plugins: [pwa()],   // installable apps and update notices: tools/pwa-plugin.js, src/pwa/
  build: {
    target: 'es2022',
    chunkSizeWarningLimit: 900,
    rollupOptions: { input: { tv: resolve(import.meta.dirname, 'index.html'), remote: resolve(import.meta.dirname, 'remote.html') } }
  },
  worker: { format: 'iife' }
});
