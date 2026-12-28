import { describe, it, expect } from 'vitest';
import { withSlotLabels } from './withSlotLabels';
import type { ContentDiff } from '../../../hooks/useContentDiff';
import type { VariantDiff } from '../../../hooks/useEditFileSlots/computeVariantDiffs';

const variant = (key: string, label: string | null): VariantDiff => ({
  key,
  label,
  isNew: false,
  fileAddedCount: 0,
  contentTypeChanged: false,
  maturityChanged: false,
  scoreChanged: true,
  thumbnailChanged: false,
  thumbnailUrl: null,
  contentTypeId: null,
  creatorsAdded: [],
  creatorsRemoved: [],
  tagsAdded: [],
  tagsRemoved: []
});

const diff = (d: Partial<ContentDiff>) => ({ variantDiffs: [], variantsToDelete: [], ...d });

// タブの名前（variantN）は保存されておらず、タブ行が並び順で付ける。確認モーダルも同じ名前で出す
const tabLabels: Record<string, string> = { variant_10: 'variant1', variant_11: 'variant2' };
const labelOf = (id: string) => tabLabels[id];
const slots = [
  { id: 'variant_10', contentId: 10 },
  { id: 'variant_11', contentId: 11 }
];

describe('withSlotLabels', () => {
  it('名前の無いバリアントの変更にタブの名前を入れる', () => {
    const out = withSlotLabels(
      diff({ variantDiffs: [variant('variant_11', null)] }),
      labelOf,
      slots
    );
    expect(out.variantDiffs[0].label).toBe('variant2');
  });

  it('名前のあるバリアントは変えない', () => {
    const out = withSlotLabels(
      diff({ variantDiffs: [variant('variant_10', 'ボイス版')] }),
      labelOf,
      slots
    );
    expect(out.variantDiffs[0].label).toBe('ボイス版');
  });

  it('削除するスロットは contentId からスロットを引いてタブの名前を入れる', () => {
    const out = withSlotLabels(
      diff({ variantsToDelete: [{ contentId: 10, label: null }] }),
      labelOf,
      slots
    );
    expect(out.variantsToDelete[0].label).toBe('variant1');
  });

  it('タブが見つからなければ null のまま（表示側の代わりの文言に任せる）', () => {
    const out = withSlotLabels(
      diff({
        variantDiffs: [variant('unknown', null)],
        variantsToDelete: [{ contentId: 99, label: null }]
      }),
      labelOf,
      slots
    );
    expect(out.variantDiffs[0].label).toBeNull();
    expect(out.variantsToDelete[0].label).toBeNull();
  });

  it('他の項目はそのまま返す', () => {
    const d = { ...diff({}), hasAnyChanges: true };
    expect(withSlotLabels(d, labelOf, slots).hasAnyChanges).toBe(true);
  });
});
