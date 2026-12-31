// 採録のタグの解決結果 → 画面に出すタグの並び。純関数。
//
// サイトの表記は別名のことがあり、そのまま出すと登録済みのタグが未登録に見えたり、同じタグが
// 表記の数だけ並んだりする。取り込みダイアログ・一括反映・採録の詳細が同じ規則を使う。

import type { CollectedResolved } from '../../../server/helpers/inbox/collectedDtoTypes';

type ResolvedTag = CollectedResolved['resolved']['tags'][number];

export interface CanonicalTag {
  /** 登録済みならマスタの名前、未登録なら届いた表記 */
  name: string;
  /** 登録済みなら 1 件、未登録は [] */
  tagIds: number[];
}

/**
 * 登録済みのタグは本来の名前で 1 つにまとめ（分割した別名は指す先を全部出す）、
 * 未登録は届いた表記のまま残す。並びは最初に現れた順。
 */
export function canonicalTags(tags: readonly ResolvedTag[]): CanonicalTag[] {
  // 登録済みは id で重ねる（親が違う同名のタグは別物）。未登録は NFC の名前で重ねる
  const byKey = new Map<string, CanonicalTag>();
  const add = (key: string, tag: CanonicalTag) => {
    if (!byKey.has(key)) byKey.set(key, tag);
  };
  for (const { name, tagIds, tagTitles } of tags) {
    if (tagIds.length === 0) add(`name:${name.normalize('NFC')}`, { name, tagIds: [] });
    tagIds.forEach((id, i) => add(`id:${id}`, { name: tagTitles[i] ?? name, tagIds: [id] }));
  }
  return [...byKey.values()];
}
