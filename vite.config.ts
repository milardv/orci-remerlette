import { defineConfig } from 'vite';
export default defineConfig({ base: './', server: { port: 5188 }, preview: { port: 5189 }, build: { chunkSizeWarningLimit: 2000 } });
