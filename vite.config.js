import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

// The admin UI lives in client/. In development, /api and /uploads go to the Node server (npm run dev starts both).
const api = `http://127.0.0.1:${process.env.PORT || 4000}`;
export default defineConfig({
  root: 'client',
  plugins: [react()],
  server: { port: 5180, proxy: { '/api': api, '/uploads': api } },
  build: { outDir: 'dist', emptyOutDir: true },
});
