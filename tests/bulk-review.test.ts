import { describe, it, expect } from 'vitest';
import { parseBulkDetailed, parseBulkSections } from '../src/domain/bulkParse';
import type { Item } from '../src/domain/types';

// 29章 まとめて登録 レビューの指摘（2026-12-02）。
// ① タグの無い行は、タイトルの中の空白（全角スペース・続いた空白）を今までどおり残す（登録済みの判定 B-4 が崩れないように）
// ② 数字だけの「#1」はタグにしない（「#1 会議の準備」のような番号の書き方のため）
// ③ タグの後ろの読点・句点などは取り除く（「#読書、」→ 読書）
// ④ 「#読書#学び」のようにつなげて書いたタグは2つに分ける

const item = (title: string): Item => ({ id: title, title, tags: [], area: 'private', size: 'short', active: true, createdAt: '2026-11-01T00:00:00.000Z', when: 'any' });

describe('① タグの無い行の空白は変えない', () => {
  it('全角スペース入りのタイトルはそのまま。登録済みの項目と同じなら「登録済み」として飛ばす', () => {
    expect(parseBulkDetailed('読書　ノート', []).entries).toEqual([{ title: '読書　ノート' }]);
    const r = parseBulkDetailed('読書　ノート', [item('読書　ノート')]);
    expect(r.entries).toEqual([]);
    expect(r.skippedRegistered).toBe(1);
  });
  it('続いた空白もそのまま（今までと同じ）', () => {
    expect(parseBulkDetailed('a  b', []).entries).toEqual([{ title: 'a  b' }]);
  });
  it('URL つきの行は今までと同じ形（前と後ろをそれぞれ整えて空白1つでつなぐ）', () => {
    expect(parseBulkDetailed('a https://example.com/x b', []).entries).toEqual([{ title: 'a b', url: 'https://example.com/x' }]);
  });
  it('タグを取った跡の空白は1つにする。全角スペースは残す', () => {
    expect(parseBulkDetailed('本を #読書 読む　ゆっくり', []).entries).toEqual([{ title: '本を 読む　ゆっくり', tags: ['読書'] }]);
  });
});

describe('② 数字だけの #はタグにしない', () => {
  it('「#1 会議の準備」は、タイトル「#1 会議の準備」でタグ無し', () => {
    expect(parseBulkDetailed('#1 会議の準備', []).entries).toEqual([{ title: '#1 会議の準備' }]);
  });
  it('全角数字も同じ。数字以外を含むタグ（#2026年）は今までどおりタグ', () => {
    expect(parseBulkDetailed('＃２ 発表', []).entries).toEqual([{ title: '＃２ 発表' }]);
    expect(parseBulkDetailed('振り返り #2026年', []).entries).toEqual([{ title: '振り返り', tags: ['2026年'] }]);
  });
});

describe('③ タグの後ろの句読点は取り除く', () => {
  it('「#読書、」「#学び。」「#健康！」', () => {
    expect(parseBulkDetailed('本 #読書、#学び。 #健康！', []).entries).toEqual([{ title: '本', tags: ['読書', '学び', '健康'] }]);
  });
});

describe('⑤ タグが4つ以上の行は、先頭の3つだけ付け、その行の数を返す（2026-12-02 ユーザーの依頼：省いたときは教える）', () => {
  it('4つ書いた行は先頭の3つ。tagsOver は1', () => {
    const r = parseBulkDetailed('片付ける #a #b #c #d', []);
    expect(r.entries).toEqual([{ title: '片付ける', tags: ['a', 'b', 'c'] }]);
    expect(r.tagsOver).toBe(1);
  });
  it('ちょうど3つ・重なりを除くと3つ以下なら 0', () => {
    expect(parseBulkDetailed('片付ける #a #b #c', []).tagsOver).toBe(0);
    expect(parseBulkDetailed('片付ける #a #b #a #c', []).tagsOver).toBe(0);
  });
  it('飛ばした行（登録済み）は数えない。2つの欄の合計で数える', () => {
    expect(parseBulkDetailed('前から #a #b #c #d', [item('前から')]).tagsOver).toBe(0);
    expect(parseBulkSections('一 #a #b #c #d', '二 #a #b #c #d #e', []).tagsOver).toBe(2);
  });
});

describe('④ つなげて書いたタグは分ける', () => {
  it('「#読書#学び」は読書と学び', () => {
    expect(parseBulkDetailed('本を読む #読書#学び', []).entries).toEqual([{ title: '本を読む', tags: ['読書', '学び'] }]);
  });
});
