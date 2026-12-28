/**
 * image_metas テーブルの重複行を特定するユーティリティ。
 *
 * 重複の原因: archiver が同名エントリを許容していた時期（a9162ae 以前）に、
 * 二重化 cbz から persistImageMetas が entryIndex 違いの同内容行を 2 行作成した。
 * slotRebuild / applyMetaRemap の collapse により次回編集で自己修復されるが、
 * 未編集コンテンツには遺残する。
 *
 * 判定キー: (contentId, filePath, fileName, pHash64, pHash256)
 *   - PDF: pHash がページ毎に異なるため同一グループにならない
 *   - files モード: filePath がファイル毎に異なるため同一グループにならない
 *   - 2倍化のみ全フィールドが一致し正しく捕捉される
 */

export interface DedupRow {
  id: number;
  contentId: number;
  filePath: string | null;
  fileName: string | null;
  entryIndex: number | null;
  pHash64: string;
  pHash256: string;
}

/**
 * 重複行の削除対象 id を返す。
 *
 * グループ内は entryIndex 昇順（同値は id 昇順）で先頭 1 行を保持し、残りを削除対象とする。
 * null の entryIndex は -Infinity として扱い、最も若い entryIndex を保持する。
 */
export function pickDuplicateImageMetaIds(rows: DedupRow[]): number[] {
  const groups = new Map<string, DedupRow[]>();

  for (const r of rows) {
    // null を専用センチネル文字で区別し、空文字列と混同しない
    const fp = r.filePath == null ? '\x00' : r.filePath;
    const fn = r.fileName == null ? '\x00' : r.fileName;
    const key = `${r.contentId}\x01${fp}\x01${fn}\x01${r.pHash64}\x01${r.pHash256}`;
    let g = groups.get(key);
    if (!g) {
      g = [];
      groups.set(key, g);
    }
    g.push(r);
  }

  const deleteIds: number[] = [];
  for (const group of groups.values()) {
    if (group.length <= 1) continue;
    // entryIndex 昇順（null = -Infinity）、同値は id 昇順 → 先頭を保持
    const sorted = [...group].sort((a, b) => {
      const ai = a.entryIndex ?? -Infinity;
      const bi = b.entryIndex ?? -Infinity;
      if (ai !== bi) return ai < bi ? -1 : 1;
      return a.id - b.id;
    });
    for (let i = 1; i < sorted.length; i++) {
      deleteIds.push(sorted[i].id);
    }
  }

  return deleteIds;
}
