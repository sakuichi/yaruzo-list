// 画像カードを描く（要件 S-6。21章の決めごと F）。canvas に描いて 1080×1350 の PNG にする。
// 文字は端末の文字で描き、外部のフォントは読み込まない。色は今の配色（CSS の変数）を使い、分野は色の帯と文字の印の両方で示す（N-11）。
import type { CardContent } from '../domain/shareCard';
import { stampPaths } from './stampArt';

export const CARD_W = 1080;
export const CARD_H = 1350;
const FONT = '"Hiragino Sans", "Hiragino Kaku Gothic ProN", "Yu Gothic UI", "Meiryo", system-ui, sans-serif';
const PAD = 84;

const AREA_LABEL = { work: '仕事・学校', private: 'プライベート', avoid: 'やらないこと' } as const;

/** 今の配色の色を CSS の変数から読む */
function colors() {
  const cs = getComputedStyle(document.documentElement);
  const v = (name: string, fallback: string) => cs.getPropertyValue(name).trim() || fallback;
  return {
    paper: v('--paper', '#ffffff'),
    ground: v('--ground', '#f1f3f6'),
    ink: v('--ink', '#262a31'),
    mute: v('--mute', '#6c7380'),
    area: {
      work: { line: v('--work-line', '#1f7a8c'), soft: v('--work-soft', '#edf4f6'), ink: v('--work-ink', '#1e7788') },
      private: { line: v('--priv-line', '#d2811b'), soft: v('--priv-soft', '#fdf6ed'), ink: v('--priv-ink', '#9e6012') },
      avoid: { line: v('--ink', '#262a31'), soft: v('--ground', '#f1f3f6'), ink: v('--ink', '#262a31') },
    },
  };
}

/** 幅に収まらない文字は「…」で切る */
function fit(ctx: CanvasRenderingContext2D, text: string, width: number): string {
  if (ctx.measureText(text).width <= width) return text;
  const chars = [...text];
  while (chars.length > 0 && ctx.measureText(chars.join('') + '…').width > width) chars.pop();
  return chars.join('') + '…';
}

function roundRect(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

/** 描けなかったとき（canvas のメモリ不足など）は失敗の Promise を返す */
export function drawShareCard(content: CardContent): Promise<Blob> {
  try {
    return Promise.resolve(draw(content));
  } catch (e) {
    return Promise.reject(e);
  }
}

function draw(content: CardContent): Blob {
  const canvas = document.createElement('canvas');
  canvas.width = CARD_W;
  canvas.height = CARD_H;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('画像を描けませんでした');
  const c = colors();
  const inner = CARD_W - PAD * 2;

  ctx.fillStyle = c.paper;
  ctx.fillRect(0, 0, CARD_W, CARD_H);
  ctx.textBaseline = 'alphabetic';

  // 見出しと日付
  ctx.fillStyle = c.ink;
  ctx.font = `700 68px ${FONT}`;
  ctx.fillText(content.title, PAD, PAD + 68);
  ctx.fillStyle = c.mute;
  ctx.font = `400 40px ${FONT}`;
  ctx.fillText(content.date, PAD, PAD + 68 + 64);

  if (content.stamp) drawStamp(ctx, content.stamp, CARD_W - PAD - 95, PAD + 82, 166);

  // やったことの行（左に分野の色の帯、薄い分野の色の背景、右に分野の文字）
  const rowH = 82;
  const gap = 12;
  let y = PAD + 170;
  for (const line of content.lines) {
    const a = c.area[line.area];
    ctx.fillStyle = a.soft;
    roundRect(ctx, PAD, y, inner, rowH, 16);
    ctx.fill();
    ctx.fillStyle = a.line;
    ctx.fillRect(PAD, y, 10, rowH);
    const label = AREA_LABEL[line.area];
    ctx.font = `700 26px ${FONT}`;
    const labelW = ctx.measureText(label).width;
    ctx.fillStyle = a.ink;
    ctx.fillText(label, PAD + inner - 28 - labelW, y + rowH / 2 + 9);
    ctx.fillStyle = c.ink;
    ctx.font = `500 40px ${FONT}`;
    ctx.fillText(fit(ctx, line.text, inner - 40 - labelW - 56), PAD + 36, y + rowH / 2 + 14);
    y += rowH + gap;
  }
  if (content.more > 0) {
    ctx.fillStyle = c.mute;
    ctx.font = `400 36px ${FONT}`;
    ctx.fillText(`ほか ${content.more}件`, PAD + 36, y + 36);
  }

  // 数字の文と、アプリ名・URL（下にそろえる）
  ctx.strokeStyle = c.ground;
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.moveTo(PAD, CARD_H - PAD - 140);
  ctx.lineTo(CARD_W - PAD, CARD_H - PAD - 140);
  ctx.stroke();
  if (content.stats) {
    ctx.fillStyle = c.ink;
    ctx.font = `700 44px ${FONT}`;
    ctx.fillText(fit(ctx, content.stats, inner), PAD, CARD_H - PAD - 64);
  }
  ctx.fillStyle = c.mute;
  ctx.font = `400 28px ${FONT}`;
  ctx.fillText(fit(ctx, content.footer, inner), PAD, CARD_H - PAD);

  return toPng(canvas);
}

/**
 * その日のスタンプを、はんこのように押す（42章 案1）：二重の丸い枠・絵柄・名前を、絵柄の色で少し傾けて描く。
 * 中心 (cx, cy)・直径 size。やったことの行（PAD + 170 から）には重ならない
 */
function drawStamp(ctx: CanvasRenderingContext2D, stamp: NonNullable<CardContent['stamp']>, cx: number, cy: number, size: number): void {
  const r = size / 2;
  ctx.save();
  ctx.translate(cx, cy);
  ctx.rotate((-12 * Math.PI) / 180);
  ctx.globalAlpha = 0.92; // インクが紙に乗ったように少しだけ透かす
  ctx.strokeStyle = stamp.color;
  ctx.fillStyle = stamp.color;
  ctx.lineWidth = size * 0.035;
  ctx.beginPath();
  ctx.arc(0, 0, r - ctx.lineWidth / 2, 0, Math.PI * 2);
  ctx.stroke();
  ctx.lineWidth = size * 0.012;
  ctx.beginPath();
  ctx.arc(0, 0, r - size * 0.075, 0, Math.PI * 2);
  ctx.stroke();
  // 絵柄（24×24 の線画を、枠の中の少し上に）
  const art = size * 0.5;
  const s = art / 24;
  ctx.save();
  ctx.translate(-art / 2, -art / 2 - size * 0.07);
  ctx.scale(s, s);
  ctx.lineWidth = 1.8;
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  for (const d of stampPaths(stamp.id)) ctx.stroke(new Path2D(d));
  ctx.restore();
  // 名前（「花」など）
  ctx.font = `700 ${Math.round(size * 0.15)}px ${FONT}`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'alphabetic';
  ctx.fillText(stamp.name, 0, size * 0.34);
  ctx.restore();
}

/**
 * canvas を PNG にする。toBlob はブラウザの手が空くまで書き出しを後回しにすることがあり（Chromium）、
 * そのあいだ「シェアする」を押せないままになるため、その場で書き出す toDataURL を使う
 */
function toPng(canvas: HTMLCanvasElement): Blob {
  const url = canvas.toDataURL('image/png');
  const bin = atob(url.slice(url.indexOf(',') + 1));
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
  return new Blob([bytes], { type: 'image/png' });
}
