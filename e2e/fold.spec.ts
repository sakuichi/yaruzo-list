import { test, expect, type Page, type Locator } from '@playwright/test';

// 設計案 8：登録後の「＋詳細」（#1〜#3。2026-11-30 に変更：閉じるのは貼り付けなどで自動で開いたときだけ）・時間のグループの折り畳み（#4〜#6、#8、#9）。
// 各テストは新しいブラウザコンテキストで、localStorage は空から始まる。

const STORAGE_KEY = 'yaruzo-list:data';

/** 「5分」2件・「時間あり」1件の保存データを入れて読み直す（並び順は sort で指定） */
async function seedAndReload(page: Page, sort: 'size' | 'created' = 'size'): Promise<void> {
  await page.goto('./');
  await page.evaluate(
    ({ STORAGE_KEY, sort }) => {
      const item = (id: string, title: string, size: 'short' | 'long', minutesAgo: number) => ({
        id,
        title,
        tags: [],
        area: 'private',
        size,
        active: true,
        createdAt: new Date(Date.now() - minutesAgo * 60_000).toISOString(),
        when: 'any',
      });
      localStorage.setItem(
        STORAGE_KEY,
        JSON.stringify({
          version: 1,
          items: [item('a', '本を読む', 'short', 3), item('b', '散歩する', 'short', 2), item('c', '部屋を片付ける', 'long', 1)],
          logs: [],
          prefs: { area: 'all', sizeFilter: 'all', sort, lastArea: 'private', lastSize: 'short', dockOpen: true },
        }),
      );
    },
    { STORAGE_KEY, sort },
  );
  await page.reload();
  await expect(page.getByTestId('item-row')).toHaveCount(3);
}

/** そのグループの中で見えている行 */
function visibleRows(section: Locator): Locator {
  return section.getByTestId('item-row').filter({ visible: true });
}

test.describe('#1〜#3 登録後の「＋詳細」', () => {
  test('#1 自分で開いた「＋詳細」は、URL 付きで登録しても開いたまま。URL 欄は空になる', async ({ page }) => {
    await page.goto('./');
    const more = page.getByTestId('entry-more');
    await page.getByTestId('entry-title').fill('記事を読む');
    await more.click();
    await expect(more).toHaveAttribute('aria-expanded', 'true'); // 前提：開いた
    await page.getByTestId('entry-url').fill('https://example.com/a');

    await page.getByTestId('entry-add').click();

    await expect(page.getByTestId('item-row')).toHaveCount(1);
    await expect(page.getByTestId('item-row')).toContainText('記事を読む');
    await expect(more).toHaveAttribute('aria-expanded', 'true');
    await expect(more).toHaveText('－詳細');
    await expect(page.getByTestId('entry-url')).toBeVisible();
    await expect(page.getByTestId('entry-url')).toHaveValue('');
  });

  test('#2 URL を貼り付けて自動で開いた「＋詳細」も、登録したら閉じる。次に「＋詳細」を押すと URL 欄は空', async ({ page }, testInfo) => {
    test.skip(testInfo.project.name !== 'pc-chromium', '貼り付けの再現（DataTransfer の生成）は Chromium で行う');
    await page.goto('./');
    const input = page.getByTestId('entry-title');
    const more = page.getByTestId('entry-more');
    await input.focus();
    await input.evaluate((el) => {
      const dt = new DataTransfer();
      dt.setData('text/plain', '記事 https://example.com/p');
      el.dispatchEvent(new ClipboardEvent('paste', { clipboardData: dt, bubbles: true, cancelable: true }));
    });
    // 前提：貼り付けで「＋詳細」が自動で開き、URL が URL 欄に入った
    await expect(more).toHaveAttribute('aria-expanded', 'true');
    await expect(page.getByTestId('entry-url')).toHaveValue('https://example.com/p');

    await page.getByTestId('entry-add').click();

    await expect(page.getByTestId('item-row')).toHaveCount(1);
    await expect(page.getByTestId('item-row')).toContainText('記事');
    await expect(more).toHaveAttribute('aria-expanded', 'false');
    await expect(more).toHaveText('＋詳細');
    await expect(page.getByTestId('entry-url')).toBeHidden();

    await more.click();

    await expect(more).toHaveAttribute('aria-expanded', 'true');
    await expect(page.getByTestId('entry-url')).toBeVisible();
    await expect(page.getByTestId('entry-url')).toHaveValue('');
  });

  test('#3 タイトルも URL も空のまま「追加」を押したとき（登録しない）は、「＋詳細」は開いたまま', async ({ page }) => {
    await page.goto('./');
    const more = page.getByTestId('entry-more');
    await more.click();
    await expect(more).toHaveAttribute('aria-expanded', 'true'); // 前提：開いた

    await page.getByTestId('entry-add').click();

    await expect(page.getByTestId('item-row')).toHaveCount(0);
    await expect(more).toHaveAttribute('aria-expanded', 'true');
    await expect(more).toHaveText('－詳細');
    await expect(page.getByTestId('entry-url')).toBeVisible();
  });
});

