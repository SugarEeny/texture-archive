import type { useEditFileSlots } from '../../../hooks/useEditFileSlots';
import { resolveActiveSlotView, type ActiveSlotMainProps } from './resolveActiveSlotView';

type Slots = Pick<
  ReturnType<typeof useEditFileSlots>,
  'existingSlots' | 'newVariantSlots' | 'newFilesPerSlot'
>;

/**
 * 編集ページで今見ているスロットを解決し、ファイル一覧モーダルを開けるかを返す。
 * 選択は外（selectedSlotId）が持ち、無効 / 未指定なら先頭のスロットに寄せる。
 * 開けるのは、手元の新規ファイルがあるか、既存側にアーカイブ / 画像ページ / PDF / 動画があるとき。
 */
export function resolveFileListTarget(
  slots: Slots,
  selectedSlotId: string | undefined,
  main: ActiveSlotMainProps
) {
  const { existingSlots, newVariantSlots, newFilesPerSlot } = slots;
  const allIds = [...existingSlots.map((s) => s.id), ...newVariantSlots.map((s) => s.id)];
  const activeId = selectedSlotId ?? existingSlots[0]?.id ?? 'main';
  const slotId = allIds.includes(activeId) ? activeId : (allIds[0] ?? 'main');
  const activeExisting = existingSlots.find((s) => s.id === slotId);
  const activeNew = newVariantSlots.find((s) => s.id === slotId);
  const view = resolveActiveSlotView(activeExisting, main);
  const canOpen =
    (newFilesPerSlot[slotId]?.length ?? 0) > 0 ||
    (activeNew?.files.length ?? 0) > 0 ||
    view.hasExistingArchive ||
    view.hasExistingImagePages ||
    view.hasExistingPdf ||
    view.hasExistingVideo;
  return { slotId, activeExisting, activeNew, view, canOpen };
}
