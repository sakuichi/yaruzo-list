import { describe, it, expect } from 'vitest';
import { BACKUP_FORMAT, makeBackup, readBackup, type BackupPhoto } from '../src/domain/backup';
import { STORAGE_KEY, initialState, loadState, parseStateValue } from '../src/state/store';
import type { AppState } from '../src/domain/types';
import { FakeStorage } from './helpers/fakeStorage';

// 設計 24：バックアップ（書き出し・読み込み）の純粋関数 src/domain/backup.ts と、store の parseStateValue。
// 承認済みテスト項目 #1（makeBackup → readBackup → parseStateValue の往復で、状態と写真が元どおり。exportedAt は now）、
// #2（readBackup の判定すべて。parseStateValue：形の違うものは null、古い形は初期値で補う）。

const NOW = new Date(2026, 11, 1, 10, 0, 0);
/** 端末の暦で、その日の正午（1日の区切りやタイムゾーンに左右されない日付にするため） */
const noonIso = (y: number, m: number, d: number): string => new Date(y, m - 1, d, 12, 0, 0).toISOString();

/** すべての欄に値の入った状態（項目・記録（photoId 付きも）・テーマ・歩み・やらないこと・開いた日・設定） */
function fullState(): AppState {
  return {
    version: 1,
    items: [
      {
        id: 'a',
        title: '本を読む',
        tags: ['読書', '散歩'],
        url: 'https://example.com/a',
        memo: '駅前の本屋で\n2冊目から',
        area: 'private',
        size: 'short',
        active: true,
        createdAt: '2026-11-01T01:00:00.000Z',
        when: 'any',
        lastDoneAt: noonIso(2026, 11, 30),
        lastCompleteKind: 'repeat',
      },
      {
        id: 'b',
        title: '資料を作る',
        tags: [],
        noShare: true,
        area: 'work',
        size: 'long',
        minutes: 45,
        active: false,
        createdAt: '2026-11-02T01:00:00.000Z',
        when: 'weekday',
        lastDoneAt: noonIso(2026, 11, 29),
        lastCompleteKind: 'once',
      },
    ],
    logs: [
      { id: 'l1', itemId: 'b', titleSnapshot: '資料を作る', size: 'long', minutes: 45, doneAt: noonIso(2026, 11, 29), kind: 'once' },
      { id: 'l2', itemId: 'a', titleSnapshot: '本を読む', size: 'short', doneAt: noonIso(2026, 11, 30), kind: 'repeat', photoId: 'p1' },
    ],
    themes: [
      { id: 'w1', area: 'work', text: '定時で帰る' },
      { id: 'p1', area: 'private', text: '毎日歩く' },
    ],
    themeLog: [
      { area: 'work', text: '早く寝る', from: '2026-11-01', to: '2026-11-19' },
      { area: 'work', text: '定時で帰る', from: '2026-11-20' },
    ],
    avoids: [
      { id: 'v1', title: '二度寝', createdAt: '2026-11-01T01:00:00.000Z', share: true, days: ['2026-11-29', '2026-11-30'] },
      { id: 'v2', title: '間食', createdAt: '2026-11-02T01:00:00.000Z', graduatedAt: '2026-11-28T03:00:00.000Z', days: ['2026-11-27'] },
    ],
    visit: { days: ['2026-11-28', '2026-11-29', '2026-11-30'] },
    prefs: {
      area: 'work',
      sizeFilter: 'long',
      sort: 'created',
      lastArea: 'work',
      lastSize: 'long',
      dockOpen: false,
      palette: 'forest',
      installGuideDone: true,
      collapsed: { short: true, long: false },
      dayStartHour: 6,
      weekStart: 0,
      themeBarCollapsed: false,
      offDay: '2026-11-30',
      recentTags: ['散歩'],
      tutorialDone: true,
      checkHintDone: true,
      shareWorkOn: true,
      shareMode: 'both',
      favoriteTags: [],
      origin: 'tokyo',
      lastBackupAt: '2026-11-15T03:00:00.000Z',
    },
  };
}

