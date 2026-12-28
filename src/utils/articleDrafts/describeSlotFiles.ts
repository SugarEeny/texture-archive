import { isAudioFile, isImageFile, isVideoFile, type FileSlot } from '../fileUtils';

/**
 * ファイル名の一覧の内訳（「画像 24 枚 · 音声 3 本」）。拡張子で数える。
 * zip の中身などは数えない（zip は「ファイル」に入る）。何も無ければ空文字
 */
export function describeFileNames(names: readonly string[]): string {
  const n = { image: 0, audio: 0, video: 0, other: 0 };
  for (const name of names) {
    if (isImageFile(name)) n.image += 1;
    else if (isAudioFile(name)) n.audio += 1;
    else if (isVideoFile(name)) n.video += 1;
    else n.other += 1;
  }
  const parts = [
    n.image > 0 && `画像 ${n.image} 枚`,
    n.audio > 0 && `音声 ${n.audio} 本`,
    n.video > 0 && `動画 ${n.video} 本`,
    n.other > 0 && `ファイル ${n.other} 件`
  ].filter(Boolean);
  return parts.join(' · ');
}

/** 追加ページ: スロットの手元のファイルから数える */
export function describeSlotFiles(slots: readonly FileSlot[]): string {
  return describeFileNames(slots.flatMap((s) => s.files.map((f) => f.name)));
}

interface EditSlotsLike {
  existingSlots: readonly {
    kind: string;
    markedForDeletion?: boolean;
    files?: readonly { fileName: string | null }[];
  }[];
  /** これから足すファイル（追記・新しい差分とも）。`allNewFileSlots` */
  newFileSlots: readonly { files: readonly File[] }[];
  newVariantCount: number;
}

/**
 * 編集ページ: 保存済みのファイル（削除予約のスロットは除く）+ これから足すファイルから数える。
 * variantCount は削除予約でない差分 + 新しい差分の数
 */
export function describeEditSlots(slots: EditSlotsLike): {
  breakdown: string;
  variantCount: number;
} {
  const live = slots.existingSlots.filter((s) => !s.markedForDeletion);
  const names = [
    ...live.flatMap((s) => (s.files ?? []).map((f) => f.fileName ?? '')),
    ...slots.newFileSlots.flatMap((s) => s.files.map((f) => f.name))
  ];
  return {
    breakdown: describeFileNames(names.filter(Boolean)),
    variantCount: live.filter((s) => s.kind === 'existing-variant').length + slots.newVariantCount
  };
}
