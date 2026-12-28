import { useCallback, useState } from 'react';
import { resolveFileListTarget } from './EditSlotTabs/resolveFileListTarget';
import type { EditShellSlotTabsProps } from './buildEditShellSlotTabsProps';

type TabsSource = Pick<
  EditShellSlotTabsProps,
  | 'slots'
  | 'selectedSlotId'
  | 'mainContentId'
  | 'mainContentTypeId'
  | 'mainThumbnailEntryName'
  | 'mainHasThumbnail'
>;

/**
 * 編集ページのファイル一覧モーダルの開閉。
 * 狭い幅では EditSlotTabs が左列とシートに 2 つマウントされるので、状態は Shell に 1 つだけ持ち、
 * モーダルは Shell の単一ホスト（EditFileListModalHost）で描く。
 *
 * - openForActive: 見ているスロットで開く。開ける中身が無いとき（resolveFileListTarget の canOpen が偽）は undefined
 */
export function useEditFileListModal(tabs: TabsSource) {
  const [slotId, setSlotId] = useState<string | null>(null);
  const close = useCallback(() => setSlotId(null), []);

  const target = resolveFileListTarget(tabs.slots, tabs.selectedSlotId, {
    mainContentId: tabs.mainContentId,
    mainContentTypeId: tabs.mainContentTypeId,
    mainThumbnailEntryName: tabs.mainThumbnailEntryName,
    mainHasThumbnail: tabs.mainHasThumbnail
  });
  const targetId = target.slotId;
  const openForActive = target.canOpen ? () => setSlotId(targetId) : undefined;

  return { slotId, close, openForActive };
}
