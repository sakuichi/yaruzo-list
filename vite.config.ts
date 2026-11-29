/// <reference types="vitest/config" />
import { defineConfig } from 'vite';

// GitHub Pages では https://sakuichi.github.io/yaruzo-list/ で公開するため base を合わせる
export default defineConfig({
  base: '/yaruzo-list/',
  build: {
    outDir: 'dist',
  },
  test: {
    environment: 'happy-dom',
    include: ['tests/**/*.test.ts'],
  },
});
