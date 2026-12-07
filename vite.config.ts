import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

export default defineConfig({
  plugins: [react()],
  server: {
    host: '0.0.0.0',
    allowedHosts: true,
    hmr: {
      host: '2af19965-4173-5-base.preview.verdent.ai',
      protocol: 'wss',
      clientPort: 443,
    },
  },
});
