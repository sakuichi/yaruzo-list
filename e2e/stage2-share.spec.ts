import { test, expect, type Page } from '@playwright/test';

// 段階2 の E2E：共有で開く（承認済みテスト項目 #7）と、📋 ボタンでの貼り付け（#8）。
// 各テストは新しいブラウザコンテキストで、localStorage は空から始まる。

function shareUrl(params: Record<string, string>): string {
  return './?' + new URLSearchParams(params).toString();
}

test.describe('#7 共有の引数（?title=&text=&url=）で開く', () => {
  test('#7 入力欄のタイトルと「＋詳細」の URL に入り、アドレスから引数が消える', async ({ page }) => {
    await page.goto(shareUrl({ title: '記事', text: 'https://example.com/a' }));

    await expect(page.getByTestId('entry-title')).toBeVisible();
    await expect(page.getByTestId('entry-title')).toHaveValue('記事');
    await expect(page.getByTestId('entry-url')).toBeVisible();
    await expect(page.getByTestId('entry-url')).toHaveValue('https://example.com/a');
    await expect(page.getByTestId('entry-more')).toHaveAttribute('aria-expanded', 'true');
    // 入れるだけで、登録はしない
    await expect(page.getByTestId('item-row')).toHaveCount(0);

    await expect.poll(() => page.evaluate(() => location.search)).toBe('');
    expect(await page.evaluate(() => location.pathname)).toBe('/yaruzo-list/');
  });

  test('#7 入力欄を閉じた設定（dockOpen=false）で保存されていても、共有で開いたら入力欄が開く', async ({ page }) => {
    await page.addInitScript(() => {
      localStorage.setItem(
        'yaruzo-list:data',
        JSON.stringify({
          version: 1,
          items: [],
          logs: [],
          prefs: { area: 'all', sizeFilter: 'all', sort: 'size', lastArea: 'private', lastSize: 'short', dockOpen: false },
        }),
      );
    });
    // 前提：引数なしで開くと入力欄は閉じている
    await page.goto('./');
    await expect(page.getByTestId('dock-open')).toBeVisible();
    await expect(page.getByTestId('entry-title')).toBeHidden();

    await page.goto(shareUrl({ title: '記事', text: 'https://example.com/a' }));

    await expect(page.getByTestId('entry-title')).toBeVisible();
    await expect(page.getByTestId('entry-title')).toHaveValue('記事');
    await expect(page.getByTestId('entry-url')).toBeVisible();
    await expect(page.getByTestId('entry-url')).toHaveValue('https://example.com/a');
    await expect.poll(() => page.evaluate(() => location.search)).toBe('');
  });
});

// ---- #8 📋 ボタン ----

const PASTE_FAILED = '貼り付けできませんでした。タイトル欄を長押しして「ペースト」を選んでください';

test.describe('#8 📋 ボタン（PC の通常状態）', () => {
  test.beforeEach(({}, testInfo) => {
    test.skip(testInfo.project.name !== 'pc-chromium', 'マウスで操作する PC（pointer: fine）で確かめる');
  });

  test('#8 指で操作する端末でなければ 📋 は表示しない', async ({ page }) => {
    await page.goto('./');
    await expect(page.getByTestId('entry-title')).toBeVisible();
    expect(await page.evaluate(() => matchMedia('(pointer: coarse)').matches)).toBe(false); // 前提

    await expect(page.getByTestId('entry-paste')).toBeHidden();
  });
});

test.describe('#8 📋 ボタン（スマホ相当）', () => {
  test.use({ hasTouch: true, isMobile: true, viewport: { width: 390, height: 844 } });

  test.beforeEach(({}, testInfo) => {
    test.skip(testInfo.project.name !== 'pc-chromium', 'クリップボードの許可と書き込みは Chromium で行う');
  });

  async function openWithClipboard(page: Page, text: string): Promise<void> {
    await page.context().grantPermissions(['clipboard-read', 'clipboard-write']);
    await page.goto('./');
    expect(await page.evaluate(() => matchMedia('(pointer: coarse)').matches)).toBe(true); // 前提
    await page.evaluate((t) => navigator.clipboard.writeText(t), text);
  }

  test('#8 タイトル欄の中に 📋（aria-label「コピーした文字を貼り付ける」）が表示される', async ({ page }) => {
    await openWithClipboard(page, '');

    const paste = page.getByTestId('entry-paste');
    await expect(paste).toBeVisible();
    await expect(paste).toHaveAttribute('aria-label', 'コピーした文字を貼り付ける');
  });

  test('#8 「タイトル URL」をコピーしてあれば、タイトルは タイトル欄へ、URL は URL 欄へ分かれて入り、「＋詳細」が開く', async ({ page }) => {
    await openWithClipboard(page, '記事 https://example.com/p');

    await page.getByTestId('entry-paste').click();

    await expect(page.getByTestId('entry-title')).toHaveValue('記事');
    await expect(page.getByTestId('entry-url')).toBeVisible();
    await expect(page.getByTestId('entry-url')).toHaveValue('https://example.com/p');
  });

  test('#8 URL だけなら、URL 欄に入り、タイトル欄は空のまま', async ({ page }) => {
    await openWithClipboard(page, 'https://example.com/only');

    await page.getByTestId('entry-paste').click();

    await expect(page.getByTestId('entry-url')).toBeVisible();
    await expect(page.getByTestId('entry-url')).toHaveValue('https://example.com/only');
    await expect(page.getByTestId('entry-title')).toHaveValue('');
  });

  test('#8 URL が無ければ、文字をそのままタイトル欄へ入れる', async ({ page }) => {
    await openWithClipboard(page, '牛乳を買う');

    await page.getByTestId('entry-paste').click();

    await expect(page.getByTestId('entry-title')).toHaveValue('牛乳を買う');
    await expect(page.getByTestId('entry-url')).toBeHidden();
  });

  test('#8 クリップボードが空なら、トースト「コピーした文字がありません」が出る', async ({ page }) => {
    await openWithClipboard(page, '');

    await page.getByTestId('entry-paste').click();

    await expect(page.getByTestId('toast')).toContainText('コピーした文字がありません');
    await expect(page.getByTestId('entry-title')).toHaveValue('');
  });

  test('#8 読み取りが失敗した（許可されなかった）ら、長押しでのペーストを案内するトーストが出る', async ({ page }) => {
    await page.addInitScript(() => {
      Object.defineProperty(Clipboard.prototype, 'readText', {
        value: () => Promise.reject(new DOMException('Read permission denied.', 'NotAllowedError')),
        configurable: true,
      });
    });
    await page.goto('./');

    await page.getByTestId('entry-paste').click();

    await expect(page.getByTestId('toast')).toContainText(PASTE_FAILED);
    await expect(page.getByTestId('entry-title')).toHaveValue('');
  });

  test('#8 readText が無い（LAN の http など）ときも、長押しでのペーストを案内するトーストが出る', async ({ page }) => {
    await page.addInitScript(() => {
      Object.defineProperty(Clipboard.prototype, 'readText', { value: undefined, configurable: true });
    });
    await page.goto('./');

    await page.getByTestId('entry-paste').click();

    await expect(page.getByTestId('toast')).toContainText(PASTE_FAILED);
    await expect(page.getByTestId('entry-title')).toHaveValue('');
  });
});
