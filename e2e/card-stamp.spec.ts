import { test, expect, type Locator, type Page } from '@playwright/test';
import { STAMPS } from '../src/domain/stamps';

// 設計 42章：シェアの画像にその日のスタンプを押す（docs/architecture.html の id="card-stamp"。案1：右上にはんこ）。
// 承認済みテスト項目 #4・#5（E2E）。カードの中身（stamp）・今日のスタンプの決め方・絵柄の線は単体（tests/card-stamp.test.ts）で確かめる。
// やり方は e2e/share-card.spec.ts と同じ：navigator.share・canShare を差し替え、share に渡されたカード（files[0] の PNG）を
// window.__cardFile に控え、ブラウザの canvas に描いて画素を読む。時刻は page.clock で日本時間に固定する。1日の区切りは初期値（朝4時）。
// スタンプは右上（見出しの右）に、中心およそ (CARD_W-84-95, 84+85) ≒ (901, 169)、直径およそ170px で描く（設計）。
// アンチエイリアスがあるので「近い色（各成分の差が一定以下）の画素が一定数ある」で判定し、数えるのはスタンプの範囲だけにする
// （中心から左右 ±100px、上は中心 -100px、下はやったことの行（y=254 から）の手前まで）。
// 開いた日を7日（今日まで連続）にしておくと、集めた絵柄は芽・葉・花。日ごとの絵柄は (1970-01-01 からの日数 × 13) % 3 で
// 2026-12-01 → 葉（ha）、2026-12-02 → 花（hana）。

test.use({ timezoneId: 'Asia/Tokyo' });

const STORAGE_KEY = 'yaruzo-list:data';
const iso = (s: string): string => new Date(s).toISOString();

/** スタンプを数える範囲（カードの画素の座標。right・bottom は含まない） */
const STAMP_BOX = { left: 801, top: 69, right: 1002, bottom: 254 };
/** 近い色とみなす、各成分（R・G・B）の差の上限 */
const NEAR = 40;
/** 近い色の画素がこの数以上あれば「描かれている」とみなす（直径170px の二重の枠だけでも千を超える） */
const MIN_PIXELS = 100;

const colorOf = (id: string): string => (STAMPS.find((s) => s.id === id) as { color: string }).color;

// ---- 共有メニューの差し替え（カードの PNG を控える） ----

async function stub(page: Page): Promise<void> {
  await page.addInitScript(() => {
    const w = window as unknown as { __cardFile: File | null; __shareCount: number };
    w.__cardFile = null;
    w.__shareCount = 0;
    Object.defineProperty(Navigator.prototype, 'canShare', { configurable: true, writable: true, value: () => true });
    Object.defineProperty(Navigator.prototype, 'share', {
      configurable: true,
      writable: true,
      value: async (data: ShareData) => {
        w.__shareCount++;
        w.__cardFile = data.files && data.files.length > 0 ? data.files[0] : null;
      },
    });
  });
}

// ---- データ ----

/** today を最後の日にした、連続 n 日の開いた日（昇順） */
function daysUntil(today: string, n: number): string[] {
  const [y, m, d] = today.split('-').map(Number);
  return Array.from({ length: n }, (_, i) => new Date(Date.UTC(y, m - 1, d - (n - 1 - i))).toISOString().slice(0, 10));
}

const item = (id: string, title: string) => ({ id, title, tags: [], area: 'private', size: 'short', active: true, createdAt: '2026-11-01T01:00:00.000Z', when: 'any' });
const log = (id: string, itemId: string, title: string, doneAt: string) => ({ id, itemId, titleSnapshot: title, size: 'short', doneAt, kind: 'repeat' });

/** now の時刻で開き、今日まで連続7日を開いた日にして、今日の記録を1つ入れて読み直す（今日は開いた日に含めるので、あいさつの帯は出ない） */
async function seed(page: Page, now: Date, today: string): Promise<void> {
  await page.clock.setFixedTime(now);
  await page.goto('./');
  await page.evaluate(
    ({ key, days, items, logs }) => {
      localStorage.setItem(
        key,
        JSON.stringify({ version: 1, items, logs, avoids: [], visit: { days }, prefs: { tutorialDone: true, checkHintDone: true } }),
      );
    },
    {
      key: STORAGE_KEY,
      days: daysUntil(today, 7),
      items: [item('a', '本を読む')],
      logs: [log('l1', 'a', '本を読む', iso(`${today}T09:00:00+09:00`))],
    },
  );
  await page.reload();
}

// ---- 確認画面（e2e/share-card.spec.ts と同じ操作） ----

async function openShare(page: Page): Promise<Locator> {
  if (!(await page.getByTestId('history-share').isVisible())) await page.getByTestId('history-open').click();
  await page.getByTestId('history-share').click();
  const sheet = page.getByTestId('share-sheet');
  await expect(sheet).toBeVisible();
  return sheet;
}

async function toImage(sheet: Locator): Promise<void> {
  await sheet.getByTestId('share-mode-image').click();
  const card = sheet.getByTestId('share-card');
  await expect(card).toBeVisible();
  await expect
    .poll(() => card.evaluate((el: HTMLImageElement) => (el.complete ? { w: el.naturalWidth, h: el.naturalHeight } : { w: 0, h: 0 })))
    .toEqual({ w: 1080, h: 1350 });
}

