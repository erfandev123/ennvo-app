import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import fs from 'fs';
import path from 'path';
import {defineConfig} from 'vite';

export default defineConfig(() => {
  return {
    plugins: [
      react(),
      tailwindcss(),
      // Copies src/assets into dist/ so root-relative URLs like
      // "/src/assets/images/..." (e.g. generate_image output) still resolve
      // in production builds. Do not remove.
      {
        name: 'copy-unbundled-src-assets',
        apply: 'build',
        closeBundle(error?: Error): void {
          if (error) {
            return;
          }
          const distDir = path.resolve(__dirname, 'dist');
          const srcAssets = path.resolve(__dirname, 'src/assets');
          const distAssets = path.resolve(distDir, 'src/assets');
          if (fs.existsSync(distDir) && fs.existsSync(srcAssets)) {
            fs.cpSync(srcAssets, distAssets, {recursive: true, force: true});
          }
        },
      },
    ],
    resolve: {
      alias: {
        '@': path.resolve(__dirname, '.'),
      },
    },
    build: {
      target: 'es2020',
      sourcemap: false,
      reportCompressedSize: false,
      cssCodeSplit: true,
      assetsInlineLimit: 2048,
      chunkSizeWarningLimit: 1400,
      modulePreload: {polyfill: false},
      rollupOptions: {
        output: {
          manualChunks(id) {
            if (!id.includes('node_modules')) return undefined;
            const normId = id.split('\\').join('/');
            if (normId.includes('/node_modules/firebase/') || normId.includes('/node_modules/@firebase/')) {
              if (normId.includes('/firebase/database/') || normId.includes('/@firebase/database/')) return 'firebase-rtdb';
              if (normId.includes('/firebase/storage/') || normId.includes('/@firebase/storage/')) return 'firebase-storage';
              return 'firebase-vendor';
            }
            if (
              normId.includes('/node_modules/react-dom/') ||
              normId.includes('/node_modules/react/') ||
              normId.includes('/node_modules/scheduler/') ||
              normId.includes('/node_modules/use-sync-external-store/')
            ) {
              return 'react-vendor';
            }
            if (
              normId.includes('/node_modules/motion/') ||
              normId.includes('/node_modules/framer-motion/') ||
              normId.includes('/node_modules/motion-dom/') ||
              normId.includes('/node_modules/motion-utils/')
            ) {
              return 'motion-vendor';
            }
            if (normId.includes('/node_modules/lucide-react/')) return 'icons-vendor';
            return undefined;
          },
          chunkFileNames: 'assets/[name]-[hash].js',
          entryFileNames: 'assets/[name]-[hash].js',
          assetFileNames: 'assets/[name]-[hash][extname]',
        },
      },
    },
    server: {
      // HMR is disabled in AI Studio via DISABLE_HMR env var.
      // Do not modify—file watching is disabled to prevent flickering during agent edits.
      hmr: process.env.DISABLE_HMR !== 'true',
      // Disable file watching when DISABLE_HMR is true to save CPU during agent edits.
      watch: process.env.DISABLE_HMR === 'true' ? null : {},
    },
  };
});
