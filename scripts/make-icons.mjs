// アプリのアイコン（public/icons/icon.svg）から PNG を書き出す。開発時に手で実行する：node scripts/make-icons.mjs
// 手元の Playwright（開発用）を使うだけで、アプリ本体には何も入らない。
import { chromium } from '@playwright/test';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const dir = fileURLToPath(new URL('../public/icons/', import.meta.url));
const svg = readFileSync(dir + 'icon.svg', 'utf8');
const sizes = [['icon-180.png', 180], ['icon-192.png', 192], ['icon-512.png', 512]];

const browser = await chromium.launch();
try {
  for (const [name, size] of sizes) {
    const page = await browser.newPage({ viewport: { width: size, height: size } });
    await page.setContent(`<style>html,body{margin:0}svg{display:block;width:${size}px;height:${size}px}</style>${svg}`);
    await page.screenshot({ path: dir + name, omitBackground: false });
    await page.close();
    console.log('書き出し:', name);
  }
} finally {
  await browser.close();
}
