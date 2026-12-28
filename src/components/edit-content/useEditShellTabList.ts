import { useMemo } from 'react';
import { useArticleDraftsList } from '../../contexts/ArticleDraftsContext';
import { buildEditShellTabs, type ShellDraftSource } from '../../utils/shellTabs';
import type { EditShellSlotsLike } from './EditContentShellTypes';

type Slots = Pick<
  EditShellSlotsLike,
  | 'existingSlots'
  | 'newVariantSlots'
  | 'newFilesPerSlot'
  | 'deletedExistingFilesPerSlot'
  | 'isSlotLabelModified'
>;

/**
 * 編集ページの全幅タブ行のタブ一覧（保存済み + 新規のスロット、記事の下書き）。
 * 本体が記事のときの本体の下書き（target: main）はタブにしない（shellTabs が除く）。
 * 挿入元の区画名もここから引く（記事の子が間に入っても、タブ行と必ず同じ名前・番号にする）
 */
export function useEditShellTabList({ slots }: { slots: Slots }) {
  const { items } = useArticleDraftsList();
  const {
    existingSlots,
    newVariantSlots,
    newFilesPerSlot,
    deletedExistingFilesPerSlot,
    isSlotLabelModified
  } = slots;
  return useMemo(() => {
    const drafts = items.map((i): ShellDraftSource => ({
      key: i.key,
      target: i.target,
      articleId: i.articleId,
      removed: i.removed,
      label: i.label,
      dirty: i.dirty,
      loaded: i.loaded
    }));
    return buildEditShellTabs({
      existingSlots: existingSlots.map((s) => ({
        id: s.id,
        kind: s.kind === 'existing-main' ? 'existing-main' : 'existing-variant',
        contentId: s.contentId ?? undefined,
        label: s.label ?? null,
        markedForDeletion: s.markedForDeletion ?? false
      })),
      newVariantSlots: newVariantSlots.map((s) => ({ id: s.id, label: s.label ?? '' })),
      newFilesPerSlot: newFilesPerSlot ?? {},
      deletedExistingFilesPerSlot: deletedExistingFilesPerSlot ?? {},
      isSlotLabelModified,
      drafts
    });
  }, [
    items,
    existingSlots,
    newVariantSlots,
    newFilesPerSlot,
    deletedExistingFilesPerSlot,
    isSlotLabelModified
  ]);
}
