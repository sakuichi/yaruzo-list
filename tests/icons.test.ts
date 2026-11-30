import { describe, it, expect } from 'vitest';
import { icons } from '../src/ui/icons';

// ⚙（設定）アイコンの真ん中の丸が、歯車の中心からずれていた不具合の再現テスト。

/** SVG の path（M/L/H/V/Z。大文字・小文字とも）の頂点をすべて返す */
function pathPoints(d: string): [number, number][] {
  const tokens = d.match(/[MLHVZmlhvz]|-?\d*\.?\d+/g) ?? [];
  const pts: [number, number][] = [];
  let x = 0;
  let y = 0;
  let cmd = '';
  let start: [number, number] = [0, 0];
  let i = 0;
  const num = () => Number(tokens[i++]);
  while (i < tokens.length) {
    if (/[A-Za-z]/.test(tokens[i])) cmd = tokens[i++];
    const rel = cmd === cmd.toLowerCase();
    switch (cmd.toUpperCase()) {
      case 'M':
      case 'L': {
        const nx = num();
        const ny = num();
        x = rel ? x + nx : nx;
        y = rel ? y + ny : ny;
        if (cmd.toUpperCase() === 'M') {
          start = [x, y];
          cmd = rel ? 'l' : 'L'; // M のあとに続く座標は L として扱う
        }
        break;
      }
      case 'H': {
        const n = num();
        x = rel ? x + n : n;
        break;
      }
      case 'V': {
        const n = num();
        y = rel ? y + n : n;
        break;
      }
      case 'Z':
        [x, y] = start;
        continue;
      default:
        throw new Error(`未対応の命令: ${cmd}`);
    }
    pts.push([x, y]);
  }
  return pts;
}

describe('⚙ アイコン', () => {
  const doc = new DOMParser().parseFromString(icons.gear(), 'image/svg+xml');
  const d = doc.querySelector('path')!.getAttribute('d')!;
  const circle = doc.querySelector('circle')!;
  const cx = Number(circle.getAttribute('cx'));
  const cy = Number(circle.getAttribute('cy'));
  const pts = pathPoints(d);
  const xs = pts.map((p) => p[0]);
  const ys = pts.map((p) => p[1]);

  it('真ん中の丸が、歯車の外形の中心（上下左右の端の真ん中）にある', () => {
    expect(Math.abs((Math.min(...xs) + Math.max(...xs)) / 2 - cx)).toBeLessThanOrEqual(0.1);
    expect(Math.abs((Math.min(...ys) + Math.max(...ys)) / 2 - cy)).toBeLessThanOrEqual(0.1);
  });

  it('歯車の外形は 24×24 の枠の中心（12, 12）にある', () => {
    expect(cx).toBe(12);
    expect(cy).toBe(12);
  });
});
