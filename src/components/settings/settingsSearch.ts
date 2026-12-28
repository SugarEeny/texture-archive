import { includesKey, toMatchKey } from '@/utils/kanaMatch';
import type { SettingsCategory } from './settingsNavigation';
import { SETTINGS_SEARCH_INDEX } from './settingsSearchIndex';

export interface SettingsSearchResult {
  entryId: string;
  label: string;
  shownBy?: string;
  /** 場所。カテゴリ → 項目 */
  path: string[];
}

function toTerms(query: string): string[] {
  return query.split(/\s+/).filter(Boolean).map(toMatchKey);
}

/**
 * 設定を探す。項目名・説明の言葉・見出し・カテゴリ名のどこかに、空白で区切った言葉が
 * すべて含まれるものを、画面の並び順で返す。`categories` は権限で絞った後のものを渡す。
 */
export function searchSettings(
  categories: SettingsCategory[],
  query: string,
  isAdmin: boolean
): SettingsSearchResult[] {
  const terms = toTerms(query);
  if (terms.length === 0) return [];
  return SETTINGS_SEARCH_INDEX.flatMap((group) => {
    if (group.adminOnly && !isAdmin) return [];
    const category = categories.find((c) => c.entries.some((e) => e.id === group.entryId));
    const entry = category?.entries.find((e) => e.id === group.entryId);
    if (!category || !entry) return [];
    const path = [...new Set([category.label, entry.label])];
    return group.items
      .filter((item) => {
        const key = toMatchKey(
          [item.label, ...(item.words ?? []), group.heading ?? '', ...path].join('\n')
        );
        return terms.every((term) => includesKey(key, term));
      })
      .map(({ label, shownBy }) => ({ entryId: group.entryId, label, shownBy, path }));
  });
}

export interface MatchSegment {
  text: string;
  match: boolean;
}

/** 文字列を、検索の言葉に一致した部分とそれ以外に分ける。画面で強調するために使う */
export function splitByMatch(text: string, query: string): MatchSegment[] {
  const source = text.normalize('NFC');
  const key = toMatchKey(source);
  const hits = new Array<boolean>(source.length).fill(false);
  for (const term of toTerms(query)) {
    for (let at = key.indexOf(term); at !== -1; at = key.indexOf(term, at + term.length)) {
      hits.fill(true, at, at + term.length);
    }
  }
  const segments: MatchSegment[] = [];
  for (let i = 0; i < source.length; i++) {
    const last = segments.at(-1);
    if (last && last.match === hits[i]) last.text += source[i];
    else segments.push({ text: source[i], match: hits[i] });
  }
  return segments;
}
