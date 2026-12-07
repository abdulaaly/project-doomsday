import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

export default defineConfig({
  plugins: [react()],
  build: {
    target: 'es2022',
    chunkSizeWarningLimit: 2600,
    rollupOptions: {
      output: {
        manualChunks(id) {
          if (!id.includes('node_modules')) return undefined;
          if (id.includes('@dimforge/rapier3d')) return 'rapier-wasm';
          if (id.includes('howler')) return 'audio-vendor';
          if (id.includes('three') && !id.includes('@react-three')) return 'three-vendor';
          if (id.includes('@react-three') || id.includes('postprocessing')) return 'r3f-vendor';
          return 'vendor';
        }
      }
    }
  }
});
