import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import { defineConfig } from 'vite';

export default defineConfig({
  plugins: [react(), tailwindcss()],
  build: {
    rollupOptions: {
      output: {
        // Prevent tiny 0.2 KB per-icon / per-service micro-chunks that stall browser HTTP queues
        experimentalMinChunkSize: 15_000,
        manualChunks(id) {
          if (id.includes('node_modules')) {
            if (id.includes('monaco-editor')) {
              return undefined; // Keep Monaco lazy-split with Workspace / Practice routes
            }
            if (id.includes('lucide-react')) {
              return 'vendor-icons';
            }
            if (
              id.includes('/react/') ||
              id.includes('/react-dom/') ||
              id.includes('/react-router') ||
              id.includes('/@tanstack/') ||
              id.includes('/@reduxjs/') ||
              id.includes('/react-redux/') ||
              id.includes('/zod/')
            ) {
              return 'vendor-core';
            }
            return undefined;
          }
          if (id.includes('/client/src/services/') || id.includes('\\client\\src\\services\\')) {
            return 'app-services';
          }
          return undefined;
        }
      }
    }
  },
  server: {
    port: 5173,
    proxy: {
      '/api': {
        target: 'http://localhost:4000',
        changeOrigin: true
      },
      '/socket.io': {
        target: 'http://localhost:4000',
        ws: true,
        changeOrigin: true
      }
    }
  }
});
