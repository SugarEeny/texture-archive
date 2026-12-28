import type { FileSlot } from '../../utils/fileUtils';
import { slotHasContent } from '../../utils/fileSlotContent';
import { computeCompatibleContentTypes } from '../../utils/contentTypeCompat';
import type { MasterData } from '../../services/api';

export type VariantValidationResult =
  | { ok: true }
  | { ok: false; error: string; slotId?: string; invalidVariantIds?: string[] };

interface Options {
  /** main スロット必須チェックを行う（既定 true。Add 系 3 ページとも必須） */
  requireMainSlot?: boolean;
  /** 渡すと、束を載せた差分スロットの作品形式がその束のファイルを受けられるかも検証する（マスタの対応表から引く） */
  masterData?: MasterData | null;
}

/**
 * Add 系フォームの variant slot 共通 validation (main スロット必須 / 空 variant / contentTypeId 未選択)。
 */
export function validateVariantSlots(
  fileSlots: FileSlot[],
  { requireMainSlot = true, masterData }: Options = {}
): VariantValidationResult {
  if (requireMainSlot) {
    const mainSlot = fileSlots.find((s) => s.type === 'main');
    if (!mainSlot || !slotHasContent(mainSlot)) {
      return { ok: false, error: 'ファイルをアップロードしてください', slotId: 'main' };
    }
  }

  const emptyVariants = fileSlots.filter((s) => s.type === 'variant' && !slotHasContent(s));
  if (emptyVariants.length > 0) {
    return {
      ok: false,
      error: '差分スロットにファイルをアップロードしてください',
      slotId: emptyVariants[0].id
    };
  }

  const invalidVariants = fileSlots.filter((s) => s.type === 'variant' && !s.contentTypeId);
  if (invalidVariants.length > 0) {
    return {
      ok: false,
      error: '差分スロットの作品形式を選択してください',
      slotId: invalidVariants[0].id,
      invalidVariantIds: invalidVariants.map((s) => s.id)
    };
  }

  const incompatible = masterData && findIncompatibleCollectedVariant(fileSlots, masterData);
  if (incompatible) {
    return {
      ok: false,
      error: '差分スロットの作品形式では、載せた作品ファイルの形式を受け付けられません',
      slotId: incompatible.id,
      invalidVariantIds: [incompatible.id]
    };
  }

  return { ok: true };
}

/** 採録の束を載せた差分スロットのうち、作品形式がその束の拡張子を受けられないもの（無ければ undefined） */
function findIncompatibleCollectedVariant(
  fileSlots: FileSlot[],
  masterData: MasterData
): FileSlot | undefined {
  return fileSlots.find((s) => {
    if (s.type !== 'variant' || !s.collectedFiles || !s.contentTypeId) return false;
    const accepted = computeCompatibleContentTypes(s.collectedFiles.exts, masterData);
    return !accepted.some((ct) => ct.id === s.contentTypeId);
  });
}
