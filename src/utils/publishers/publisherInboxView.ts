import { includesMatch } from '../kanaMatch';
import type { PublisherInboxItem } from '../../services/api/inboxPublishersApi';

/** 行ごとの今の選択。`created` は「名前で新しく作った」印 */
export interface PublisherSelection {
  id: number;
  name: string;
  created: boolean;
}

/** 行の状態タグ。`none` = 候補なし。null = 候補と別のものを人が選んだ（印なし） */
export type PublisherRowTag = 'name' | 'alias' | 'confirmed' | 'created' | 'none';

export type SelectionOf = (item: PublisherInboxItem) => PublisherSelection | null;

export interface PublisherFilterOptions {
  showConfirmed: boolean;
  query: string;
  selectionOf: SelectionOf;
}

const isUnconfirmed = (i: PublisherInboxItem) => i.remembered === null;

/** 「確定済みも表示」OFF なら未確定だけ。検索は名前・読み・対応先の名前（かなを区別しない） */
export function filterPublisherRows(
  items: PublisherInboxItem[],
  { showConfirmed, query, selectionOf }: PublisherFilterOptions
): PublisherInboxItem[] {
  const q = query.trim();
  return items.filter((i) => {
    if (!showConfirmed && !isUnconfirmed(i)) return false;
    if (q === '') return true;
    const targetName = selectionOf(i)?.name ?? i.remembered?.name ?? '';
    return [i.name, i.nameReading ?? '', targetName].some((t) => t !== '' && includesMatch(t, q));
  });
}

export function countUnconfirmed(items: PublisherInboxItem[]): number {
  return items.filter(isUnconfirmed).length;
}

/** 未確定で、サーバーが候補を引けなかった行の数 */
export function countNoCandidate(items: PublisherInboxItem[]): number {
  return items.filter((i) => isUnconfirmed(i) && i.candidate === null).length;
}

export interface ConfirmAllTarget {
  item: PublisherInboxItem;
  publisherId: number;
}

/**
 * まとめて確定の対象 = 未確定かつサーバーの candidate がある行。publisherId は今の選択。
 * 候補なしの行は、人が選んだ・作ったものでも含めない（帯の文言「候補なしは含みません」と一致させる）
 */
export function collectConfirmAllTargets(
  items: PublisherInboxItem[],
  selectionOf: SelectionOf
): ConfirmAllTarget[] {
  const targets: ConfirmAllTarget[] = [];
  for (const item of items) {
    if (!isUnconfirmed(item) || item.candidate === null) continue;
    const s = selectionOf(item);
    if (s) targets.push({ item, publisherId: s.id });
  }
  return targets;
}

/** 行の状態タグ */
export function publisherRowTag(
  item: PublisherInboxItem,
  selection: PublisherSelection | null
): PublisherRowTag | null {
  if (item.remembered) return 'confirmed';
  if (selection?.created) return 'created';
  if (selection === null) return item.candidate === null ? 'none' : null;
  if (item.candidate && selection.id === item.candidate.id) return item.candidate.via;
  return null;
}
