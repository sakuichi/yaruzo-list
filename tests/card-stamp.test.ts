import { describe, it, expect } from 'vitest';
import { cardContent } from '../src/domain/shareCard';
import type { ShareRow } from '../src/domain/shareText';
import { STAMPS, collectedStamps, stampForDay, todayStamp, type Stamp } from '../src/domain/stamps';
import { stampPaths, stampSvg } from '../src/ui/stampArt';

// 設計 42章：シェアの画像にその日のスタンプを押す（docs/architecture.html の id="card-stamp"。案1：右上にはんこ）。
// 承認済みテスト項目 #1〜#3（単体）。カードに描くこと（canvas → PNG）は happy-dom に canvas が無いため、E2E（e2e/card-stamp.spec.ts）で確かめる。
// 日ごとの絵柄（31章）：2026-12-01 は 1970-01-01 から 20788 日、2026-12-02 は 20789 日。
// 集めた絵柄が3つ（芽・葉・花）なら (n * 13) % 3 で、12-01 → 1（葉）、12-02 → 2（花）。

const byId = (id: string): Stamp => STAMPS.find((s) => s.id === id) as Stamp;

/** today を最後の日にした、連続 n 日の開いた日（昇順） */
function daysUntil(today: string, n: number): string[] {
  const [y, m, d] = today.split('-').map(Number);
  return Array.from({ length: n }, (_, i) => new Date(Date.UTC(y, m - 1, d - (n - 1 - i))).toISOString().slice(0, 10));
}

// ---- #1 今日のスタンプ ----

describe('#1 todayStamp：開いた日と今日から、カレンダーの今日と同じ絵柄を返す', () => {
  it('#1 前提：daysUntil は今日までの連続した日を作る', () => {
    expect(daysUntil('2026-12-02', 7)).toEqual(['2026-11-26', '2026-11-27', '2026-11-28', '2026-11-29', '2026-11-30', '2026-12-01', '2026-12-02']);
  });

  it('#1 開いた日が7日分（花まで集まる）で今日が 2026-12-02 なら、花（hana）。stampForDay(today, collectedStamps(7)) と同じ', () => {
    const days = daysUntil('2026-12-02', 7);

    const s = todayStamp(days, '2026-12-02');

    expect(s).toEqual(byId('hana'));
    expect(s).toEqual(stampForDay('2026-12-02', collectedStamps(7)));
  });

  it('#1 開いた日が7日分で今日が 2026-12-01 なら、葉（ha）。stampForDay(today, collectedStamps(7)) と同じ', () => {
    const days = daysUntil('2026-12-01', 7);

    const s = todayStamp(days, '2026-12-01');

    expect(s).toEqual(byId('ha'));
    expect(s).toEqual(stampForDay('2026-12-01', collectedStamps(7)));
  });

  it('#1 開いた日が無ければ null', () => {
    expect(todayStamp([], '2026-12-02')).toBeNull();
  });

  it('#1 今日がまだ開いた日に入っていなければ null（カレンダーも今日には押さない。2026-12-03 レビュー）', () => {
    expect(todayStamp(daysUntil('2026-12-01', 7), '2026-12-02')).toBeNull();
  });
});

// ---- #2 カードの中身 ----

function row(over: Partial<ShareRow> & { key: string; title: string }): ShareRow {
  return { kind: 'repeat', area: 'private', count: 1, checked: true, photoIds: [], ...over };
}

const ROWS: ShareRow[] = [
  row({ key: 'item:a', title: '本を読む', kind: 'once' }),
  row({ key: 'item:b', title: 'ストレッチ', count: 2 }),
  row({ key: 'item:w', title: '資料を作る', area: 'work', checked: false }),
];

/** 今までの4引数の呼び方で作った中身（stamp が無い） */
const EXPECTED_BASE = {
  title: '今日やったこと',
  date: '2026/12/2',
  lines: [
    { text: '✓ 本を読む', area: 'private' },
    { text: '↻ ストレッチ ×2', area: 'private' },
  ],
  more: 0,
  stats: '今日 1時間5分・連続7日目',
  footer: 'やるぞリスト　https://sakuichi.github.io/yaruzo-list/',
};

