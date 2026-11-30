/// <reference types="vitest/config" />
import { defineConfig } from 'vite';
import { swPlugin } from './scripts/swPlugin';

// GitHub Pages では https://sakuichi.github.io/yaruzo-list/ で公開するため base を合わせる
export default defineConfig({
  base: '/yaruzo-list/',
  // ビルド時に Service Worker（dist/sw.js）を作る（要件 N-4）
  plugins: [swPlugin()],
  build: {
    outDir: 'dist',
  },
  test: {
    environment: 'happy-dom',
    include: ['tests/**/*.test.ts'],
  },
});
