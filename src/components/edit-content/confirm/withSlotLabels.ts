import type { ContentDiff } from '../../../hooks/useContentDiff';
import type { SlotLabelOf } from '../../../utils/articleDrafts/insertSources';

type LabeledParts = Pick<ContentDiff, 'variantDiffs' | 'variantsToDelete'>;

/**
 * 名前の無いバリアントに、タブ行と同じ名前（variantN）を入れる。
 * variantN は保存されておらず、タブ行が記事の下書きも含めた並び順で付けるので、
 * 確認モーダル側で数え直さずタブ行の名前（labelOf）をそのまま使う。
 * 見つからなければ null のまま（表示側の代わりの文言に任せる）
 */
export function withSlotLabels<T extends LabeledParts>(
  diff: T,
  labelOf: SlotLabelOf,
  slots: readonly { id: string; contentId?: number | null }[]
): T {
  const slotIdOf = new Map(
    slots.flatMap((s) => (s.contentId != null ? [[s.contentId, s.id] as const] : []))
  );
  return {
    ...diff,
    variantDiffs: diff.variantDiffs.map((v) =>
      v.label ? v : { ...v, label: labelOf(v.key) ?? null }
    ),
    variantsToDelete: diff.variantsToDelete.map((v) => {
      if (v.label) return v;
      const slotId = slotIdOf.get(v.contentId);
      return { ...v, label: (slotId && labelOf(slotId)) ?? null };
    })
  };
}
