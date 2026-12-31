import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

export default defineConfig({
  plugins: [react()],
  clearScreen: false,
  server: { port: 1420, strictPort: true, watch: { ignored: ['**/src-tauri/**'] } },
  worker: { format: 'es' },
  build: {
    target: 'es2022',
    // Deux fenêtres : le livre, et la feuille volante des notes rapides.
    rollupOptions: { input: { livre: 'index.html', note: 'note.html' } },
  },
});
