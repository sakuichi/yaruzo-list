import { describe, it, expect } from 'vitest';
import { setLogPhoto } from '../src/domain/logs';
import { fitSize, formatPhotoUsage, unusedPhotoIds } from '../src/domain/photos';
import type { Log } from '../src/domain/types';

// 設計 20：段階8-1 写真（決めごとはすべて案1）。ドメインの純粋関数。
// 承認済みテスト項目 #1（付ける・付け直す・外すと Log の photoId が変わる。ほかの記録は変わらない）
// #3（使われていない写真を探す）と、縮小の大きさ（P-3）・設定の表示（P-7）。

const L1: Log = { id: 'l1', itemId: 'a', titleSnapshot: '本を読む', size: 'short', doneAt: '2026-11-30T01:00:00.000Z', kind: 'repeat' };
const L2: Log = { id: 'l2', itemId: 'b', titleSnapshot: '資料を作る', size: 'long', minutes: 45, doneAt: '2026-11-30T03:00:00.000Z', kind: 'once' };

/** 毎回新しい配列・記録を作る（テスト同士で共有しない） */
const logs = (...over: Partial<Log>[]): Log[] => [L1, L2].map((l, i) => ({ ...l, ...(over[i] ?? {}) }));

// ---- setLogPhoto ----

describe('#1 setLogPhoto：付ける', () => {
  it('#1 photoId が文字列なら、その記録に photoId が付く。ほかの記録は変わらない', () => {
    const after = setLogPhoto(logs(), 'l1', 'p1');

    expect(after).toEqual([{ ...L1, photoId: 'p1' }, L2]);
    expect(after[1]).not.toHaveProperty('photoId');
  });

  it('#1 時間ありの記録（minutes あり）に付けても、ほかの欄はそのまま', () => {
    const after = setLogPhoto(logs(), 'l2', 'p2');

    expect(after).toEqual([L1, { ...L2, photoId: 'p2' }]);
    expect(after[1].minutes).toBe(45);
  });

  it('#1 受け取った配列・記録は変えず、新しい配列を返す', () => {
    const before = logs();
    const copy = structuredClone(before);

    const after = setLogPhoto(before, 'l1', 'p1');

    expect(before).toEqual(copy);
    expect(before[0]).not.toHaveProperty('photoId');
    expect(after).not.toBe(before);
    expect(after[0]).not.toBe(before[0]);
  });
});

describe('#1 setLogPhoto：付け直す', () => {
  it('#1 写真のある記録に別の photoId を付けると入れ替わる（2つにはならない）', () => {
    const before = logs({ photoId: 'p1' }, { photoId: 'p2' });

    const after = setLogPhoto(before, 'l1', 'p9');

    expect(after).toEqual([{ ...L1, photoId: 'p9' }, { ...L2, photoId: 'p2' }]);
    expect(before[0].photoId).toBe('p1');
  });
});

describe('#1 setLogPhoto：外す', () => {
  it('#1 photoId が undefined なら photoId のプロパティごと消える。ほかの記録の写真はそのまま', () => {
    const before = logs({ photoId: 'p1' }, { photoId: 'p2' });

    const after = setLogPhoto(before, 'l1', undefined);

    expect(after).toEqual([L1, { ...L2, photoId: 'p2' }]);
    expect(after[0]).not.toHaveProperty('photoId');
    expect(before[0].photoId).toBe('p1');
    expect(after).not.toBe(before);
  });

  it('#1 写真の無い記録から外しても、photoId は付かないまま', () => {
    const after = setLogPhoto(logs(), 'l1', undefined);

    expect(after).toEqual([L1, L2]);
    expect(after[0]).not.toHaveProperty('photoId');
  });
});

describe('#1 setLogPhoto：無い logId', () => {
  it.each([
    ['付ける', 'p1'],
    ['外す', undefined],
  ])('#1 無い logId で%s → 中身の同じ配列を返す。受け取った配列も変えない', (_label, photoId) => {
    const before = logs({ photoId: 'p1' });
    const copy = structuredClone(before);

    const after = setLogPhoto(before, 'nope', photoId);

    expect(after).toEqual(copy);
    expect(before).toEqual(copy);
  });
});

// ---- unusedPhotoIds ----

describe('#3 unusedPhotoIds', () => {
  it('#3 一部が使用中 → 使われていないものだけを返す', () => {
    expect(unusedPhotoIds(['p1', 'p2', 'p3'], ['p2'])).toEqual(['p1', 'p3']);
  });

  it('#3 全部が使用中 → []', () => {
    expect(unusedPhotoIds(['p1', 'p2'], ['p2', 'p1'])).toEqual([]);
  });

  it('#3 保存してある写真が無い → []。使用中が空 → 保存してある写真すべて', () => {
    expect(unusedPhotoIds([], ['p1'])).toEqual([]);
    expect(unusedPhotoIds([], [])).toEqual([]);
    expect(unusedPhotoIds(['p1', 'p2'], [])).toEqual(['p1', 'p2']);
  });

  it('#3 並びは storedIds の並びのまま（使用中の並びや、保存されていない使用中のIDに左右されない）', () => {
    expect(unusedPhotoIds(['c', 'a', 'd', 'b'], ['x', 'd'])).toEqual(['c', 'a', 'b']);
  });

  it('#3 受け取った配列は変えない', () => {
    const stored = ['p1', 'p2', 'p3'];
    const inUse = ['p2'];

    unusedPhotoIds(stored, inUse);

    expect(stored).toEqual(['p1', 'p2', 'p3']);
    expect(inUse).toEqual(['p2']);
  });
});

// ---- fitSize ----

describe('fitSize（P-3：本体は長辺1280px、サムネイルは長辺240px）', () => {
  it.each([
    ['横長を本体の大きさに', 4032, 3024, 1280, { width: 1280, height: 960 }],
    ['縦長をサムネイルの大きさに', 3024, 4032, 240, { width: 180, height: 240 }],
    ['もともと小さい → 拡大しない', 800, 600, 1280, { width: 800, height: 600 }],
    ['極端に細長い → 短辺は最小1', 5000, 1, 1280, { width: 1280, height: 1 }],
    ['正方形', 2000, 2000, 1280, { width: 1280, height: 1280 }],
    ['正方形をサムネイルの大きさに', 1000, 1000, 240, { width: 240, height: 240 }],
    ['長辺がちょうど max（横長）→ そのまま', 1280, 960, 1280, { width: 1280, height: 960 }],
    ['長辺がちょうど max（縦長）→ そのまま', 180, 240, 240, { width: 180, height: 240 }],
  ])('%s：(%i, %i, %i)', (_label, width, height, max, expected) => {
    expect(fitSize(width, height, max)).toEqual(expected);
  });
});

// ---- formatPhotoUsage ----

describe('formatPhotoUsage（P-7：設定画面の「写真 32枚・6MB」）', () => {
  it.each([
    [0, 0, '写真 0枚'],
    [0, 500, '写真 0枚'],
    [1, 200 * 1024, '写真 1枚・200KB'],
    [1, 100, '写真 1枚・1KB'],
    [32, 6 * 1048576, '写真 32枚・6MB'],
    [5, 1.55 * 1048576, '写真 5枚・1.6MB'],
    [80, 15.4 * 1048576, '写真 80枚・15MB'],
  ])('(%i枚, %i バイト) → 「%s」', (count, bytes, expected) => {
    expect(formatPhotoUsage(count, bytes)).toBe(expected);
  });
});