describe('#2 cardContent：stamp を渡すと {id, name, color} が入り、渡さなければ stamp キーが無い', () => {
  it('#2 花（hana）を渡すと stamp は {id: "hana", name: "花", color: "#b0446b"} だけ（at は入らない）', () => {
    const c = cardContent(ROWS, '2026-12-02', 65, 7, byId('hana'));

    expect(c.stamp).toEqual({ id: 'hana', name: '花', color: '#b0446b' });
    expect(Object.keys(c.stamp as object).sort()).toEqual(['color', 'id', 'name']);
  });

  it('#2 stamp を渡しても、ほかの中身（title・date・lines・more・stats・footer）は4引数で作ったときと同じ', () => {
    const c = cardContent(ROWS, '2026-12-02', 65, 7, byId('hana'));
    const { stamp, ...rest } = c;

    expect(stamp).toBeDefined(); // 前提
    expect(rest).toEqual(EXPECTED_BASE);
    expect(rest).toEqual(cardContent(ROWS, '2026-12-02', 65, 7));
  });

  it('#2 今までの4引数の呼び方では stamp キーが無く、中身は今までどおり', () => {
    const c = cardContent(ROWS, '2026-12-02', 65, 7);

    expect('stamp' in c).toBe(false);
    expect(c).toEqual(EXPECTED_BASE);
  });

  it('#2 stamp に null を渡すと stamp キーが無く、中身は今までどおり', () => {
    const c = cardContent(ROWS, '2026-12-02', 65, 7, null);

    expect('stamp' in c).toBe(false);
    expect(c).toEqual(EXPECTED_BASE);
  });

  it('#2 stamp に undefined を渡すと stamp キーが無く、中身は今までどおり', () => {
    const c = cardContent(ROWS, '2026-12-02', 65, 7, undefined);

    expect('stamp' in c).toBe(false);
    expect(c).toEqual(EXPECTED_BASE);
  });
});

// ---- #3 絵柄の線 ----

/** Path2D に渡せる path の d（"M" で始まり、命令の文字・数・区切りだけ） */
const PATH_D = /^M[\d\s.,\-MmLlHhVvCcSsQqTtAaZz]*$/;

/** stampSvg の文字を SVG として読む（属性の大文字・小文字を保つため XML として読む） */
function parseSvg(markup: string): Element {
  const doc = new DOMParser().parseFromString(markup, 'image/svg+xml');
  return doc.documentElement;
}

describe('#3 stampPaths：12種類すべてに線があり、どれも Path2D に渡せる形', () => {
  it('#3 前提：絵柄は12種類', () => {
    expect(STAMPS.map((s) => s.id)).toEqual(['me', 'ha', 'hana', 'tsuki', 'hoshi', 'yama', 'nami', 'kumo', 'kasa', 'neko', 'sakana', 'ocha']);
  });

  it.each(STAMPS.map((s) => [s.id]))('#3 %s：stampPaths は1つ以上の文字列で、どれも "M" で始まる path の d', (id) => {
    const paths = stampPaths(id);

    expect(Array.isArray(paths)).toBe(true);
    expect(paths.length).toBeGreaterThanOrEqual(1);
    for (const d of paths) {
      expect(typeof d).toBe('string');
      expect(d).toMatch(PATH_D);
    }
  });
});

describe('#3 stampSvg：viewBox="0 0 24 24"・stroke="currentColor"・指定した大きさで、stampPaths の数だけ path を持つ', () => {
  it.each(STAMPS.map((s) => [s.id]))('#3 %s：大きさ 30 の svg', (id) => {
    const svg = parseSvg(stampSvg(id, 30));
    const paths = stampPaths(id);

    expect(svg.tagName).toBe('svg');
    expect(svg.getAttribute('width')).toBe('30');
    expect(svg.getAttribute('height')).toBe('30');
    expect(svg.getAttribute('viewBox')).toBe('0 0 24 24');
    expect(svg.getAttribute('stroke')).toBe('currentColor');
    expect(svg.querySelectorAll('path').length).toBe(paths.length);
    expect(Array.from(svg.querySelectorAll('path')).map((p) => p.getAttribute('d'))).toEqual(paths);
  });

  it('#3 大きさ 14 を指定すると width・height は 14', () => {
    const svg = parseSvg(stampSvg('hana', 14));

    expect(svg.getAttribute('width')).toBe('14');
    expect(svg.getAttribute('height')).toBe('14');
    expect(svg.getAttribute('viewBox')).toBe('0 0 24 24');
  });
});
