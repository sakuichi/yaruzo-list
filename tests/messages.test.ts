import { describe, it, expect } from 'vitest';
import { greeting } from '../src/domain/messages';
import type { Scene } from '../src/domain/visits';

// 設計案 14：段階5 ログボ（要件 V-4・V-5・あいさつ文言の方針）。承認済みテスト項目 #3（あいさつの文言）。

describe('#3 greeting：場面ごとの本文と小さな文', () => {
  it('#3 first（初めて）', () => {
    expect(greeting('first', 1)).toEqual({ text: 'はじめまして。やりたいこと、一緒に進めていきましょう', sub: '連続1日目' });
  });

  it('#3 daily（前日も来た）。小さな文は連続日数', () => {
    expect(greeting('daily', 12)).toEqual({ text: '今日も来てくれましたね。いい調子です', sub: '連続12日目' });
  });

  it('#3 return（おやすみ1〜2日）。小さな文は連続日数', () => {
    expect(greeting('return', 3)).toEqual({ text: 'おかえりなさい。ちゃんと続いてますよ', sub: '連続3日目' });
  });

  it('#3 restart（3日以上あいた）。小さな文は「新しい連続記録のスタートです」', () => {
    expect(greeting('restart', 1)).toEqual({
      text: 'お待ちしていました。今日は1つ眺めるだけでも十分です',
      sub: '新しい連続記録のスタートです',
    });
  });
});

describe('#3 greeting：責める言葉を含まない', () => {
  const scenes: Scene[] = ['first', 'daily', 'return', 'restart'];

  it.each(scenes)('#3 %s の本文・小さな文に「サボ」「途切れ」が無い', (scene) => {
    for (const streak of [0, 1, 2, 30]) {
      const { text, sub } = greeting(scene, streak);
      for (const s of [text, sub]) {
        expect(s).not.toContain('サボ');
        expect(s).not.toContain('途切れ');
      }
    }
  });
});