test.describe('#4〜#6・#8・#9 時間のグループの折り畳み', () => {
  test('#4 見出しを押すと行が隠れ、見出しと件数は残る。もう一度押すと戻る。見出しのボタンに aria-expanded が付く', async ({ page }) => {
    await seedAndReload(page);
    const section = page.getByTestId('section-short');
    const toggle = page.getByTestId('section-toggle-short');
    await expect(toggle).toHaveAttribute('aria-expanded', 'true');
    await expect(toggle).toContainText('5分あったらやること');
    await expect(toggle).toContainText('2');
    await expect(visibleRows(section)).toHaveCount(2);

    await toggle.click();

    await expect(toggle).toHaveAttribute('aria-expanded', 'false');
    await expect(visibleRows(section)).toHaveCount(0);
    await expect(toggle).toBeVisible();
    await expect(toggle).toContainText('5分あったらやること');
    await expect(toggle).toContainText('2');

    await toggle.click();

    await expect(toggle).toHaveAttribute('aria-expanded', 'true');
    await expect(visibleRows(section)).toHaveCount(2);
    await expect(visibleRows(section).filter({ hasText: '本を読む' })).toHaveCount(1);
    await expect(visibleRows(section).filter({ hasText: '散歩する' })).toHaveCount(1);
  });

  test('#4 「時間があったらやること」の見出しもボタンで、文字と件数が中に入っている', async ({ page }) => {
    await seedAndReload(page);
    const toggle = page.getByTestId('section-toggle-long');

    await expect(toggle).toHaveAttribute('aria-expanded', 'true');
    await expect(toggle).toContainText('時間があったらやること');
    await expect(toggle).toContainText('1');
  });

  test('#5 「5分」を畳んでも「時間あり」は開いたまま（別々に畳める）', async ({ page }) => {
    await seedAndReload(page);
    const short = page.getByTestId('section-short');
    const long = page.getByTestId('section-long');
    const shortToggle = page.getByTestId('section-toggle-short');
    const longToggle = page.getByTestId('section-toggle-long');

    await shortToggle.click();

    await expect(shortToggle).toHaveAttribute('aria-expanded', 'false');
    await expect(visibleRows(short)).toHaveCount(0);
    await expect(longToggle).toHaveAttribute('aria-expanded', 'true');
    await expect(visibleRows(long)).toHaveCount(1);
    await expect(visibleRows(long)).toContainText('部屋を片付ける');

    // 両方畳んでから「5分」だけ開くと、「時間あり」は畳んだまま
    await longToggle.click();
    await expect(longToggle).toHaveAttribute('aria-expanded', 'false');
    await expect(visibleRows(long)).toHaveCount(0);

    await shortToggle.click();

    await expect(shortToggle).toHaveAttribute('aria-expanded', 'true');
    await expect(visibleRows(short)).toHaveCount(2);
    await expect(longToggle).toHaveAttribute('aria-expanded', 'false');
    await expect(visibleRows(long)).toHaveCount(0);
  });

  test('#6 畳んだ状態は再読み込みしても残る', async ({ page }) => {
    await seedAndReload(page);
    await page.getByTestId('section-toggle-short').click();
    await expect(page.getByTestId('section-toggle-short')).toHaveAttribute('aria-expanded', 'false');

    await page.reload();

    await expect(page.getByTestId('section-toggle-short')).toHaveAttribute('aria-expanded', 'false');
    await expect(visibleRows(page.getByTestId('section-short'))).toHaveCount(0);
    await expect(page.getByTestId('section-toggle-short')).toContainText('2');
    await expect(page.getByTestId('section-toggle-long')).toHaveAttribute('aria-expanded', 'true');
    await expect(visibleRows(page.getByTestId('section-long'))).toHaveCount(1);
    const saved = await page.evaluate((key) => localStorage.getItem(key), STORAGE_KEY);
    expect((JSON.parse(saved as string) as { prefs: { collapsed: unknown } }).prefs.collapsed).toEqual({ short: true, long: false });
  });

  test('#8 畳んだ「5分」に1件登録すると「5分」が開き、登録した行が見える。「時間あり」は畳んだまま', async ({ page }) => {
    await seedAndReload(page);
    await page.getByTestId('section-toggle-short').click();
    await page.getByTestId('section-toggle-long').click();
    await expect(page.getByTestId('section-toggle-short')).toHaveAttribute('aria-expanded', 'false'); // 前提
    await expect(page.getByTestId('section-toggle-long')).toHaveAttribute('aria-expanded', 'false'); // 前提

    await page.getByTestId('entry-size-short').click();
    await page.getByTestId('entry-title').fill('牛乳を買う');
    await page.getByTestId('entry-add').click();

    await expect(page.getByTestId('section-toggle-short')).toHaveAttribute('aria-expanded', 'true');
    await expect(visibleRows(page.getByTestId('section-short')).filter({ hasText: '牛乳を買う' })).toHaveCount(1);
    await expect(visibleRows(page.getByTestId('section-short'))).toHaveCount(3);
    await expect(page.getByTestId('section-toggle-long')).toHaveAttribute('aria-expanded', 'false');
    await expect(visibleRows(page.getByTestId('section-long'))).toHaveCount(0);
  });

  test('#8 畳んだ「時間あり」にまとめて登録すると「時間あり」が開き、登録した行が見える。「5分」は畳んだまま', async ({ page }) => {
    await seedAndReload(page);
    await page.getByTestId('section-toggle-short').click();
    await page.getByTestId('section-toggle-long').click();
    await expect(page.getByTestId('section-toggle-short')).toHaveAttribute('aria-expanded', 'false'); // 前提
    await expect(page.getByTestId('section-toggle-long')).toHaveAttribute('aria-expanded', 'false'); // 前提

    await page.getByTestId('entry-bulk').click();
    const sheet = page.getByTestId('bulk-sheet');
    await sheet.getByTestId('bulk-text').fill('資料を作る\n確定申告の書類を集める');
    await sheet.getByTestId('bulk-size-long').click();
    await sheet.getByTestId('bulk-submit').click();
    await expect(page.getByTestId('bulk-sheet')).toHaveCount(0);

    await expect(page.getByTestId('section-toggle-long')).toHaveAttribute('aria-expanded', 'true');
    const long = visibleRows(page.getByTestId('section-long'));
    await expect(long).toHaveCount(3);
    await expect(long.filter({ hasText: '資料を作る' })).toHaveCount(1);
    await expect(long.filter({ hasText: '確定申告の書類を集める' })).toHaveCount(1);
    await expect(page.getByTestId('section-toggle-short')).toHaveAttribute('aria-expanded', 'false');
    await expect(visibleRows(page.getByTestId('section-short'))).toHaveCount(0);
  });

  test('#9 登録順の並びでは見出しはボタンにならず、見出しを押しても畳まない', async ({ page }) => {
    await seedAndReload(page, 'created');
    const section = page.getByTestId('section-all');
    await expect(section).toBeVisible();

    await expect(page.locator('[data-testid^="section-toggle-"]')).toHaveCount(0);

    await section.getByText('登録の新しい順').click();

    await expect(visibleRows(section)).toHaveCount(3);
    await expect(page.locator('[data-testid^="section-toggle-"]')).toHaveCount(0);
  });
});
