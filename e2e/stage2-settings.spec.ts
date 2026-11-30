import { test, expect, type Page, type Locator } from '@playwright/test';

// 段階2 の E2E：設定画面・全削除・ホーム画面追加の案内（承認済みテスト項目 #3・#10）。
// 各テストは新しいブラウザコンテキストで、localStorage は空から始まる。

const STORAGE_KEY = 'yaruzo-list:data';
const BROKEN_KEY = 'yaruzo-list:data-broken-1764000000000';
const OTHER_KEY = 'neko-wakai:records';
const OTHER_VALUE = '[{"id":1,"name":"たま"}]';

async function openSettings(page: Page): Promise<Locator> {
  await page.getByTestId('settings-open').click();
  const settings = page.getByTestId('settings');
  await expect(settings).toBeVisible();
  return settings;
}

/** localStorage の中身をすべて取り出す */
function dumpStorage(page: Page): Promise<Record<string, string>> {
  return page.evaluate(() => {
    const out: Record<string, string> = {};
    for (let i = 0; i < localStorage.length; i++) {
      const k = localStorage.key(i) as string;
      out[k] = localStorage.getItem(k) as string;
    }
    return out;
  });
}

/** 段階1 の形の保存データ（項目2件）・バックアップ・他アプリのキーを入れて読み直す */
async function seedAndReload(page: Page): Promise<void> {
  await page.evaluate(
    ({ STORAGE_KEY, BROKEN_KEY, OTHER_KEY, OTHER_VALUE }) => {
      const item = (id: string, title: string) => ({
        id,
        title,
        tags: [],
        area: 'private',
        size: 'short',
        active: true,
        createdAt: new Date().toISOString(),
        when: 'any',
      });
      localStorage.setItem(
        STORAGE_KEY,
        JSON.stringify({
          version: 1,
          items: [item('a', '本を読む'), item('b', '散歩する')],
          logs: [],
          prefs: { area: 'all', sizeFilter: 'all', sort: 'size', lastArea: 'private', lastSize: 'short', dockOpen: true },
        }),
      );
      localStorage.setItem(BROKEN_KEY, '{broken');
      localStorage.setItem(OTHER_KEY, OTHER_VALUE);
    },
    { STORAGE_KEY, BROKEN_KEY, OTHER_KEY, OTHER_VALUE },
  );
  await page.reload();
  await expect(page.getByTestId('item-row')).toHaveCount(2);
}

test.describe('#3 データの全削除', () => {
  test.beforeEach(async ({ page }) => {
    // localStorage.clear() が呼ばれたら数える（呼ばれてはいけない）
    await page.addInitScript(() => {
      const w = window as unknown as { __clearCalls: number };
      w.__clearCalls = 0;
      const original = Storage.prototype.clear;
      Storage.prototype.clear = function (this: Storage) {
        w.__clearCalls++;
        original.call(this);
      };
    });
    await page.goto('./');
    await seedAndReload(page);
  });

  test('#3 確認シートで「やめる」を押すと、何も消えない', async ({ page }) => {
    const before = await dumpStorage(page);
    expect(before[OTHER_KEY]).toBe(OTHER_VALUE); // 前提
    expect(before[BROKEN_KEY]).toBe('{broken'); // 前提

    const settings = await openSettings(page);
    await settings.getByTestId('settings-delete').click();
    const confirm = page.getByTestId('delete-confirm');
    await expect(confirm).toBeVisible();
    await expect(confirm).toContainText('元に戻せません');

    await confirm.getByTestId('delete-cancel').click();

    await expect(page.getByTestId('delete-confirm')).toBeHidden();
    expect(await dumpStorage(page)).toEqual(before);
    await page.getByTestId('settings-close').click();
    await expect(page.getByTestId('item-row')).toHaveCount(2);
    await page.reload();
    await expect(page.getByTestId('item-row')).toHaveCount(2);
  });

  test('#3 「削除する」を押すと yaruzo-list: のキー（バックアップも）だけ消え、他アプリのキーは残る。clear() は呼ばない', async ({ page }) => {
    const settings = await openSettings(page);
    await settings.getByTestId('settings-delete').click();
    const confirm = page.getByTestId('delete-confirm');
    await expect(confirm).toBeVisible();
    await expect(confirm).toContainText('元に戻せません');

    await confirm.getByTestId('delete-ok').click();

    await expect(page.getByTestId('delete-confirm')).toBeHidden();
    await expect(page.getByTestId('toast')).toContainText('このアプリのデータを削除しました');
    await expect(page.getByTestId('item-row')).toHaveCount(0);

    const after = await dumpStorage(page);
    expect(after[OTHER_KEY]).toBe(OTHER_VALUE);
    expect(Object.keys(after).filter((k) => k.startsWith('yaruzo-list:') && k !== STORAGE_KEY)).toEqual([]);
    // 本体のキーは、消えたままか、空の初期状態で書き戻されているかのどちらか
    if (after[STORAGE_KEY] !== undefined) {
      expect((JSON.parse(after[STORAGE_KEY]) as { items: unknown[] }).items).toEqual([]);
    }
    expect(await page.evaluate(() => (window as unknown as { __clearCalls: number }).__clearCalls)).toBe(0);

    // 読み直しても空のまま、他アプリのキーも残っている
    await page.reload();
    await expect(page.getByTestId('settings-open')).toBeVisible();
    await expect(page.getByTestId('item-row')).toHaveCount(0);
    expect((await dumpStorage(page))[OTHER_KEY]).toBe(OTHER_VALUE);
  });
});

