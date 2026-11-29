// テスト用の Storage 互換の偽物。setItem / removeItem / clear の呼び出しを記録する。
export class FakeStorage implements Storage {
  private map = new Map<string, string>();
  readonly calls: { method: 'setItem' | 'removeItem' | 'clear'; key?: string }[] = [];

  constructor(initial: Record<string, string> = {}) {
    for (const [k, v] of Object.entries(initial)) this.map.set(k, v);
  }

  get length(): number {
    return this.map.size;
  }

  key(index: number): string | null {
    return Array.from(this.map.keys())[index] ?? null;
  }

  getItem(key: string): string | null {
    return this.map.has(key) ? (this.map.get(key) as string) : null;
  }

  setItem(key: string, value: string): void {
    this.calls.push({ method: 'setItem', key });
    this.map.set(key, String(value));
  }

  removeItem(key: string): void {
    this.calls.push({ method: 'removeItem', key });
    this.map.delete(key);
  }

  clear(): void {
    this.calls.push({ method: 'clear' });
    this.map.clear();
  }

  keys(): string[] {
    return Array.from(this.map.keys());
  }

  [name: string]: unknown;
}
