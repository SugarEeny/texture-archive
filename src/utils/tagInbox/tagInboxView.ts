import type { TagInboxItem } from '../../services/api/inboxTagsApi';
import { suggestSplit } from '../tagSplit';
import { matchesNameQuery, type PlatformOption } from '../payments/payeeFilter';

/** 未登録のタグの一覧（`/inbox/tags`）の絞り込みと並びの計算。一覧は 1 回取って画面で絞る */

export interface TagInboxFilters {
  hidden: boolean;
  /** null は全サイト */
  platformId: number | null;
  /** `キャラA(制服)` のように、括弧で分けられる名前だけ */
  bracketOnly: boolean;
  q: string;
}

export function filterTagInbox(
  items: readonly TagInboxItem[],
  { hidden, platformId, bracketOnly, q }: TagInboxFilters
): TagInboxItem[] {
  return items.filter(
    (item) =>
      item.hidden === hidden &&
      (platformId === null || item.platformIds.includes(platformId)) &&
      (!bracketOnly || suggestSplit(item.name) !== null) &&
      matchesNameQuery(item.name, q)
  );
}

/** 決めた行の次に見せる行。最後の行なら 1 つ前。ほかに無ければ null */
export function neighborOf(items: readonly TagInboxItem[], name: string): TagInboxItem | null {
  const index = items.findIndex((item) => item.name === name);
  if (index === -1) return null;
  return items[index + 1] ?? items[index - 1] ?? null;
}

export function tagPlatformOptions(
  items: readonly TagInboxItem[],
  platformNames: ReadonlyMap<number, string>
): PlatformOption[] {
  const used = new Set(items.flatMap((item) => item.platformIds));
  return [...platformNames]
    .filter(([id]) => used.has(id))
    .map(([id, name]) => ({ id, name }))
    .sort((a, b) => a.name.localeCompare(b.name));
}

export const tagCountsLabel = (item: TagInboxItem) =>
  `採録 ${item.collectedCount.toLocaleString()} 件・登録済みの作品 ${item.workCount.toLocaleString()} 件`;
