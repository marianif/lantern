import { defineConfig } from 'vitest/config';
import react from '@vitejs/plugin-react';
import { lanternDevBridge } from './scripts/dev-bridge.ts';

export default defineConfig({
  plugins: [react(), lanternDevBridge()],
  clearScreen: false,
  server: {
    port: 1420,
    strictPort: true,
    host: '127.0.0.1',
    watch: { ignored: ['**/src-tauri/**', '**/dist/**'] },
  },
  build: {
    target: 'es2022',
    outDir: 'dist',
    emptyOutDir: true,
    chunkSizeWarningLimit: 6000,
  },
  test: {
    environment: 'node',
    include: ['src/**/*.test.ts'],
  },
});
