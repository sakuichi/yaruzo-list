import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { installSheetKeyboardFix } from '../src/ui/keyboard';

// 不具合（2026-12-02、iPhone のスクリーンショット）：タグの整理のシートで名前の欄を押すと、シートごとキーボードに隠れる。
// 原因：キーボード対策は画面下の入力欄（dock）だけを動かしていて、下から出るシート（.sheet。画面の下に固定）は動かしていなかった。
// 直し方：シートの中の文字の欄を使っているあいだ、キーボードの高さだけシートを上へ動かし、見えている範囲に収まる高さにする（中でスクロール）。
// iPhone のキーボードはテストでは出せないので、見えている範囲（visualViewport）を作り物にして真似る。

class FakeViewport extends EventTarget {
  height = 800;
  offsetTop = 0;
  set(height: number, offsetTop = 0) {
    this.height = height;
    this.offsetTop = offsetTop;
    this.dispatchEvent(new Event('resize'));
  }
}

describe('installSheetKeyboardFix：シートの中の欄を使っているあいだ、シートをキーボードの上へ', () => {
  let vv: FakeViewport;
  let uninstall: () => void;
  let sheet: HTMLElement;
  let input: HTMLInputElement;
  let dockInput: HTMLInputElement;

  beforeEach(() => {
    vv = new FakeViewport();
    document.body.innerHTML =
      '<div class="dock"><input type="text" id="dock-in"></div><div class="sheet"><input type="text" id="sheet-in"><button type="button" id="btn">保存</button></div>';
    sheet = document.querySelector('.sheet') as HTMLElement;
    input = document.getElementById('sheet-in') as HTMLInputElement;
    dockInput = document.getElementById('dock-in') as HTMLInputElement;
    uninstall = installSheetKeyboardFix({ visualViewport: vv, innerHeight: () => 800 });
  });
  afterEach(() => uninstall());

  it('シートの欄を押してキーボードが出たら、キーボードの高さだけ上へ動かし、見えている範囲（少し余白を引く）に収める', () => {
    input.focus();
    vv.set(460);
    expect(sheet.style.transform).toBe('translateY(-340px)');
    expect(sheet.style.maxHeight).toBe('448px'); // 460 − 上の余白 12
    expect(sheet.classList.contains('kb-open')).toBe(true);
  });

  it('見えている範囲が下へずれていれば、その分を引いて動かす', () => {
    input.focus();
    vv.set(460, 100);
    expect(sheet.style.transform).toBe('translateY(-240px)');
  });

  it('キーボードが閉じたら元に戻す', () => {
    input.focus();
    vv.set(460);
    input.blur();
    vv.set(800);
    expect(sheet.style.transform).toBe('');
    expect(sheet.style.maxHeight).toBe('');
    expect(sheet.classList.contains('kb-open')).toBe(false);
  });

  it('シートの外の欄（画面下の入力欄）では、シートは動かさない', () => {
    dockInput.focus();
    vv.set(460);
    expect(sheet.style.transform).toBe('');
  });

  it('シートの中で欄からボタンへフォーカスが移っても、キーボードが出ているあいだは動かしたまま。閉じたら戻す', () => {
    input.focus();
    vv.set(460);
    (document.getElementById('btn') as HTMLButtonElement).focus();
    vv.dispatchEvent(new Event('scroll'));
    expect(sheet.style.transform).toBe('translateY(-340px)');
    vv.set(800);
    expect(sheet.style.transform).toBe('');
  });

  it('外したら元に戻し、そのあとは何もしない', () => {
    input.focus();
    vv.set(460);
    uninstall();
    expect(sheet.style.transform).toBe('');
    vv.set(400);
    expect(sheet.style.transform).toBe('');
    uninstall = () => {};
  });
});
