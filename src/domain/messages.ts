// あいさつの文言（要件 4章の方針：褒める・受け入れる。責める言葉は使わない）。
import type { Scene } from './visits';

export function greeting(scene: Scene, streak: number): { text: string; sub: string } {
  switch (scene) {
    case 'first':
      return { text: 'はじめまして。やりたいこと、一緒に進めていきましょう', sub: `連続${streak}日目` };
    case 'daily':
      return { text: '今日も来てくれましたね。いい調子です', sub: `連続${streak}日目` };
    case 'return':
      return { text: 'おかえりなさい。ちゃんと続いてますよ', sub: `連続${streak}日目` };
    case 'restart':
      return { text: 'お待ちしていました。今日は1つ眺めるだけでも十分です', sub: '新しい連続記録のスタートです' };
  }
}
