// 写真の縮小と、撮影場所などの付加情報の除去（要件 P-3・P-4。20章の案D）。
// ライブラリは使わず、canvas に描き直して JPEG にする。描き直した画像には元の EXIF（GPS など）は残らない。
// 向き（EXIF の Orientation）は、ブラウザが画像を読むときに直す（createImageBitmap の imageOrientation: 'from-image'）。
import { fitSize } from '../domain/photos';

export const FULL_MAX = 1280;
export const THUMB_MAX = 240;
const QUALITY = 0.8;

type Source = { image: CanvasImageSource; width: number; height: number; release(): void };

async function decode(file: Blob): Promise<Source> {
  if (typeof createImageBitmap === 'function') {
    try {
      const bmp = await createImageBitmap(file, { imageOrientation: 'from-image' });
      return { image: bmp, width: bmp.width, height: bmp.height, release: () => bmp.close() };
    } catch {
      // 古いブラウザなど：下の img で読む
    }
  }
  const url = URL.createObjectURL(file);
  const img = new Image();
  try {
    img.src = url;
    await img.decode();
  } catch (e) {
    URL.revokeObjectURL(url);
    throw e;
  }
  return { image: img, width: img.naturalWidth, height: img.naturalHeight, release: () => URL.revokeObjectURL(url) };
}

function draw(src: Source, max: number): Promise<Blob> {
  const { width, height } = fitSize(src.width, src.height, max);
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (!ctx) return Promise.reject(new Error('画像を描けませんでした'));
  // 透明な部分（PNG など）が JPEG で黒くならないよう、白で塗ってから描く
  ctx.fillStyle = '#fff';
  ctx.fillRect(0, 0, width, height);
  ctx.drawImage(src.image, 0, 0, width, height);
  return new Promise((resolve, reject) =>
    canvas.toBlob((b) => (b ? resolve(b) : reject(new Error('画像を書き出せませんでした'))), 'image/jpeg', QUALITY),
  );
}

/** 選んだ画像から、本体（長辺1280px以下）とサムネイル（長辺240px以下）の JPEG を作る */
export async function shrinkPhoto(file: Blob): Promise<{ full: Blob; thumb: Blob }> {
  const src = await decode(file);
  try {
    const full = await draw(src, FULL_MAX);
    const thumb = await draw(src, THUMB_MAX);
    return { full, thumb };
  } finally {
    src.release();
  }
}
