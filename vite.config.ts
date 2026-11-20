import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import path from 'path';

export default defineConfig({
  plugins: [react()],
  resolve: {
    alias: {
      '@': path.resolve(__dirname, './src'),
    },
  },
  // Fix: xlsx, jspdf, and jspdf-autotable are CommonJS packages that Vite's ESM
  // bundler cannot import without pre-bundling. Without this, the app crashes at
  // runtime with "require is not defined" in production builds.
  optimizeDeps: {
    include: ['xlsx', 'jspdf', 'jspdf-autotable'],
  },
  build: {
    outDir: 'dist',
    sourcemap: false,
    commonjsOptions: {
      // Ensure CJS packages are transformed correctly during production build
      include: [/xlsx/, /jspdf/, /jspdf-autotable/, /node_modules/],
    },
    rollupOptions: {
      output: {
        manualChunks: {
          vendor: ['react', 'react-dom', 'react-router-dom'],
          charts: ['recharts'],
          supabase: ['@supabase/supabase-js'],
          reports: ['xlsx', 'jspdf', 'jspdf-autotable'],
        },
      },
    },
  },
});
