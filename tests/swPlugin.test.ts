// @vitest-environment node
// （Service Worker は画面を持たないため、Node の Request（cache: 'reload' を保持する）で動かす。happy-dom の Request は cache を持たない）
import { describe, it, expect, vi } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import vm from 'node:vm';
import { precacheList, renderSw } from '../scripts/swPlugin';

// 段階2：Service Worker（オフライン用キャッシュ）のテスト（承認済みテスト項目 #4 のビルド側・#5）
// scripts/swPlugin.ts の純粋関数と、src/pwa/sw.js（テンプレート）に一覧と版を埋めたものを node:vm で動かして確かめる。

describe('precacheList（キャッシュに入れるファイルの一覧）', () => {
  // #4 オフラインで開くには、ビルドした全ファイルが一覧に入っている必要がある
  it('#4 先頭は ./、あとは重複なく辞書順。sw.js と .map は除く', () => {
    expect(
      precacheList([
        'index.html',
        'assets/index-abc.js',
        'assets/index-abc.js.map',
        'sw.js',
        'manifest.webmanifest',
        'assets/index-abc.js',
        'icons/icon-192.png',
        'assets/index-def.css',
      ]),
    ).toEqual(['./', 'assets/index-abc.js', 'assets/index-def.css', 'icons/icon-192.png', 'index.html', 'manifest.webmanifest']);
  });

  it('#4 ファイルが無くても ./ だけは入る', () => {
    expect(precacheList([])).toEqual(['./']);
  });
});

describe('renderSw（テンプレートに一覧と版を埋める）', () => {
  // #5 キャッシュ名に版が入るので、版の置き換え漏れがあると古いキャッシュを見分けられない
  it('#5 self.__PRECACHE__ を一覧の JSON に、__VERSION__ を版に、全箇所置き換える', () => {
    const template = [
      'const PRECACHE = self.__PRECACHE__;',
      'const AGAIN = self.__PRECACHE__;',
      "const VERSION = '__VERSION__';",
      "const NAME = 'yaruzo-list-' + '__VERSION__';",
    ].join('\n');

    expect(renderSw(template, ['./', 'index.html', 'a"b.js'], 'v2')).toBe(
      [
        'const PRECACHE = ["./","index.html","a\\"b.js"];',
        'const AGAIN = ["./","index.html","a\\"b.js"];',
        "const VERSION = 'v2';",
        "const NAME = 'yaruzo-list-' + 'v2';",
      ].join('\n'),
    );
  });
});

// ---- src/pwa/sw.js を動かすための偽物 ----

type Handler = (event: unknown) => unknown;

function runSw(cacheKeys: string[]) {
  const template = readFileSync(resolve(process.cwd(), 'src/pwa/sw.js'), 'utf8');
  const code = renderSw(template, ['./', 'index.html'], 'v2');

  const handlers: Record<string, Handler[]> = {};
  const cache = {
    addAll: vi.fn(async (_urls: string[]) => {}),
    put: vi.fn(async () => {}),
    match: vi.fn(async () => undefined),
  };
  const caches = {
    keys: vi.fn(async () => [...cacheKeys]),
    delete: vi.fn(async (_name: string) => true),
    open: vi.fn(async (_name: string) => cache),
    match: vi.fn(async () => undefined),
  };
  const self = {
    addEventListener: (type: string, handler: Handler) => {
      (handlers[type] ??= []).push(handler);
    },
    skipWaiting: vi.fn(async () => {}),
    clients: { claim: vi.fn(async () => {}) },
    location: { origin: 'http://localhost', href: 'http://localhost/yaruzo-list/sw.js' },
    registration: { scope: 'http://localhost/yaruzo-list/' },
    caches,
  };
  const context = vm.createContext({ self, caches, fetch: vi.fn(), URL, Response, Request, console });
  vm.runInContext(code, context);

  /** handler を呼び、waitUntil に渡された Promise をすべて待つ */
  async function fire(type: string): Promise<void> {
    const waits: unknown[] = [];
    const event = {
      waitUntil(p: unknown) {
        waits.push(p);
      },
    };
    const list = handlers[type] ?? [];
    expect(list.length).toBeGreaterThan(0);
    for (const h of list) await h(event);
    await Promise.all(waits);
  }

  return { fire, caches, cache, self };
}

describe('#5 Service Worker：古いキャッシュの削除（activate）', () => {
  it('#5 yaruzo-list- で始まる今の版以外だけを消す（他アプリのキャッシュ・今の版は消さない）', async () => {
    const sw = runSw(['yaruzo-list-v1', 'yaruzo-list-v2', 'neko-wakai-v1', 'other']);

    await sw.fire('activate');

    expect(sw.caches.delete.mock.calls.map((c) => c[0])).toEqual(['yaruzo-list-v1']);
  });

  it('#5 接頭辞が完全に一致するものだけが対象（yaruzo-listing-・途中に yaruzo-list- を含む名前は消さない）', async () => {
    const sw = runSw([
      'yaruzo-list-v0',
      'yaruzo-listing-v1',
      'yaruzo-list-v2',
      'sakuichi-yaruzo-list-v1',
      'yaruzo-list-old',
      'neko-wakai-v2',
    ]);

    await sw.fire('activate');

    expect(sw.caches.delete.mock.calls.map((c) => c[0]).sort()).toEqual(['yaruzo-list-old', 'yaruzo-list-v0']);
  });

  it('#5 今の版しか無ければ何も消さない', async () => {
    const sw = runSw(['yaruzo-list-v2', 'neko-wakai-v1']);

    await sw.fire('activate');

    expect(sw.caches.delete).not.toHaveBeenCalled();
  });

  it('#5 activate で clients.claim() を呼ぶ', async () => {
    const sw = runSw(['yaruzo-list-v2']);

    await sw.fire('activate');

    expect(sw.self.clients.claim).toHaveBeenCalledTimes(1);
  });
});

describe('#5 Service Worker：キャッシュの作成（install）', () => {
  it('#5 キャッシュ名 yaruzo-list-<版> を開き、一覧のファイルをすべて入れ、skipWaiting() を呼ぶ', async () => {
    const sw = runSw([]);

    await sw.fire('install');

    expect(sw.caches.open.mock.calls.map((c) => c[0])).toEqual(['yaruzo-list-v2']);
    // ブラウザの一時保存（HTTP キャッシュ）の古い中身を取り込まないよう、必ずサーバーから取り直す（cache: 'reload'）
    expect(sw.cache.addAll).toHaveBeenCalledTimes(1);
    const reqs = sw.cache.addAll.mock.calls[0][0] as unknown as Request[];
    expect(reqs.map((r) => [r.url, r.cache])).toEqual([
      ['http://localhost/yaruzo-list/', 'reload'],
      ['http://localhost/yaruzo-list/index.html', 'reload'],
    ]);
    expect(sw.self.skipWaiting).toHaveBeenCalledTimes(1);
  });
});