const PHOTOS: BackupPhoto[] = [
  { id: 'p1', createdAt: '2026-11-30T03:00:00.000Z', type: 'image/jpeg', full: '/9j/4AAQSkZJRgABAQ==', thumb: '/9j/2wBDAAMCAg==' },
  { id: 'p9', createdAt: '2026-11-20T03:00:00.000Z', type: 'image/jpeg', full: 'AAECAwQ=', thumb: 'BQYH' },
];

/** readBackup に渡す、正しい形のファイルの中身（over で欄を差し替える。値に undefined を渡すとその欄を持たない） */
function file(over: Record<string, unknown> = {}): string {
  const base: Record<string, unknown> = {
    app: 'yaruzo-list',
    format: 1,
    exportedAt: '2026-12-01T01:00:00.000Z',
    data: fullState(),
    photos: PHOTOS,
  };
  for (const [k, v] of Object.entries(over)) {
    if (v === undefined) delete base[k];
    else base[k] = v;
  }
  return JSON.stringify(base);
}

// ---- #1 往復 ----

describe('#1 makeBackup → readBackup → parseStateValue の往復', () => {
  it('#1 BACKUP_FORMAT は 1', () => {
    expect(BACKUP_FORMAT).toBe(1);
  });

  it('#1 makeBackup の文字列は { app, format: 1, exportedAt: now の ISO, data: 状態, photos } の JSON', () => {
    const state = fullState();

    const text = makeBackup(state, PHOTOS, NOW);

    expect(JSON.parse(text)).toEqual({
      app: 'yaruzo-list',
      format: 1,
      exportedAt: NOW.toISOString(),
      data: JSON.parse(JSON.stringify(state)),
      photos: PHOTOS,
    });
  });

  it('#1 状態（項目・記録（photoId 付きも）・テーマ・歩み・やらないこと・開いた日・設定（lastBackupAt も））と写真が元どおり。exportedAt は now', () => {
    const state = fullState();

    const r = readBackup(makeBackup(state, PHOTOS, NOW));

    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.exportedAt).toBe(NOW.toISOString());
    expect(r.photos).toEqual(PHOTOS);
    const back = parseStateValue(r.data);
    expect(back).toEqual(fullState());
    expect(back?.logs[1].photoId).toBe('p1');
    expect(back?.items[1].noShare).toBe(true);
    expect(back?.avoids[0].share).toBe(true);
    expect(back?.prefs.offDay).toBe('2026-11-30');
    expect(back?.prefs.lastBackupAt).toBe('2026-11-15T03:00:00.000Z');
  });

  it('#1 写真を含めない（photos: []）ときも往復でき、photos は []', () => {
    const r = readBackup(makeBackup(fullState(), [], NOW));

    expect(r).toEqual({ ok: true, data: JSON.parse(JSON.stringify(fullState())), photos: [], exportedAt: NOW.toISOString() });
    expect(parseStateValue((r as { data: unknown }).data)).toEqual(fullState());
  });

  it('#1 初期状態も往復で元どおり', () => {
    const r = readBackup(makeBackup(initialState(), [], NOW));

    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(parseStateValue(r.data)).toEqual(initialState());
  });
});

// ---- #2 readBackup の判定 ----

describe('#2 readBackup：JSON として読めない → broken', () => {
  it.each([
    ['空の文字列', ''],
    ['途中で切れた JSON', '{"app":"yaruzo-list","format":1'],
    ['ただのテキスト', 'やるぞリストのメモ'],
  ])('#2 %s → broken', (_label, text) => {
    expect(readBackup(text)).toEqual({ ok: false, reason: 'broken' });
  });
});

describe('#2 readBackup：オブジェクトでない・app が yaruzo-list でない → not-backup', () => {
  it.each([
    ['null', 'null'],
    ['数', '1'],
    ['文字列', '"yaruzo-list"'],
    ['true', 'true'],
    ['配列', JSON.stringify([{ app: 'yaruzo-list', format: 1 }])],
  ])('#2 %s → not-backup', (_label, text) => {
    expect(readBackup(text)).toEqual({ ok: false, reason: 'not-backup' });
  });

  it.each([
    ['app が無い', undefined],
    ['別のアプリ', 'other-app'],
    ['大文字違い', 'Yaruzo-list'],
    ['数', 1],
    ['null', null],
  ])('#2 %s → not-backup', (_label, app) => {
    expect(readBackup(file({ app }))).toEqual({ ok: false, reason: 'not-backup' });
  });

  it('#2 app が違えば、format が新しくても not-backup（app を先に見る）', () => {
    expect(readBackup(file({ app: 'other-app', format: 2 }))).toEqual({ ok: false, reason: 'not-backup' });
  });
});

