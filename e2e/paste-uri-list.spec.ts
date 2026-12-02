import { test, expect } from '@playwright/test';

// 不具合（2026-12-02、iPhone）：Safari の共有シートの「コピー」で URL をコピーしてから 📋 を押すと「コピーした文字がありません」と出る。
// 原因：共有シートのコピーは URL を text/uri-list の形だけで入れ、text/plain には入れない。📋 は readText（text/plain だけ）で読んでいた。
// 直し方：navigator.clipboard.read() で text/plain と text/uri-list の両方を見る（長押しの「ペースト」と同じ考え方）。

test.use({ hasTouch: true, isMobile: true, viewport: { width: 390, height: 844 } });

test.beforeEach(({}, testInfo) => {
  test.skip(testInfo.project.name !== 'pc-chromium', 'クリップボードの差し替えは Chromium で行う');
});

/** クリップボードを差し替える：readText は text/plain だけを返し（無ければ空）、read は渡した形のアイテムを返す */
async function stubClipboard(page: import('@playwright/test').Page, data: Record<string, string>) {
  await page.addInitScript((data: Record<string, string>) => {
    const item = { types: Object.keys(data), getType: async (t: string) => new Blob([data[t] ?? ''], { type: t }) };
    Object.defineProperty(Clipboard.prototype, 'read', { configurable: true, value: async () => (Object.keys(data).length ? [item] : []) });
    Object.defineProperty(Clipboard.prototype, 'readText', { configurable: true, value: async () => data['text/plain'] ?? '' });
  }, data);
  await page.goto('./');
}

test('共有シートの「コピー」（text/uri-list だけ）でも、📋 で URL 欄に入る', async ({ page }) => {
  await stubClipboard(page, { 'text/uri-list': 'https://anond.hatelabo.jp/20261128192419' });
  await page.getByTestId('entry-paste').click();
  await expect(page.getByTestId('entry-url')).toBeVisible();
  await expect(page.getByTestId('entry-url')).toHaveValue('https://anond.hatelabo.jp/20261128192419');
  await expect(page.getByTestId('entry-title')).toHaveValue('');
  await expect(page.getByTestId('toast')).toHaveCount(0);
});

test('text/uri-list のコメント行（# で始まる）と空行は飛ばし、最初の URL を使う', async ({ page }) => {
  await stubClipboard(page, { 'text/uri-list': '# コメント\r\n\r\nhttps://example.com/a\r\nhttps://example.com/b' });
  await page.getByTestId('entry-paste').click();
  await expect(page.getByTestId('entry-url')).toHaveValue('https://example.com/a');
});

test('text/plain があれば、そちらを使う（タイトルと URL に分かれる）', async ({ page }) => {
  await stubClipboard(page, { 'text/plain': '記事 https://example.com/p', 'text/uri-list': 'https://example.com/other' });
  await page.getByTestId('entry-paste').click();
  await expect(page.getByTestId('entry-title')).toHaveValue('記事');
  await expect(page.getByTestId('entry-url')).toHaveValue('https://example.com/p');
});

test('read が使えない・失敗するときは、今までどおり readText で読む', async ({ page }) => {
  await page.addInitScript(() => {
    Object.defineProperty(Clipboard.prototype, 'read', { configurable: true, value: () => Promise.reject(new DOMException('no', 'NotAllowedError')) });
    Object.defineProperty(Clipboard.prototype, 'readText', { configurable: true, value: async () => '牛乳を買う' });
  });
  await page.goto('./');
  await page.getByTestId('entry-paste').click();
  await expect(page.getByTestId('entry-title')).toHaveValue('牛乳を買う');
});