/** 画像で「シェアする」を押し、share に渡ったカードを控えるまで待つ */
async function shareImage(page: Page, sheet: Locator): Promise<void> {
  await toImage(sheet);
  const btn = sheet.getByTestId('share-send');
  await expect(btn).toBeEnabled();
  await btn.click();
  await expect.poll(() => page.evaluate(() => (window as unknown as { __shareCount: number }).__shareCount)).toBe(1);
  await expect(page.getByTestId('toast')).toHaveText('シェアしました');
}

// ---- 画素を読む ----

type Rgb = [number, number, number];
const rgbOf = (hex: string): Rgb => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16)) as Rgb;

/**
 * share に渡ったカード（PNG）を canvas に描き、スタンプの範囲の不透明な画素を、candidates のうちいちばん近い色に振り分けて数える。
 * 近さは各成分の差の最大。いちばん近い色との差が NEAR を超える画素は数えない。あわせてカードの幅・高さを返す
 */
async function countStampColors(page: Page, candidates: Record<string, Rgb>): Promise<{ w: number; h: number; counts: Record<string, number> }> {
  return page.evaluate(
    async ({ box, near, candidates }) => {
      const file = (window as unknown as { __cardFile: File | null }).__cardFile;
      if (!file) throw new Error('カードが share に渡っていない');
      const url = URL.createObjectURL(file);
      const img = new Image();
      await new Promise<void>((resolve, reject) => {
        img.onload = () => resolve();
        img.onerror = () => reject(new Error('カードを読めない'));
        img.src = url;
      });
      const c = document.createElement('canvas');
      c.width = img.naturalWidth;
      c.height = img.naturalHeight;
      const ctx = c.getContext('2d') as CanvasRenderingContext2D;
      ctx.drawImage(img, 0, 0);
      URL.revokeObjectURL(url);
      const d = ctx.getImageData(box.left, box.top, box.right - box.left, box.bottom - box.top).data;
      const counts: Record<string, number> = Object.fromEntries(Object.keys(candidates).map((k) => [k, 0]));
      for (let i = 0; i < d.length; i += 4) {
        if (d[i + 3] !== 255) continue;
        let best = '';
        let bestDiff = Infinity;
        for (const [k, [r, g, b]] of Object.entries(candidates)) {
          const diff = Math.max(Math.abs(d[i] - r), Math.abs(d[i + 1] - g), Math.abs(d[i + 2] - b));
          if (diff < bestDiff) {
            best = k;
            bestDiff = diff;
          }
        }
        if (bestDiff <= near) counts[best]++;
      }
      return { w: c.width, h: c.height, counts };
    },
    { box: STAMP_BOX, near: NEAR, candidates },
  );
}

// ---- #4 カードのスタンプの場所に、その日の絵柄の色がある ----

test.describe('#4 画像でシェアすると、カードの右上（スタンプの場所）に、その日の絵柄の色が描かれている', () => {
  test('#4 2026-12-02（開いた日7日・今日の絵柄は花 #b0446b）：share に渡ったカードの右上の範囲に、花の色に近い画素が 100 以上ある', async ({ page }) => {
    await stub(page);
    await seed(page, new Date('2026-12-02T10:00:00+09:00'), '2026-12-02');
    expect(colorOf('hana')).toBe('#b0446b'); // 前提：花の色
    const sheet = await openShare(page);

    await shareImage(page, sheet);

    const { w, h, counts } = await countStampColors(page, { hana: rgbOf(colorOf('hana')) });
    expect({ w, h }).toEqual({ w: 1080, h: 1350 });
    expect(counts.hana).toBeGreaterThanOrEqual(MIN_PIXELS);
  });
});

// ---- #5 振り返りのカレンダーの今日のスタンプと、カードの絵柄の色が同じ ----

test.describe('#5 振り返りのカレンダーの今日のスタンプと、カードに描かれた絵柄の色が同じ', () => {
  test('#5 2026-12-01（開いた日7日）：カレンダーの今日の data-stamp は葉。カードの右上の範囲を集めた絵柄（芽・葉・花）の色で振り分けると、いちばん多いのは葉で 100 以上', async ({
    page,
  }) => {
    await stub(page);
    await seed(page, new Date('2026-12-01T10:00:00+09:00'), '2026-12-01');
    await page.getByTestId('history-open').click();
    const todayStamp = page.locator('[data-testid="history-cal-day"][data-today="true"] [data-testid="history-cal-stamp"]');
    await expect(todayStamp).toHaveCount(1);
    const calId = (await todayStamp.getAttribute('data-stamp')) as string;
    expect(calId).toBe('ha'); // 前提：カレンダーの今日は葉
    const sheet = await openShare(page);

    await shareImage(page, sheet);

    const { counts } = await countStampColors(page, {
      me: rgbOf(colorOf('me')),
      ha: rgbOf(colorOf('ha')),
      hana: rgbOf(colorOf('hana')),
    });
    expect(counts[calId]).toBeGreaterThanOrEqual(MIN_PIXELS);
    const most = Object.entries(counts).sort((a, b) => b[1] - a[1])[0];
    expect(most[0]).toBe(calId);
  });
});
