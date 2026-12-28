// FileSlot の「中身」を、手元の File / リロード後の fileMetas / 採録の作品ファイル
// （collectedFiles）のどれで持っていても同じ意味で読み出すための純関数。
//
// 優先順位は常に「実ファイル > メタデータ > 作品ファイル」に揃える
// （`files[0]?.name ?? fileMetas?.[0]?.name` という既存の取り出し方の延長）。
// 1 スロットに手元ファイルと作品ファイルを混ぜない不変条件そのものは、ここでは強制しない
// （配線側 useFileSlots の責務。ここは値の読み出しだけを持つ）。

import type { FileSlot } from './fileUtils';

function extensionOf(name: string): string {
  return name.split('.').pop()?.toLowerCase() ?? '';
}

/** 重複を落とした拡張子の一覧（元の出現順を保つ）。作品ファイルの取り込み（collectedFilesImport）も使う */
export function dedupExtensions(names: string[]): string[] {
  return [...new Set(names.map(extensionOf))];
}

/** スロットに中身があるか（手元の files / fileMetas / collectedFiles のいずれか） */
export function slotHasContent(slot: FileSlot): boolean {
  return (
    slot.files.length > 0 || (slot.fileMetas?.length ?? 0) > 0 || slot.collectedFiles !== undefined
  );
}

/**
 * 作品形式の自動選択に使う拡張子の一覧（小文字・先頭のドット無し・重複無し）。
 * collectedFiles は手元にファイル名を持たないため、束の宣言時に決まった `exts` をそのまま返す
 */
export function slotExtensions(slot: FileSlot): string[] {
  if (slot.files.length > 0) return dedupExtensions(slot.files.map((f) => f.name));
  if (slot.fileMetas && slot.fileMetas.length > 0) {
    return dedupExtensions(slot.fileMetas.map((m) => m.name));
  }
  if (slot.collectedFiles) return slot.collectedFiles.exts;
  return [];
}

/** フッターに出すファイル件数 */
export function slotFileCount(slot: FileSlot): number {
  if (slot.files.length > 0) return slot.files.length;
  if (slot.fileMetas && slot.fileMetas.length > 0) return slot.fileMetas.length;
  if (slot.collectedFiles) return slot.collectedFiles.fileCount;
  return 0;
}

/** フッターに出す合計バイト数 */
export function slotTotalBytes(slot: FileSlot): number {
  if (slot.files.length > 0) return slot.files.reduce((sum, f) => sum + f.size, 0);
  if (slot.fileMetas && slot.fileMetas.length > 0) {
    return slot.fileMetas.reduce((sum, m) => sum + m.size, 0);
  }
  if (slot.collectedFiles) return slot.collectedFiles.totalBytes;
  return 0;
}

/**
 * collectedFiles を外したスロットを返す（他のフィールドはそのまま）。
 * 別ページへの持ち越しで使う — 作品ファイルは持ち越さない（ユーザー承認済み）
 */
export function withoutCollectedFiles(slot: FileSlot): FileSlot {
  if (slot.collectedFiles === undefined) return slot;
  const { collectedFiles: _collectedFiles, ...rest } = slot;
  return rest;
}