test.describe('#10 設定画面', () => {
  test.beforeEach(async ({ page }) => {
    await page.goto('./');
  });

  test('#10 見出しの⚙（aria-label「設定」）で開き、先頭に「端末の中だけ」の文言（N-10）がある', async ({ page }) => {
    await expect(page.getByTestId('settings-open')).toHaveAttribute('aria-label', '設定');
    const settings = await openSettings(page);

    const note = settings.getByTestId('settings-local-note');
    await expect(note).toBeVisible();
    await expect(note).toContainText('データはこの端末の中だけに保存され、外部には送信されません');

    // 並び：端末の中だけの文言 → 配色 → データ（全削除）
    const noteBox = await note.boundingBox();
    const paletteBox = await settings.getByTestId('palette-standard').boundingBox();
    const deleteBox = await settings.getByTestId('settings-delete').boundingBox();
    expect(noteBox && paletteBox && deleteBox).toBeTruthy();
    expect(noteBox!.y).toBeLessThan(paletteBox!.y);
    expect(paletteBox!.y).toBeLessThan(deleteBox!.y);
  });

  test('#10 ×（settings-close）で閉じる', async ({ page }) => {
    await openSettings(page);

    await page.getByTestId('settings-close').click();

    await expect(page.getByTestId('settings')).toBeHidden();
    await expect(page.getByTestId('entry-title')).toBeVisible();
  });

  test('#10 Escape で閉じる', async ({ page }) => {
    await openSettings(page);

    await page.keyboard.press('Escape');

    await expect(page.getByTestId('settings')).toBeHidden();
    await expect(page.getByTestId('entry-title')).toBeVisible();
  });
});

/** 案内が「出ない」ことを確かめる前に、画面ができあがるのを待つ（後から出る作りでも見逃さないよう少し待つ） */
async function waitAppReady(page: Page): Promise<void> {
  await expect(page.getByTestId('settings-open')).toBeVisible();
  await page.waitForTimeout(500);
}

test.describe('#10 ホーム画面追加の案内', () => {
  test('#10 何もしない端末（PC の Chromium・navigator.standalone の無い WebKit）では案内は出ない', async ({ page }) => {
    await page.goto('./');
    await waitAppReady(page);

    await expect(page.getByTestId('install-guide')).toHaveCount(0);
  });

  test.describe('iPhone の Safari（ホーム画面から開いていない）として開く', () => {
    test.beforeEach(async ({ page }, testInfo) => {
      test.skip(testInfo.project.name !== 'iphone-webkit', 'iPhone の Safari 相当（WebKit・iPhone の UA）だけで確かめる');
      await page.addInitScript(() => {
        Object.defineProperty(Navigator.prototype, 'standalone', { get: () => false, configurable: true });
      });
    });

    test('#10 初回は案内が出て、「Safariのまま使う」で閉じると保存され、再読み込みしても出ない', async ({ page }) => {
      await page.goto('./');

      const guide = page.getByTestId('install-guide');
      await expect(guide).toBeVisible();
      await guide.getByTestId('install-guide-later').click();
      await expect(page.getByTestId('install-guide')).toBeHidden();

      const saved = await page.evaluate(() => localStorage.getItem('yaruzo-list:data'));
      expect((JSON.parse(saved as string) as { prefs: { installGuideDone: unknown } }).prefs.installGuideDone).toBe(true);

      await page.reload();
      await waitAppReady(page);
      await expect(page.getByTestId('install-guide')).toHaveCount(0);
    });

    test('#10 「Safariのまま使う」のあとも、設定の「ホーム画面に追加」の行から案内を再表示でき、また閉じられる', async ({ page }) => {
      await page.goto('./');
      await expect(page.getByTestId('install-guide')).toBeVisible();
      await page.getByTestId('install-guide-later').click();
      await expect(page.getByTestId('install-guide')).toBeHidden();

      const settings = await openSettings(page);
      await settings.getByTestId('settings-install-guide').click();

      const guide = page.getByTestId('install-guide');
      await expect(guide).toBeVisible();
      await guide.getByTestId('install-guide-later').click();
      await expect(page.getByTestId('install-guide')).toBeHidden();
    });

    test('#10 共有の引数付き（?title=...）で開いたときは案内を出さない（O-5）', async ({ page }) => {
      await page.goto(`./?title=${encodeURIComponent('記事')}`);

      await expect(page.getByTestId('entry-title')).toHaveValue('記事');
      await waitAppReady(page);
      await expect(page.getByTestId('install-guide')).toHaveCount(0);
    });
  });
});
