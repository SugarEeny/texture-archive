// 採録の作品ファイル（束）を、追加ページのスロット（本体 + 差分）へ載せる純関数。
// スロット配列だけを扱う（選択中スロットなどの UI 状態は呼び出し側）。

import type { FileSlot } from '../fileUtils';
import type { CollectedSlotFiles } from './collectedTypes';

export interface CollectedFilesSlotPlan {
  collectedId: number;
  /** 本体にする束。null = メインスロットは（束を外す以外）触らない */
  main: CollectedSlotFiles | null;
  variants: { setId: number; files: CollectedSlotFiles; contentTypeId: string }[];
}

/** 差分スロットの id。束ごとに固定なので、1 回で複数足してもぶつからない */
export function collectedVariantSlotId(setId: number): string {
  return `variant_collected_${setId}`;
}

/**
 * 束を本体・差分のスロットへ載せる。何度当てても同じ結果になる:
 * 先に同じ採録の束を持つ（手元のファイルが無い）差分スロットを消し、メインの同じ採録の束を外してから足す。
 * 手元のファイルを持つスロット・別の採録の束を持つスロットには触れない
 */
export function applyCollectedFilesToSlots(
  prev: FileSlot[],
  plan: CollectedFilesSlotPlan
): FileSlot[] {
  const isOwn = (slot: FileSlot) => slot.collectedFiles?.collectedId === plan.collectedId;
  const kept = prev
    .filter((slot) => !(slot.type === 'variant' && isOwn(slot) && slot.files.length === 0))
    .map((slot) =>
      slot.type === 'main' && isOwn(slot) ? { ...slot, collectedFiles: undefined } : slot
    );
  const withMain = plan.main
    ? kept.map((slot) =>
        slot.type === 'main' ? { ...slot, files: [], collectedFiles: plan.main! } : slot
      )
    : kept;
  const added: FileSlot[] = plan.variants.map((v) => ({
    id: collectedVariantSlotId(v.setId),
    type: 'variant',
    files: [],
    label: '',
    contentTypeId: v.contentTypeId,
    collectedFiles: v.files
  }));
  return [...withMain, ...added];
}
