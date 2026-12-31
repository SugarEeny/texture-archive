import type { TagOrder } from '../types/tagOrder';

interface OrderableTag {
  id: number;
  name: string;
  usageCount: number;
}

// タグは数千件になるので、比較のたびに作る localeCompare ではなく 1 つを使い回す
const collator = new Intl.Collator('ja');

const byName = (a: OrderableTag, b: OrderableTag) =>
  collator.compare(a.name, b.name) || a.id - b.id;

const COMPARE: Record<TagOrder, (a: OrderableTag, b: OrderableTag) => number> = {
  usage: (a, b) => b.usageCount - a.usageCount || byName(a, b),
  name: byName,
  // 登録した日時は持っていないので、登録順に増える id で代える
  newest: (a, b) => b.id - a.id
};

/** タグの候補を、設定の「タグの並び順」で並べた新しい配列を返す */
export function sortTagsByOrder<T extends OrderableTag>(tags: readonly T[], order: TagOrder): T[] {
  return [...tags].sort(COMPARE[order]);
}
