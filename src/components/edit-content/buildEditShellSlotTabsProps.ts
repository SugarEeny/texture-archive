// EditContentShell がスロットタブへ渡す props の組み立て（純関数）。
//
// サムネイルの 3 操作（ページ / フレーム / ファイル）は「main なら page、バリアントなら slots」へ
// 振り分けるだけで、Shell の行数を食っていた。Shell に配線を足す余地を作るためここへ出した。
// 挙動は Shell に書かれていたときと同じ。

import type { ComponentProps } from 'react';
import type { EditSlotTabs } from './EditSlotTabs';
import type { ArchiveEntry } from '../../types/ui';
import type {
  EditShellFormLike,
  EditShellPageLike,
  EditShellSlotsLike
} from './EditContentShellTypes';

export type EditShellSlotTabsProps = ComponentProps<typeof EditSlotTabs>;

interface Params {
  slots: EditShellSlotsLike;
  form: Pick<EditShellFormLike, 'content'>;
  page: Pick<
    EditShellPageLike,
    | 'thumbnailPreview'
    | 'thumbnailEntryName'
    | 'setThumbnail'
    | 'setThumbnailFromPage'
    | 'setThumbnailFromFrame'
  >;
  archiveEntriesPerSlot: Record<string, Map<number, ArchiveEntry[]>>;
}

const MAIN_SLOT_ID = 'main';

export function buildEditShellSlotTabsProps({
  slots,
  form,
  page,
  archiveEntriesPerSlot
}: Params): EditShellSlotTabsProps {
  return {
    slots: slots as EditShellSlotTabsProps['slots'],
    archiveEntriesPerSlot,
    selectedSlotId: slots.selectedSlotId,
    mainContentId: form.content.id,
    mainContentTypeId: form.content.contentTypeId,
    mainThumbnailEntryName: page.thumbnailEntryName,
    mainHasThumbnail: !!page.thumbnailPreview,
    mainThumbnailPreview: page.thumbnailPreview,
    onSetThumbnailFromPage: (slotId, p, url, name) => {
      if (slotId === MAIN_SLOT_ID) page.setThumbnailFromPage(p, url, name);
      else slots.setVariantThumbnailFromPage?.(slotId, p, url, name);
    },
    onSetThumbnailFromFrame: (slotId, fileIndex, ms, url) => {
      if (slotId === MAIN_SLOT_ID) page.setThumbnailFromFrame(fileIndex, ms, url);
      else slots.setVariantThumbnailFromFrame?.(slotId, fileIndex, ms, url);
    },
    onSetThumbnailFromFile: (slotId, file, preview) => {
      if (slotId === MAIN_SLOT_ID) page.setThumbnail(file, preview);
      else slots.setVariantThumbnail?.(slotId, file, preview);
    }
  };
}
