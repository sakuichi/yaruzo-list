import { describe, it, expect } from 'vitest';
import { addLog } from '../src/domain/logs';
import type { Item, Log } from '../src/domain/types';

const NOW = new Date(2026, 10, 28, 12, 0, 0);

const item: Item = {
  id: 'item-1',
  title: '部屋の片付け',
  tags: [],
  area: 'private',
  size: 'long',
  active: true,
  createdAt: new Date(2026, 10, 1, 9, 0, 0).toISOString(),
  when: 'any',
};

describe('addLog', () => {
  // #3（記録が1件増える）
  it('#3 記録が1件増え、titleSnapshot・size・doneAt・kind が入る', () => {
    const existing: Log = {
      id: 'log-0',
      itemId: 'other',
      titleSnapshot: '別のこと',
      size: 'short',
      doneAt: new Date(2026, 10, 27, 10, 0, 0).toISOString(),
      kind: 'once',
    };
    const before: Log[] = [existing];
    const after = addLog(before, item, 'repeat', NOW, 'log-1');

    expect(after).toHaveLength(2);
    expect(after.find((l) => l.id === 'log-1')).toEqual({
      id: 'log-1',
      itemId: 'item-1',
      titleSnapshot: '部屋の片付け',
      size: 'long',
      doneAt: NOW.toISOString(),
      kind: 'repeat',
    });
    // 元の配列は変更しない
    expect(before).toEqual([existing]);
  });
});
