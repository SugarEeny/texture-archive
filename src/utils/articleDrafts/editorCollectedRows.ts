import type { ArticleRefRow } from '../collected/articleRefFate';
import type { CollectedDialogFileSet } from '../collected/collectedTypes';
import type { FileSlot } from '../fileUtils';

/**
 * 追加ページのエディタのプレビューが、採録の参照 `ta:<kind>/<n>` を描くための行
 * （`CollectedArticlePreview` が取り込みダイアログの束の選択から作る rows と同じ形）。
 *
 * 取り込み後に繋がるかは「今そのスロットに束が載っているか」で決まる:
 * - スロットに載っている束 → checked の行（本体のスロットなら isMain、差分なら variant）
 * - 採録に束はあるがどのスロットにも載っていない（外した・まだ取り込んでいない）→ checked: false の行。
 *   プレビューは「取り込まれません」の印を出す。sets を渡さなければ（束の情報が無い編集ページ）この行は作らない
 */
export function buildEditorCollectedRows(
  fileSlots: readonly FileSlot[],
  sets: readonly CollectedDialogFileSet[] = []
): ArticleRefRow[] {
  const rows: ArticleRefRow[] = [];
  let variantNumber = 0;
  for (const slot of fileSlots) {
    if (slot.type === 'variant') variantNumber += 1;
    const files = slot.collectedFiles;
    if (!files) continue;
    rows.push({
      kind: files.kind,
      fileCount: files.fileCount,
      checked: true,
      isMain: slot.type === 'main',
      status: 'ready',
      setId: files.setId,
      variantNumber: slot.type === 'variant' ? variantNumber : null
    });
  }
  for (const set of sets) {
    if (rows.some((r) => r.setId === set.setId)) continue;
    rows.push({
      kind: set.kind,
      fileCount: set.fileCount,
      checked: false,
      isMain: false,
      status: set.status,
      setId: set.setId,
      variantNumber: null
    });
  }
  return rows;
}
