// タグの入力（入力欄の「＋詳細」と編集画面で共通）。付いているタグ・入力欄・候補を出す（要件 E-5）。
import { MAX_RECENT_TAGS, MAX_TAGS, TAG_PRESETS, normalizeTags } from '../domain/tags';

export interface TagEditor {
  getTags(): string[];
  setTags(tags: string[]): void;
  /** 分野が変わったときなど、候補を出し直す */
  refresh(): void;
}

/** 候補の上限：最近のタグ3つ＋プリセット（多い方の分野の数。今はどちらも8つ） */
const MAX_SUGGESTIONS = MAX_RECENT_TAGS + Math.max(TAG_PRESETS.work.length, TAG_PRESETS.private.length);

/**
 * prefix：data-testid の頭（'entry' または 'detail'）。
 * suggest：入力中の文字と付いているタグから候補を返す。
 */
export function createTagEditor(
  root: HTMLElement,
  prefix: 'entry' | 'detail',
  suggest: (query: string, chosen: string[]) => string[],
): TagEditor {
  let tags: string[] = [];
  root.classList.add('tag-editor');
  root.innerHTML = `
    <div class="tag-row">
      <span class="chips"></span>
      <input type="text" data-testid="${prefix}-tag-input" placeholder="タグ（3つまで）" aria-label="タグ" enterkeyhint="done" autocomplete="off">
    </div>
    <div class="suggest" aria-label="タグの候補"></div>`;
  const chips = root.querySelector('.chips') as HTMLElement;
  const input = root.querySelector('input') as HTMLInputElement;
  const sug = root.querySelector('.suggest') as HTMLElement;

  const paint = () => {
    chips.replaceChildren(
      ...tags.map((t) => {
        const chip = document.createElement('span');
        chip.className = 'chip-tag';
        chip.dataset.testid = `${prefix}-tag`;
        chip.textContent = `#${t}`;
        const rm = document.createElement('button');
        rm.type = 'button';
        rm.dataset.testid = `${prefix}-tag-remove`;
        rm.setAttribute('aria-label', `タグ「${t}」を外す`);
        rm.textContent = '×';
        rm.addEventListener('click', () => {
          tags = tags.filter((x) => x !== t);
          paint();
        });
        chip.append(rm);
        return chip;
      }),
    );
    const full = tags.length >= MAX_TAGS;
    input.hidden = full;
    sug.replaceChildren(
      ...(full ? [] : suggest(input.value, tags).slice(0, MAX_SUGGESTIONS)).map((t) => {
        const b = document.createElement('button');
        b.type = 'button';
        b.className = 'chip';
        b.dataset.testid = 'tag-suggestion';
        b.textContent = t;
        b.addEventListener('click', () => add(t));
        return b;
      }),
    );
  };

  const add = (t: string) => {
    tags = normalizeTags([...tags, t]);
    input.value = '';
    paint();
    if (!input.hidden) input.focus();
  };

  input.addEventListener('input', paint);
  input.addEventListener('keydown', (e) => {
    if (e.key === 'Enter' && !e.isComposing && e.keyCode !== 229) {
      e.preventDefault();
      e.stopPropagation();
      if (input.value.trim()) add(input.value);
    }
  });

  paint();
  return {
    // 入力欄に打って Enter を押していない文字もタグとして含める（書いたものを黙って捨てないため）
    getTags: () => normalizeTags([...tags, input.value]),
    setTags(next) {
      tags = normalizeTags(next);
      input.value = '';
      paint();
    },
    refresh: paint,
  };
}
