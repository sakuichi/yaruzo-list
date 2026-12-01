import { test, expect } from '@playwright/test';

// 23章 OGP（リンクカード）。X・LINE などに URL を貼ったときのカードの情報が、ビルドしたページに入っていること。

const SITE = 'https://sakuichi.github.io/yaruzo-list/';
const DESCRIPTION = 'すきま時間に、やりたいことをひとつ。ブラウザだけで使える、やりたいことリスト。データはあなたの端末の中だけ。';

test('#1 description・og:*・twitter:card があり、og:image・og:url は公開ページの絶対 URL', async ({ page }) => {
  await page.goto('./');
  const meta = (sel: string) => page.locator(sel).getAttribute('content');
  expect(await meta('meta[name="description"]')).toBe(DESCRIPTION);
  expect(await meta('meta[property="og:type"]')).toBe('website');
  expect(await meta('meta[property="og:site_name"]')).toBe('やるぞリスト');
  expect(await meta('meta[property="og:title"]')).toBe('やるぞリスト');
  expect(await meta('meta[property="og:description"]')).toBe(DESCRIPTION);
  expect(await meta('meta[property="og:url"]')).toBe(SITE);
  expect(await meta('meta[property="og:image"]')).toBe(`${SITE}og.png`);
  expect(await meta('meta[property="og:image:width"]')).toBe('1200');
  expect(await meta('meta[property="og:image:height"]')).toBe('630');
  expect(await meta('meta[property="og:image:alt"]')).toBe('やるぞリストのロゴと、やったことの行の見本');
  expect(await meta('meta[property="og:locale"]')).toBe('ja_JP');
  expect(await meta('meta[name="twitter:card"]')).toBe('summary_large_image');
});

test('#2 og.png が配信され、1200×630 の PNG', async ({ request }) => {
  const res = await request.get('./og.png');
  expect(res.status()).toBe(200);
  expect(res.headers()['content-type']).toContain('image/png');
  const buf = await res.body();
  expect(buf.subarray(0, 8).toString('hex')).toBe('89504e470d0a1a0a');
  // IHDR の幅・高さ
  expect(buf.readUInt32BE(16)).toBe(1200);
  expect(buf.readUInt32BE(20)).toBe(630);
});