describe('#2 readBackup：format が BACKUP_FORMAT より大きい数 → newer', () => {
  it.each([2, 10])('#2 format %s → newer', (format) => {
    expect(readBackup(file({ format }))).toEqual({ ok: false, reason: 'newer' });
  });

  it('#2 format が新しければ、ほかの欄（exportedAt・photos）の形が違っても newer（新しい形式は中身の形が変わりうるため）', () => {
    expect(readBackup(file({ format: 2, exportedAt: undefined, photos: undefined }))).toEqual({ ok: false, reason: 'newer' });
  });
});

describe('#2 readBackup：format が 1 でない → broken', () => {
  it.each([
    ['無い', undefined],
    ['文字列 "1"', '1'],
    ['0', 0],
    ['-1', -1],
    ['null', null],
    ['true', true],
  ])('#2 format が %s → broken', (_label, format) => {
    expect(readBackup(file({ format }))).toEqual({ ok: false, reason: 'broken' });
  });
});

describe('#2 readBackup：exportedAt が日時として読める文字列でない → broken', () => {
  it.each([
    ['無い', undefined],
    ['空の文字列', ''],
    ['日時でない文字列', 'きのう'],
    ['数', 1764550800000],
    ['null', null],
  ])('#2 exportedAt が %s → broken', (_label, exportedAt) => {
    expect(readBackup(file({ exportedAt }))).toEqual({ ok: false, reason: 'broken' });
  });
});

describe('#2 readBackup：photos の形が違う → broken', () => {
  it.each([
    ['無い', undefined],
    ['null', null],
    ['オブジェクト', {}],
    ['文字列', 'p1'],
  ])('#2 photos が %s（配列でない）→ broken', (_label, photos) => {
    expect(readBackup(file({ photos }))).toEqual({ ok: false, reason: 'broken' });
  });

  const P = PHOTOS[0];
  it.each([
    ['null', null],
    ['文字列', 'p1'],
    ['id が数', { ...P, id: 1 }],
    ['id が空', { ...P, id: '' }],
    ['id が無い', { createdAt: P.createdAt, type: P.type, full: P.full, thumb: P.thumb }],
    ['createdAt が無い', { id: P.id, type: P.type, full: P.full, thumb: P.thumb }],
    ['createdAt が数', { ...P, createdAt: 1 }],
    ['type が無い', { id: P.id, createdAt: P.createdAt, full: P.full, thumb: P.thumb }],
    ['type が null', { ...P, type: null }],
    ['full が空', { ...P, full: '' }],
    ['full が無い', { id: P.id, createdAt: P.createdAt, type: P.type, thumb: P.thumb }],
    ['full が数', { ...P, full: 1 }],
    ['thumb が無い', { id: P.id, createdAt: P.createdAt, type: P.type, full: P.full }],
    ['thumb が配列', { ...P, thumb: [] }],
  ])('#2 photos の中に形の違うもの（%s）が1つでもあれば broken（ほかが正しくても）', (_label, bad) => {
    expect(readBackup(file({ photos: [PHOTOS[1], bad] }))).toEqual({ ok: false, reason: 'broken' });
  });
});

describe('#2 readBackup：読めたとき', () => {
  it('#2 data・photos・exportedAt をそのまま返す', () => {
    expect(readBackup(file())).toEqual({
      ok: true,
      data: JSON.parse(JSON.stringify(fullState())),
      photos: PHOTOS,
      exportedAt: '2026-12-01T01:00:00.000Z',
    });
  });

  it.each([
    ['形の違う状態', { version: 2, items: 'x' }],
    ['文字列', 'なかみ'],
    ['null', null],
  ])('#2 data は中身を見ずにそのまま返す（%s でも ok）', (_label, data) => {
    expect(readBackup(file({ data }))).toEqual({ ok: true, data, photos: PHOTOS, exportedAt: '2026-12-01T01:00:00.000Z' });
  });

  it('#2 photos が [] でも ok', () => {
    expect(readBackup(file({ photos: [] }))).toEqual({
      ok: true,
      data: JSON.parse(JSON.stringify(fullState())),
      photos: [],
      exportedAt: '2026-12-01T01:00:00.000Z',
    });
  });
});

