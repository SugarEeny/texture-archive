import type { TagSuggestion } from '../../services/api';
import { toMatchKey } from '../kanaMatch';

/**
 * 未登録のタグに似た、登録済みのタグ探し。かな・全角半角・大文字小文字・空白の違いと、
 * 部分一致だけを見る（漢字とかなの読みの違いは分からない）。
 */

export interface TagMatchEntry {
  id: number;
  name: string;
  usageCount: number;
  /** 本名と別名の照合キー */
  keys: string[];
}

export type TagMatchIndex = readonly TagMatchEntry[];

export interface SimilarTag {
  id: number;
  name: string;
  /** 表記の違いだけで、同じ言葉（本名か別名が一致） */
  exact: boolean;
}

/** これより短い言葉は、ほかの言葉に偶然含まれる */
const MIN_PARTIAL_LENGTH = 2;
const LIMIT = 3;

const keyOf = (name: string) => toMatchKey(name.normalize('NFKC')).replace(/\s+/g, '');

/** キーを先に作っておく。一覧の行ごとに全タグと比べるため */
export function buildTagMatchIndex(
  tags: readonly Pick<TagSuggestion, 'id' | 'name' | 'aliases' | 'usageCount'>[]
): TagMatchEntry[] {
  return tags.map(({ id, name, aliases, usageCount }) => ({
    id,
    name,
    usageCount,
    keys: [name, ...aliases].map(keyOf)
  }));
}

/** 近さ。0 = 同じ言葉、正の数 = 部分一致の長さの差、null = 似ていない */
function distanceOf(key: string, query: string): number | null {
  if (key === query) return 0;
  const [short, long] = key.length < query.length ? [key, query] : [query, key];
  if (short.length < MIN_PARTIAL_LENGTH || !long.includes(short)) return null;
  return long.length - short.length;
}

export function findSimilarTags(index: TagMatchIndex, name: string): SimilarTag[] {
  const query = keyOf(name);
  const found: { entry: TagMatchEntry; distance: number }[] = [];
  for (const entry of index) {
    let best: number | null = null;
    for (const key of entry.keys) {
      const distance = distanceOf(key, query);
      if (distance !== null && (best === null || distance < best)) best = distance;
    }
    if (best !== null) found.push({ entry, distance: best });
  }
  return found
    .sort((a, b) => a.distance - b.distance || b.entry.usageCount - a.entry.usageCount)
    .slice(0, LIMIT)
    .map(({ entry, distance }) => ({ id: entry.id, name: entry.name, exact: distance === 0 }));
}
