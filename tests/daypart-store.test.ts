import { describe, it, expect } from 'vitest';
import { STORAGE_KEY, loadState, parseStateValue } from '../src/state/store';
import { FakeStorage } from './helpers/fakeStorage';

// 設計 40：時間帯（朝・昼・夜）。承認済みテスト項目 #6（古いデータ・変な値の読み込み）。
// daypart が 'morning'|'noon'|'night' 以外の値なら欄だけ外して項目は残す。daypart の無い古いデータはそのまま読める。
// localStorage の読み込み（loadState）もバックアップの読み込みも、同じ parseStateValue を通る。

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

/** この機能より前の形の項目（daypart が無い） */
const OLD_ITEMS = [
  { id: 'a', title: '本を読む', tags: ['読書'], area: 'private', size: 'short', active: true, createdAt: '2026-11-01T03:00:00.000Z', when: 'any' },
  { id: 'b', title: '部屋の片付け', tags: [], url: 'https://example.com/b', area: 'private', size: 'long', minutes: 45, active: true, createdAt: '2026-11-02T03:00:00.000Z', when: 'holiday', lastDoneAt: '2026-11-20T03:00:00.000Z', lastCompleteKind: 'repeat' },
];

const LOGS = [
  { id: 'l1', itemId: 'a', titleSnapshot: '本を読む', size: 'short', doneAt: '2026-11-10T03:00:00.000Z', kind: 'once' },
  { id: 'l2', itemId: 'b', titleSnapshot: '部屋の片付け', size: 'long', minutes: 45, doneAt: '2026-11-20T03:00:00.000Z', kind: 'repeat' },
];
const THEMES = [{ id: 't1', area: 'work', text: '資格を取る' }];
const AVOIDS = [{ id: 'v1', title: '夜更かし', createdAt: '2026-11-05T03:00:00.000Z', days: ['2026-11-28'] }];
const VISIT = { days: ['2026-11-28', '2026-11-29'] };

const dataWith = (items: unknown[]) => ({ version: 1, items, logs: LOGS, themes: THEMES, avoids: AVOIDS, visit: VISIT, prefs: PREFS });

function storageWith(items: unknown[]): FakeStorage {
  return new FakeStorage({ [STORAGE_KEY]: JSON.stringify(dataWith(items)) });
}

const BAD_VALUES: [string, unknown][] = [
  ['想定外の文字列 evening', 'evening'],
  ['大文字 Night', 'Night'],
  ['いつでもの any（保存データには入れない値）', 'any'],
  ['空文字', ''],
  ['数 1', 1],
  ['null', null],
  ['true', true],
  ['オブジェクト', { value: 'morning' }],
  ['配列', ['morning']],
];

describe('#6 daypart の無い古いデータ（loadState）', () => {
  it('#6 そのまま読め、どの項目も daypart を持たない。記録・テーマ・やらないこと・開いた日・設定はそのまま。退避キーも作らない', () => {
    const storage = storageWith(OLD_ITEMS);

    const s = loadState(storage, NOW);

    expect(s.items).toEqual(OLD_ITEMS);
    expect(s.items[0]).not.toHaveProperty('daypart');
    expect(s.items[1]).not.toHaveProperty('daypart');
    expect(s.logs).toEqual(LOGS);
    expect(s.themes).toEqual(THEMES);
    expect(s.avoids).toEqual(AVOIDS);
    expect(s.visit).toEqual(VISIT);
    expect(s.prefs).toEqual(PREFS);
    expect(storage.keys()).toEqual([STORAGE_KEY]);
  });
});

describe('#6 正しい daypart（morning・noon・night）はそのまま読む（loadState）', () => {
  it.each(['morning', 'noon', 'night'])('#6 %s', (daypart) => {
    const items = [OLD_ITEMS[0], { ...OLD_ITEMS[1], daypart }];

    const s = loadState(storageWith(items), NOW);

    expect(s.items).toEqual(items);
    expect(s.items[1].daypart).toBe(daypart);
  });
});

describe('#6 変な daypart は欄だけ外して読む（loadState）', () => {
  it.each(BAD_VALUES)('#6 %s → daypart なし。項目自体・ほかの項目・ほかのデータは残り、退避キーも作らない', (_label, daypart) => {
    const storage = storageWith([OLD_ITEMS[0], { ...OLD_ITEMS[1], daypart }]);

    const s = loadState(storage, NOW);

    expect(s.items).toHaveLength(2);
    expect(s.items[0]).toEqual(OLD_ITEMS[0]);
    expect(s.items[1]).toEqual(OLD_ITEMS[1]);
    expect(s.items[1]).not.toHaveProperty('daypart');
    // daypart が無い同じデータを読んだときと、状態全体が同じ
    expect(s).toEqual(loadState(storageWith(OLD_ITEMS), NOW));
    expect(storage.keys()).toEqual([STORAGE_KEY]);
  });
});

describe('#6 バックアップの読み込み（parseStateValue）も同じ', () => {
  it('#6 daypart の無い古いデータはそのまま読める', () => {
    const s = parseStateValue(dataWith(OLD_ITEMS));
    expect(s).not.toBeNull();
    expect(s?.items).toEqual(OLD_ITEMS);
    expect(s?.items[0]).not.toHaveProperty('daypart');
    expect(s?.items[1]).not.toHaveProperty('daypart');
  });

  it('#6 正しい daypart は残る', () => {
    const items = [{ ...OLD_ITEMS[0], daypart: 'morning' }, { ...OLD_ITEMS[1], daypart: 'night' }];
    const s = parseStateValue(dataWith(items));
    expect(s?.items).toEqual(items);
  });

  it.each(BAD_VALUES)('#6 %s → daypart だけ外し、項目は残る', (_label, daypart) => {
    const s = parseStateValue(dataWith([{ ...OLD_ITEMS[0], daypart: 'noon' }, { ...OLD_ITEMS[1], daypart }]));
    expect(s).not.toBeNull();
    expect(s?.items).toHaveLength(2);
    expect(s?.items[0]).toEqual({ ...OLD_ITEMS[0], daypart: 'noon' });
    expect(s?.items[1]).toEqual(OLD_ITEMS[1]);
    expect(s?.items[1]).not.toHaveProperty('daypart');
    expect(s).toEqual(parseStateValue(dataWith([{ ...OLD_ITEMS[0], daypart: 'noon' }, OLD_ITEMS[1]])));
  });
});
