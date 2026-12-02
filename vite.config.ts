/// <reference types="vitest/config" />
import { execSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vite';
import { swPlugin } from './scripts/swPlugin';

/** いまのコミットの先頭7文字（git が無い・読めないときは 'unknown'。38章）。プロジェクトのフォルダで実行し、表示をそろえるため7文字に切る */
function gitCommit(): string {
  try {
    const cwd = fileURLToPath(new URL('.', import.meta.url));
    return execSync('git rev-parse HEAD', { cwd, stdio: ['ignore', 'pipe', 'ignore'] }).toString().trim().slice(0, 7) || 'unknown';
  } catch {
    return 'unknown';
  }
}

// GitHub Pages では https://sakuichi.github.io/yaruzo-list/ で公開するため base を合わせる
export default defineConfig(({ command }) => ({
  base: '/yaruzo-list/',
  // ビルドしたときだけ、日時とコミットを埋め込む（設定画面のバージョン。38章）。開発サーバー・テストでは null
  define: {
    __APP_BUILD__: JSON.stringify(command === 'build' ? { time: new Date().toISOString(), commit: gitCommit() } : null),
  },
  // ビルド時に Service Worker（dist/sw.js）を作る（要件 N-4）
  plugins: [swPlugin()],
  build: {
    outDir: 'dist',
  },
  test: {
    environment: 'happy-dom',
    include: ['tests/**/*.test.ts'],
  },
}));
