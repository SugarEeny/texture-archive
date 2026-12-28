import path from 'path';

/** keep マニフェスト 1 件（既存ページの指定） */
export type KeepEntry = {
  /** ContentFile.fileIndex */
  fileIndex: number;
  /** cbz 内エントリ名（files モードは null） */
  entryName: string | null;
};

/** リビルド後のページ 1 件 */
export type RebuiltPage = {
  pageNumber: number; // 1-based
  fileIndex: number; // files モード: 0-based 振り直し / archive: 常に 0
  entryIndex: number | null; // archive: 0-based 連番 / files: null
  newFilePath: string; // 新コンテナ名（cbz 名 or 画像ファイル名）
  newFileName: string | null; // 新エントリ名（archive: 元名保持 / files: null）
  source:
    | { kind: 'kept'; oldFilePath: string; oldFileName: string | null }
    | { kind: 'new'; stagingName: string };
};

export type RebuildLayout = RebuiltPage[];

/**
 * 名前衝突を避けるためにユニークな名前を返す。
 * taken に name が含まれている場合のみ "stem_2.ext", "stem_3.ext" … に変換する。
 */
function uniqueName(name: string, taken: Set<string>): string {
  if (!taken.has(name)) return name;
  const ext = path.extname(name);
  const stem = name.slice(0, name.length - ext.length);
  let n = 2;
  while (true) {
    const candidate = `${stem}_${n}${ext}`;
    if (!taken.has(candidate)) return candidate;
    n++;
  }
}

/**
 * リビルドレイアウトを計算する純粋関数。I/O は行わない。
 *
 * @param oldFiles       既存の ContentFile 一覧 (fileIndex + fileName)
 * @param keep           保持するページのマニフェスト（順序がそのまま新ページ順）
 * @param newStagingFiles 新規追加ファイル名の配列（keep の後ろに連結）
 * @param mode           'archive' = cbz エントリ / 'files' = 独立ファイル
 * @param cbzName        archive モード時の cbz ファイル名（例: '1.cbz'）、files は null
 */
export function buildRebuildLayout(
  oldFiles: { fileIndex: number; fileName: string | null }[],
  keep: KeepEntry[],
  newStagingFiles: string[],
  mode: 'archive' | 'files',
  cbzName: string | null
): RebuildLayout {
  const layout: RebuildLayout = [];
  const totalCount = keep.length + newStagingFiles.length;

  if (totalCount === 0) return layout;

  // fileIndex → fileName のマップ（旧）
  const oldFileMap = new Map(oldFiles.map((f) => [f.fileIndex, f.fileName ?? '']));

  if (mode === 'archive') {
    // archive モード: 全ページが 1 つの cbz に収まる
    type RawEntry =
      | { kind: 'kept'; name: string; oldFilePath: string; oldFileName: string }
      | { kind: 'new'; name: string; stagingName: string };

    const entries: RawEntry[] = [];

    // 保持エントリを走査しながら seen セットを構築し重複を collapse（先頭優先）
    // → 2倍化した cbz から来た同名エントリを修復する
    const takenNames = new Set<string>();

    for (const kp of keep) {
      const name = kp.entryName ?? '';
      if (takenNames.has(name)) continue; // 重複は先頭優先で skip
      takenNames.add(name);
      const oldFilePath = oldFileMap.get(kp.fileIndex) ?? cbzName ?? '';
      entries.push({ kind: 'kept', name, oldFilePath, oldFileName: name });
    }

    for (const stagingName of newStagingFiles) {
      const resolvedName = uniqueName(stagingName, takenNames);
      takenNames.add(resolvedName);
      entries.push({ kind: 'new', name: resolvedName, stagingName });
    }

    // cbzReader.listImageEntries と同一の比較子で数値ソート
    entries.sort((a, b) =>
      path.basename(a.name).localeCompare(path.basename(b.name), undefined, { numeric: true })
    );

    for (let ei = 0; ei < entries.length; ei++) {
      const e = entries[ei];
      if (e.kind === 'kept') {
        layout.push({
          pageNumber: ei + 1,
          fileIndex: 0,
          entryIndex: ei,
          newFilePath: cbzName ?? '1.cbz',
          newFileName: e.name,
          source: { kind: 'kept', oldFilePath: e.oldFilePath, oldFileName: e.oldFileName }
        });
      } else {
        layout.push({
          pageNumber: ei + 1,
          fileIndex: 0,
          entryIndex: ei,
          newFilePath: cbzName ?? '1.cbz',
          newFileName: e.name,
          source: { kind: 'new', stagingName: e.stagingName }
        });
      }
    }
  } else {
    // files モード: 各ページが独立ファイル
    // createContentFiles と同一の numeric sort でページ番号を決定する（BM remap との整合）
    type FilesRawEntry =
      | { kind: 'kept'; name: string; oldFilePath: string }
      | { kind: 'new'; name: string; stagingName: string };

    const fileEntries: FilesRawEntry[] = [];
    for (const kp of keep) {
      const oldFilePath = oldFileMap.get(kp.fileIndex) ?? '';
      fileEntries.push({ kind: 'kept', name: oldFilePath, oldFilePath });
    }
    for (const stagingName of newStagingFiles) {
      fileEntries.push({ kind: 'new', name: stagingName, stagingName });
    }

    fileEntries.sort((a, b) =>
      path.basename(a.name).localeCompare(path.basename(b.name), undefined, { numeric: true })
    );

    for (let fi = 0; fi < fileEntries.length; fi++) {
      const e = fileEntries[fi];
      if (e.kind === 'kept') {
        layout.push({
          pageNumber: fi + 1,
          fileIndex: fi,
          entryIndex: null,
          newFilePath: e.oldFilePath,
          newFileName: null,
          source: { kind: 'kept', oldFilePath: e.oldFilePath, oldFileName: null }
        });
      } else {
        layout.push({
          pageNumber: fi + 1,
          fileIndex: fi,
          entryIndex: null,
          newFilePath: e.stagingName,
          newFileName: null,
          source: { kind: 'new', stagingName: e.stagingName }
        });
      }
    }
  }

  return layout;
}
