export interface FileBoundary {
  fileIndex: number;
  fileName: string | null;
  length: number;
  startPct: number;
  endPct: number;
}

type FileEntry = { fileIndex: number; fileName: string | null; length: number | null };

/**
 * ファイル一覧から全体%区間（startPct–endPct）を計算する。
 * length=null のファイルが1つでもあれば null を返す（計算不能）。
 * 空配列は空配列を返す。最後の endPct は浮動小数点誤差を吸収して必ず 100。
 */
export function computeFileBoundaries(files: FileEntry[]): FileBoundary[] | null {
  if (files.length === 0) return [];
  if (files.some((f) => f.length == null)) return null;

  const total = files.reduce((s, f) => s + (f.length as number), 0);
  if (total === 0) return null;

  const result: FileBoundary[] = [];
  let elapsed = 0;
  for (let i = 0; i < files.length; i++) {
    const f = files[i];
    const startPct = (elapsed / total) * 100;
    elapsed += f.length as number;
    const endPct = i === files.length - 1 ? 100 : (elapsed / total) * 100;
    result.push({
      fileIndex: f.fileIndex,
      fileName: f.fileName,
      length: f.length as number,
      startPct,
      endPct
    });
  }
  return result;
}
