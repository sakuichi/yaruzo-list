import { describe, it, expect } from 'vitest';
import { STORAGE_KEY, loadState, parseStateValue } from '../src/state/store';
import { FakeStorage } from './helpers/fakeStorage';

// 設計 40-2：時間帯の区切り（prefs.daypartStarts）の読み込み。承認済みテスト項目 #3。
// 初期値のままなら欄を持たない。isValidDaypartStarts を満たすときだけ残し、満たさなければ欄ごと捨てる。
// ほかの設定・項目は失わない。localStorage の読み込み（loadState）もバックアップの読み込み（parseStateValue）も同じ。

const NOW = new Date(2026, 11, 3, 12, 0, 0);

const PREFS = {
  area: 'work',
  sizeFilter: 'all',
  sort: 'created',
  lastArea: 'work',
  lastSize: 'long',
  dockOpen: false,
  palette: 'forest',
  installGuideDone: true,
  collapsed: { short: true, long: false },
  dayStartHour: 5,
  weekStart: 0,
  themeBarCollapsed: false,
  recentTags: ['読書'],
  tutorialDone: true,
  checkHintDone: true,
  shareWorkOn: false,
  shareMode: 'text',
  favoriteTags: [],
  origin: 'tokyo',
};

const ITEMS = [
  { id: 'a', title: '本を読む', tags: ['読書'], area: 'private', size: 'short', active: true, createdAt: '2026-11-01T03:00:00.000Z', when: 'any', daypart: 'night' },
  { id: 'b', title: '部屋の片付け', tags: [], area: 'private', size: 'long', minutes: 45, active: true, createdAt: '2026-11-02T03:00:00.000Z', when: 'holiday' },
];
const LOGS = [{ id: 'l1', itemId: 'a', titleSnapshot: '本を読む', size: 'short', doneAt: '2026-11-10T03:00:00.000Z', kind: 'once' }];
const THEMES = [{ id: 't1', area: 'work', text: '資格を取る' }];
const AVOIDS = [{ id: 'v1', title: '夜更かし', createdAt: '2026-11-05T03:00:00.000Z', days: ['2026-11-28'] }];
const VISIT = { days: ['2026-11-28', '2026-11-29'] };

/** prefsExtra を足した保存データ。prefsExtra が空なら daypartStarts の無い（この機能より前の）形 */
const dataWith = (prefsExtra: Record<string, unknown> = {}) => ({
  version: 1,
  items: ITEMS,
  logs: LOGS,
  themes: THEMES,
  avoids: AVOIDS,
  visit: VISIT,
  prefs: { ...PREFS, ...prefsExtra },
});

const storageWith = (prefsExtra: Record<string, unknown> = {}) => new FakeStorage({ [STORAGE_KEY]: JSON.stringify(dataWith(prefsExtra)) });

const BAD_VALUES: [string, unknown][] = [
  ['整数でない（朝 4.5）', { morning: 4.5, noon: 11, night: 17 }],
  ['範囲外（朝 -1）', { morning: -1, noon: 11, night: 17 }],
  ['範囲外（夜 24）', { morning: 4, noon: 11, night: 24 }],
  ['順が崩れた（朝＝昼）', { morning: 11, noon: 11, night: 17 }],
  ['順が崩れた（朝＞昼）', { morning: 12, noon: 11, night: 17 }],
  ['順が崩れた（昼＝夜）', { morning: 4, noon: 17, night: 17 }],
  ['順が崩れた（昼＞夜）', { morning: 4, noon: 18, night: 17 }],
  ['文字列', '4,11,17'],
  ['null', null],
  ['配列', [4, 11, 17]],
];

describe('#3 daypartStarts の無いデータ（loadState）', () => {
  it('#3 持たないまま読む（初期値扱い）。項目・記録・テーマ・やらないこと・開いた日・ほかの設定はそのまま。退避キーも作らない', () => {
    const storage = storageWith();

    const s = loadState(storage, NOW);

    expect(s.prefs).not.toHaveProperty('daypartStarts');
    expect(s.prefs).toEqual(PREFS);
    expect(s.items).toEqual(ITEMS);
    expect(s.logs).toEqual(LOGS);
    expect(s.themes).toEqual(THEMES);
    expect(s.avoids).toEqual(AVOIDS);
    expect(s.visit).toEqual(VISIT);
    expect(storage.keys()).toEqual([STORAGE_KEY]);
  });
});

describe('#3 正しい daypartStarts は残る（loadState）', () => {
  it.each([
    ['5・10・20', { morning: 5, noon: 10, night: 20 }],
    ['朝0時 0・11・17', { morning: 0, noon: 11, night: 17 }],
  ])('#3 %s', (_label, daypartStarts) => {
    const s = loadState(storageWith({ daypartStarts }), NOW);

    expect(s.prefs.daypartStarts).toEqual(daypartStarts);
    expect(s.prefs).toEqual({ ...PREFS, daypartStarts });
    expect(s.items).toEqual(ITEMS);
  });
});

describe('#3 変な daypartStarts は欄ごと捨てる（loadState）', () => {
  it.each(BAD_VALUES)('#3 %s → daypartStarts なし。ほかの設定・項目・データは残り、退避キーも作らない', (_label, daypartStarts) => {
    const storage = storageWith({ daypartStarts });

    const s = loadState(storage, NOW);

    expect(s.prefs).not.toHaveProperty('daypartStarts');
    expect(s.prefs).toEqual(PREFS);
    expect(s.prefs.dayStartHour).toBe(5);
    expect(s.items).toEqual(ITEMS);
    // daypartStarts が無い同じデータを読んだときと、状態全体が同じ
    expect(s).toEqual(loadState(storageWith(), NOW));
    expect(storage.keys()).toEqual([STORAGE_KEY]);
  });
});

describe('#3 バックアップの読み込み（parseStateValue）も同じ', () => {
  it('#3 daypartStarts の無いデータは持たないまま読む', () => {
    const s = parseStateValue(dataWith());
    expect(s).not.toBeNull();
    expect(s?.prefs).not.toHaveProperty('daypartStarts');
    expect(s?.prefs).toEqual(PREFS);
    expect(s?.items).toEqual(ITEMS);
  });

  it('#3 正しい daypartStarts（5・10・20）は残る', () => {
    const s = parseStateValue(dataWith({ daypartStarts: { morning: 5, noon: 10, night: 20 } }));
    expect(s).not.toBeNull();
    expect(s?.prefs.daypartStarts).toEqual({ morning: 5, noon: 10, night: 20 });
    expect(s?.items).toEqual(ITEMS);
  });

  it.each(BAD_VALUES)('#3 %s → daypartStarts だけ捨て、ほかの設定・項目は残る', (_label, daypartStarts) => {
    const s = parseStateValue(dataWith({ daypartStarts }));
    expect(s).not.toBeNull();
    expect(s?.prefs).not.toHaveProperty('daypartStarts');
    expect(s?.prefs).toEqual(PREFS);
    expect(s?.items).toEqual(ITEMS);
    expect(s?.logs).toEqual(LOGS);
    expect(s).toEqual(parseStateValue(dataWith()));
  });
});
