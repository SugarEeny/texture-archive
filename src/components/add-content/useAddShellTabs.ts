import { useCallback, useMemo } from 'react';
import { useArticleDraftsList } from '../../contexts/ArticleDraftsContext';
import type { useArticleTab } from '../../hooks/articleDrafts/useArticleTab';
import type { useFileSlots } from '../../hooks/useFileSlots';
import { parseShellKey, selectedShellKey } from '../content-shell/shellTabKey';
import type { ShellTab } from '../../utils/shellTabs';

type Files = Pick<
  ReturnType<typeof useFileSlots>,
  | 'fileSlots'
  | 'selectedSlotId'
  | 'setSelectedSlotId'
  | 'updateSlot'
  | 'addVariantSlot'
  | 'removeSlot'
>;
type Tab = Pick<ReturnType<typeof useArticleTab>, 'open' | 'openTab' | 'closeTab'>;

/**
 * 追加ページの全幅タブ行の配線（スロット + 記事の下書き）。
 * 記事は一覧側の Context（打鍵で変わらない要約）だけを読む。ハンドラは ShellTab.key を受けて振り分ける
 */
export function useAddShellTabs({
  files,
  tab,
  tabs
}: {
  files: Files;
  tab: Tab;
  /** useAddShellTabList の結果（区画名と同じ対応を使うため、呼び出し側で作って渡す） */
  tabs: readonly ShellTab[];
}) {
  const { items, activeKey, actions } = useArticleDraftsList();
  // 本体の下書きはタブにならないので数えない
  const count = items.filter((i) => i.target !== 'main').length;
  const { selectedSlotId, setSelectedSlotId, updateSlot, addVariantSlot, removeSlot } = files;
  const { open, openTab, closeTab } = tab;

  const selectedKey = selectedShellKey(open, activeKey, selectedSlotId);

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
      else updateSlot(id, { label });
    },
    [actions, updateSlot]
  );

  const onLabelReset = useCallback((key: string) => onLabelChange(key, ''), [onLabelChange]);

  const onRemove = useCallback(
    (key: string) => {
      const { kind, id } = parseShellKey(key);
      if (kind === 'slot') return removeSlot(id);
      actions.remove(id);
      // 最後の 1 件を消したら、空のエディタを残さず閉じる
      if (count <= 1) closeTab();
    },
    [actions, removeSlot, count, closeTab]
  );

  const onAddVariant = useCallback(() => {
    addVariantSlot();
    closeTab();
  }, [addVariantSlot, closeTab]);

  const onAddArticle = useCallback(() => openTab(actions.add('child')), [actions, openTab]);

  const handlers = useMemo(
    () => ({ onSelect, onRemove, onLabelChange, onLabelReset, onAddVariant, onAddArticle }),
    [onSelect, onRemove, onLabelChange, onLabelReset, onAddVariant, onAddArticle]
  );
  return { tabs, selectedKey, handlers };
}