// ---- #2 parseStateValue ----

const ITEM = { id: 'a', title: '本を読む', tags: [], area: 'private', size: 'short', active: true, createdAt: '2026-11-01T01:00:00.000Z', when: 'any' };
const LOG = { id: 'l1', itemId: 'a', titleSnapshot: '本を読む', size: 'short', doneAt: noonIso(2026, 11, 30), kind: 'repeat' };

describe('#2 parseStateValue：形の違うものは null', () => {
  it.each([
    ['null', null],
    ['文字列', 'なかみ'],
    ['数', 1],
    ['配列', [ITEM]],
    ['version が 2', { version: 2, items: [ITEM], logs: [LOG] }],
    ['version が無い', { items: [ITEM], logs: [LOG] }],
    ['version が文字列 "1"', { version: '1', items: [ITEM], logs: [LOG] }],
    ['items が配列でない（オブジェクト）', { version: 1, items: {}, logs: [LOG] }],
    ['items が無い', { version: 1, logs: [LOG] }],
    ['logs が配列でない（null）', { version: 1, items: [ITEM], logs: null }],
    ['形の違う項目（title が無い）', { version: 1, items: [ITEM, { ...ITEM, id: 'b', title: undefined }], logs: [LOG] }],
    ['形の違う項目（area が変）', { version: 1, items: [{ ...ITEM, area: 'home' }], logs: [] }],
    ['形の違う記録（kind が変）', { version: 1, items: [ITEM], logs: [{ ...LOG, kind: 'twice' }] }],
    ['形の違う記録（doneAt が無い）', { version: 1, items: [ITEM], logs: [{ ...LOG, doneAt: undefined }] }],
  ])('#2 %s → null', (_label, v) => {
    expect(parseStateValue(JSON.parse(JSON.stringify(v)) as unknown)).toBeNull();
  });
});

describe('#2 parseStateValue：古い形（欄が足りない）は初期値で補う', () => {
  it('#2 version・items・logs だけのデータ → テーマ・歩み・やらないことは []、開いた日は記録の日、設定は既定値（チュートリアル済み扱い）', () => {
    const v = { version: 1, items: [ITEM], logs: [LOG] };

    const s = parseStateValue(v);

    const d = initialState().prefs;
    expect(s).toEqual({
      version: 1,
      items: [ITEM],
      logs: [LOG],
      themes: [],
      themeLog: [],
      avoids: [],
      visit: { days: ['2026-11-30'] },
      prefs: { ...d, tutorialDone: true, checkHintDone: true },
    });
    expect(s?.prefs.lastBackupAt).toBeUndefined();
  });

  it('#2 保存データの読み込み（loadState）と同じ結果になる（古い形・変な欄を含むデータ）', () => {
    const v = {
      version: 1,
      items: [{ ...ITEM, memo: '   ', noShare: 'yes' }],
      logs: [{ ...LOG, photoId: '' }],
      avoids: 'x',
      prefs: { palette: 'rainbow', dayStartHour: 30, shareMode: 'video', recentTags: ['散歩'] },
    };

    const s = parseStateValue(v);

    expect(s).toEqual(loadState(new FakeStorage({ [STORAGE_KEY]: JSON.stringify(v) }), NOW));
    expect(s?.items).toEqual([ITEM]);
    expect(s?.logs).toEqual([LOG]);
    expect(s?.avoids).toEqual([]);
    expect(s?.prefs.palette).toBe('standard');
    expect(s?.prefs.dayStartHour).toBe(4);
    expect(s?.prefs.shareMode).toBe('text');
    expect(s?.prefs.recentTags).toEqual(['散歩']);
  });
});
