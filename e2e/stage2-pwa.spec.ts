import { test, expect, type Page } from '@playwright/test';

// 段階2 の E2E：PWA（承認済みテスト項目 #4：オフラインで開ける、および manifest）。
// 本番ビルドを vite preview で配信しているので、Service Worker が登録される。

function rowOf(page: Page, title: string) {
  return page.getByTestId('item-row').filter({ hasText: title });
}

async function addItem(page: Page, title: string): Promise<void> {
  await page.getByTestId('entry-title').fill(title);
  await page.getByTestId('entry-add').click();
  await expect(rowOf(page, title)).toHaveCount(1);
}

test('#4 一度開いて Service Worker が有効になったあとは、通信を切って再読み込みしても一覧が開けて登録できる', async ({ page, context }, testInfo) => {
  test.skip(testInfo.project.name !== 'pc-chromium', 'Playwright の WebKit では Service Worker のオフライン確認ができないため、PC（Chromium）だけで確かめる');

  await page.goto('./');
  const scope = await page.evaluate(async () => {
    const timeout = new Promise<never>((_, reject) =>
      setTimeout(() => reject(new Error('Service Worker が 10 秒たっても有効になりませんでした')), 10_000),
    );
    const reg = await Promise.race([navigator.serviceWorker.ready, timeout]);
    return reg.scope;
  });
  // 範囲は自アプリのパスだけ（同じオリジンの他アプリに影響しない）
  expect(scope).toBe('http://localhost:4173/yaruzo-list/');
  if (!(await page.evaluate(() => navigator.serviceWorker.controller !== null))) {
    await page.reload();
  }
  await expect.poll(() => page.evaluate(() => navigator.serviceWorker.controller !== null)).toBe(true);
  await addItem(page, '通信ありで登録');

  await context.setOffline(true);
  await page.reload();

  await expect(page.getByTestId('entry-title')).toBeVisible();
  await expect(rowOf(page, '通信ありで登録')).toHaveCount(1);
  await addItem(page, '通信なしで登録');
  await expect(page.getByTestId('item-row')).toHaveCount(2);
});

test('#4 #7 manifest：範囲・表示モード・アイコン・共有先（share_target）が設定され、index.html から読み込まれる', async ({ page, request }) => {
  const res = await request.get('./manifest.webmanifest');
  expect(res.ok()).toBe(true);
  const m = (await res.json()) as {
    start_url: string;
    scope: string;
    display: string;
    icons: { src: string; sizes: string; type: string }[];
    share_target: unknown;
  };

  expect(m.start_url).toBe('/yaruzo-list/');
  expect(m.scope).toBe('/yaruzo-list/');
  expect(m.display).toBe('standalone');
  const pngs = m.icons.filter((i) => i.type === 'image/png');
  expect(pngs.map((i) => i.sizes)).toEqual(expect.arrayContaining(['192x192', '512x512']));
  for (const icon of pngs) {
    const r = await request.get(new URL(icon.src, res.url()).toString());
    expect(r.ok(), icon.src).toBe(true);
    expect(r.headers()['content-type']).toContain('image/png');
  }
  expect(m.share_target).toEqual({
    action: '/yaruzo-list/',
    method: 'GET',
    params: { title: 'title', text: 'text', url: 'url' },
  });

  await page.goto('./');
  await expect(page.locator('link[rel="manifest"]')).toHaveCount(1);
  await expect(page.locator('link[rel="apple-touch-icon"]')).toHaveCount(1);
});
