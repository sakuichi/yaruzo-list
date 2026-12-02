import { test, expect, type Page, type Locator } from '@playwright/test';

// 設計 30：積み上げの「出発地」を選べるようにする（決めごとはすべて案1）。承認済みテスト項目 #6・#7（E2E）。
// 時刻は page.clock で 2026-11-30(月) 10:00（日本時間）に固定する。
// 各テストは新しいブラウザコンテキストで、保存データは「チュートリアル済み」の印だけ（origin は無い）から始まる。
// 書き方は e2e/history.spec.ts（history-trip）・e2e/day-settings.spec.ts（設定の select）に合わせる。

test.use({ timezoneId: 'Asia/Tokyo' });

const STORAGE_KEY = 'yaruzo-list:data';
const NOW = new Date('2026-11-30T10:00:00+09:00');
const ORIGIN_LABELS = ['東京', '名古屋', '京都', '大阪（新大阪駅）', '岡山', '広島', '福岡（博多駅）'];

async function savedPrefs(page: Page): Promise<Record<string, unknown>> {
  const raw = await page.evaluate((key) => localStorage.getItem(key), STORAGE_KEY);
  return (JSON.parse(raw as string) as { prefs: Record<string, unknown> }).prefs;
}

async function openSettings(page: Page): Promise<Locator> {
  await page.getByTestId('settings-open').click();
  const settings = page.getByTestId('settings');
  await expect(settings).toBeVisible();
  return settings;
}

async function closeSettings(page: Page): Promise<void> {
  await page.getByTestId('settings-close').click();
  await expect(page.getByTestId('settings')).toBeHidden();
}

async function openHistory(page: Page): Promise<Locator> {
  await page.getByTestId('history-open').click();
  const history = page.getByTestId('history');
  await expect(history).toBeVisible();
  return history;
}

async function closeHistory(page: Page): Promise<void> {
  await page.getByTestId('history-close').click();
  await expect(page.getByTestId('history')).toBeHidden();
}

/**
 * 時間あり（30分）の「散歩する」を「またやる」で3回やった記録を入れて読み直す（時刻は日本時間。今は 11-30(月) 10:00）。
 * 積み上げは 30+30+30 = 90分（1時間30分）。
 *   東京から：名古屋97より前 →「新幹線なら、東京から名古屋の手前まで来ました。」
 *   新大阪から：広島87と博多150のあいだ、中間点118.5より前 →「新幹線なら、新大阪から広島を過ぎました。」
 * prefs に origin は入れない（この機能より前の形）。
 */
async function seedAndReload(page: Page): Promise<void> {
  await page.clock.setFixedTime(NOW);
  await page.goto('./');
  await page.evaluate((STORAGE_KEY) => {
    const log = (id: string, doneAt: string) => ({ id, itemId: 'b', titleSnapshot: '散歩する', size: 'long', minutes: 30, doneAt, kind: 'repeat' });
    localStorage.setItem(
      STORAGE_KEY,
      JSON.stringify({
        version: 1,
        items: [
          {
            id: 'b',
            title: '散歩する',
            tags: [],
            area: 'private',
            size: 'long',
            minutes: 30,
            active: true,
            createdAt: '2026-11-01T01:00:00.000Z',
            when: 'any',
            lastDoneAt: '2026-11-30T00:05:00.000Z',
            lastCompleteKind: 'repeat',
          },
        ],
        logs: [log('l1', '2026-11-28T03:00:00.000Z'), log('l2', '2026-11-29T11:00:00.000Z'), log('l3', '2026-11-30T00:05:00.000Z')],
        prefs: { area: 'all', sizeFilter: 'all', sort: 'size', lastArea: 'private', lastSize: 'short', dockOpen: true, tutorialDone: true, checkHintDone: true },
      }),
    );
  }, STORAGE_KEY);
  await page.reload();
  await expect(page.getByTestId('item-row')).toHaveCount(1);
}

test('#6 設定で「大阪（新大阪駅）」を選ぶと、振り返りの積み上げの文が新大阪からの文になり、読み直しても残る', async ({ page }) => {
  await seedAndReload(page);
  const before = await openHistory(page);
  await expect(before.getByTestId('history-trip')).toContainText('新幹線なら、東京から名古屋の手前まで来ました。'); // 前提：東京から
  await closeHistory(page);

  const settings = await openSettings(page);
  const select = settings.getByTestId('settings-origin');

  await select.selectOption({ label: '大阪（新大阪駅）' });

  await expect(select.locator('option:checked')).toHaveText('大阪（新大阪駅）');
  expect((await savedPrefs(page)).origin).toBe('osaka');
  await closeSettings(page);

  const history = await openHistory(page);
  await expect(history.getByTestId('history-trip')).toContainText('積み上げ 1時間30分。');
  await expect(history.getByTestId('history-trip')).toContainText('新幹線なら、新大阪から広島を過ぎました。');
  await expect(history.getByTestId('history-trip')).not.toContainText('東京から');

  await page.reload();

  const again = await openHistory(page);
  await expect(again.getByTestId('history-trip')).toContainText('積み上げ 1時間30分。');
  await expect(again.getByTestId('history-trip')).toContainText('新幹線なら、新大阪から広島を過ぎました。');
  await closeHistory(page);
  const settingsAgain = await openSettings(page);
  await expect(settingsAgain.getByTestId('settings-origin').locator('option:checked')).toHaveText('大阪（新大阪駅）');
  expect((await savedPrefs(page)).origin).toBe('osaka');
});

test('#7 初めては「積み上げの出発地」で「東京」が選ばれていて、選択肢は7つ。振り返りの文は今までどおり東京から', async ({ page }) => {
  await seedAndReload(page);

  const settings = await openSettings(page);
  await expect(settings).toContainText('積み上げの出発地');
  const select = settings.getByTestId('settings-origin');
  await expect(select).toBeVisible();
  await expect(select.locator('option')).toHaveText(ORIGIN_LABELS);
  await expect(select.locator('option:checked')).toHaveText('東京');
  await closeSettings(page);

  const history = await openHistory(page);
  await expect(history.getByTestId('history-trip')).toContainText('積み上げ 1時間30分。');
  await expect(history.getByTestId('history-trip')).toContainText('新幹線なら、東京から名古屋の手前まで来ました。');
});
