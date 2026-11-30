// 共有で開かれたときの引数（?title=&text=&url=）を読み取る（要件6章：Android の共有先）。
import { isLinkableUrl, splitTitleAndUrl } from './bulkParse';

export function parseShareParams(search: string): { title: string; url?: string } | null {
  const q = new URLSearchParams(search.startsWith('?') ? search.slice(1) : search);
  const titleParam = (q.get('title') ?? '').trim();
  const text = (q.get('text') ?? '').trim();
  const urlParam = (q.get('url') ?? '').trim();

  const fromText = splitTitleAndUrl(text);
  const url = isLinkableUrl(urlParam) ? urlParam : fromText.url;
  const textRest = fromText.url ? (fromText.title === fromText.url ? '' : fromText.title) : text;
  const title = titleParam || textRest || url || '';
  if (!title) return null;
  return url ? { title, url } : { title };
}
