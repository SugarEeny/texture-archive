import { useCallback, useMemo } from 'react';
import { useArticleDraftsList } from '../../contexts/ArticleDraftsContext';
import type { useArticleTab } from '../../hooks/articleDrafts/useArticleTab';
import type { ShellTab } from '../../utils/shellTabs';
import { parseShellKey, selectedShellKey } from '../content-shell/shellTabKey';
import type { EditShellSlotsLike } from './EditContentShellTypes';

type Slots = Pick<
  EditShellSlotsLike,
  | 'existingSlots'
  | 'newVariantSlots'
  | 'newFilesPerSlot'
  | 'deletedExistingFilesPerSlot'
  | 'selectedSlotId'
  | 'setSelectedSlotId'
  | 'isSlotLabelModified'
  | 'updateExistingSlotLabel'
  | 'updateNewVariantLabel'
  | 'resetExistingSlotLabel'
  | 'addNewVariantSlot'
  | 'removeNewVariantSlot'
  | 'markForDeletion'
  | 'restoreVariant'
>;
type Tab = Pick<ReturnType<typeof useArticleTab>, 'open' | 'openTab' | 'closeTab'>;

/** 本体のスロットの id。編集ページでは固定 */
const MAIN_SLOT_ID = 'main';

/**
 * 編集ページの全幅タブ行の配線（保存済み + 新規のスロット、記事の下書き）。
 * 記事は一覧側の Context（打鍵で変わらない要約）だけを読む。
 * - 本体が記事のときの本体の下書き（articleId が作品自身）はタブにしない
 * - 本体の × は無い。保存済みのバリアント / 記事の × は削除予約（タブは残り、「削除を取り消す」で戻せる）。新規は × でタブごと消える
 * - 本文を読み込む前の既存の記事は、ラベルを編集できない（labelEditable=false）
 */
export function useEditShellTabs({
  slots,
  tab,
  tabs
}: {
  slots: Slots;
  tab: Tab;
  /** useEditShellTabList の結果（区画名と同じ対応を使うため、呼び出し側で作って渡す） */
  tabs: readonly ShellTab[];
}) {
  const { items, activeKey, actions } = useArticleDraftsList();
  // 本体の下書きはタブにならないので数えない
  const count = items.filter((i) => i.target !== 'main').length;
  const {
    existingSlots,
    selectedSlotId,
    setSelectedSlotId,
    updateExistingSlotLabel,
    updateNewVariantLabel,
    resetExistingSlotLabel,
    addNewVariantSlot,
    removeNewVariantSlot,
    markForDeletion,
    restoreVariant
  } = slots;
  const { open, openTab, closeTab } = tab;

  const onSelect = useCallback(
    (key: string) => {
      const { kind, id } = parseShellKey(key);
      if (kind === 'article') return openTab(id);
      setSelectedSlotId(id);
      closeTab();
    },
    [openTab, closeTab, setSelectedSlotId]
  );

  const onLabelChange = useCallback(
    (key: string, label: string) => {
      const { kind, id } = parseShellKey(key);
      if (kind === 'article') actions.edit(id, { title: label });
      else if (existingSlots.some((s) => s.id === id)) updateExistingSlotLabel(id, label);
      else updateNewVariantLabel(id, label);
    },
    [actions, existingSlots, updateExistingSlotLabel, updateNewVariantLabel]
  );

  const onLabelReset = useCallback(
    (key: string) => {
      const { kind, id } = parseShellKey(key);
      if (kind === 'slot' && existingSlots.some((s) => s.id === id)) resetExistingSlotLabel(id);
      else onLabelChange(key, '');
    },
    [existingSlots, resetExistingSlotLabel, onLabelChange]
  );

  const onRemove = useCallback(
    (key: string) => {
      const { kind, id } = parseShellKey(key);
      if (kind === 'article') {
        const isNew = items.find((i) => i.key === id)?.articleId === null;
        actions.remove(id);
        // 新規は配列から消える。最後の 1 件なら、空のエディタを残さず閉じる（保存済みは取り消し線で残る）
        if (isNew && count <= 1) closeTab();
        return;
      }
      const existing = existingSlots.find((s) => s.id === id);
      if (existing?.kind === 'existing-variant' && existing.contentId != null) {
        markForDeletion(existing.contentId);
        // 削除予定のタブは選べないので、選択が残らないよう本体へ戻す
        if (selectedSlotId === id) setSelectedSlotId(MAIN_SLOT_ID);
      } else if (!existing) {
        removeNewVariantSlot(id);
      }
    },
    [
      actions,
      items,
      count,
      closeTab,
      existingSlots,
      markForDeletion,
      selectedSlotId,
      setSelectedSlotId,
      removeNewVariantSlot
    ]
  );

  const onRestore = useCallback(
    (key: string) => {
      const { kind, id } = parseShellKey(key);
      if (kind === 'article') return actions.undoRemove(id);
      const existing = existingSlots.find((s) => s.id === id);
      if (existing?.contentId != null) restoreVariant(existing.contentId);
    },
    [actions, existingSlots, restoreVariant]
  );

  const onAddVariant = useCallback(() => {
    addNewVariantSlot();
    closeTab();
  }, [addNewVariantSlot, closeTab]);

  const onAddArticle = useCallback(() => openTab(actions.add('child')), [actions, openTab]);

  const handlers = useMemo(
    () => ({
      onSelect,
      onRemove,
      onLabelChange,
      onLabelReset,
      onRestore,
      onAddVariant,
      onAddArticle
    }),
    [onSelect, onRemove, onLabelChange, onLabelReset, onRestore, onAddVariant, onAddArticle]
  );
  return { tabs, selectedKey: selectedShellKey(open, activeKey, selectedSlotId), handlers };
}
