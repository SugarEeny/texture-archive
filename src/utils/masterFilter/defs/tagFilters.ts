import type { TagCategoryWithCount, TagDetail } from '@/services/api';
import type { TagOrder } from '@/types/tagOrder';
import { sortTagsByOrder } from '@/utils/tagOrder';
import { formatTagName, sharedTagNames } from '@/utils/tagUtils';
import type { FilterOption, MasterFilterDef } from '../types';

/** 未分類（categoryId が null）の選択肢の id。カテゴリーの id は数値なので重ならない */
const UNCATEGORIZED = 'none';

const YES_NO: readonly FilterOption[] = [
  { id: 'yes', label: 'あり' },
  { id: 'no', label: 'なし' }
];

/** 直接の親。主たる親だけが入っていて parentIds に無い行も実在するので、和を取る */
function parentIdsOf(tag: TagDetail): string[] {
  const ids = new Set(tag.parentIds);
  if (tag.primaryParentId !== null) ids.add(tag.primaryParentId);
  return [...ids].map(String);
}

function categoryKey(categoryId: number | null): string {
  return categoryId === null ? UNCATEGORIZED : String(categoryId);
}

function byLabel(a: FilterOption, b: FilterOption): number {
  return a.label.localeCompare(b.label, 'ja');
}

/**
 * タグ一覧の絞り込み条件定義。`tags` は絞り込み前の全件を渡す（親タグの候補と、
 * 同名のタグを見分ける表示名をここから作る）。`order` は親タグの候補の並び順。
 */
export function buildTagFilterDefs(
  tags: readonly TagDetail[],
  categories: readonly TagCategoryWithCount[],
  labelsReady: boolean,
  order: TagOrder
): MasterFilterDef<TagDetail>[] {
  const shared = sharedTagNames(tags);
  const labelById = new Map(tags.map((t) => [String(t.id), formatTagName(t, shared)]));
  const childCount = new Map<string, number>();
  for (const id of tags.flatMap(parentIdsOf)) childCount.set(id, (childCount.get(id) ?? 0) + 1);
  // 候補は実際に誰かの親になっているタグだけ（一覧に無い親は、見えないタグなので出さない）。
  // 親にするタグは作品に直接付かないことが多いので、使用件数の代わりに直接の子の数で並べる
  const parentOptions = sortTagsByOrder(
    tags.flatMap(({ id, name, categoryId }) => {
      const usageCount = childCount.get(String(id));
      return usageCount === undefined ? [] : [{ id, name, usageCount, categoryId }];
    }),
    order
  ).map(({ id, name, categoryId }) => ({
    id: String(id),
    label: labelById.get(String(id)) ?? name,
    groupId: categoryKey(categoryId)
  }));
  const categoryOptions = [
    { id: UNCATEGORIZED, label: '未分類' },
    ...categories.map((c) => ({ id: String(c.id), label: c.name })).sort(byLabel)
  ];

  const parentGroupIds = new Set(parentOptions.map((o) => o.groupId));

  return [
    {
      kind: 'multi',
      key: 'parents',
      label: '親タグ',
      options: parentOptions,
      resolveLabel: (id) => labelById.get(id) ?? null,
      valuesOf: parentIdsOf,
      allowMatchAll: true,
      searchable: true,
      groups: categoryOptions.filter((c) => parentGroupIds.has(c.id)),
      labelsReady
    },
    {
      kind: 'choice',
      key: 'hasParent',
      label: '親タグの有無',
      options: YES_NO,
      valueOf: (t) => (parentIdsOf(t).length > 0 ? 'yes' : 'no')
    },
    {
      kind: 'multi',
      key: 'categories',
      label: 'カテゴリー',
      options: categoryOptions,
      resolveLabel: (id) => categoryOptions.find((o) => o.id === id)?.label ?? null,
      valuesOf: (t) => [categoryKey(t.categoryId)],
      searchable: true,
      labelsReady
    },
    {
      kind: 'choice',
      key: 'adult',
      label: '成人向け',
      options: YES_NO,
      valueOf: (t) => (t.adult ? 'yes' : 'no')
    }
  ];
}
