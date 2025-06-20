import { defineConfig } from 'vite';

export default defineConfig({
  build: {
    manifest: true,
    rollupOptions: {
      input: {
        main: 'index.html',
        simple: 'src/simple/scene.ts',
        complex: 'src/complex/scene.ts'
      }
    }
  }
});
